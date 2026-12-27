/**
 * Access to a property's own field from inside its accessors.
 *
 * GDScript gives direct access to the stored value in exactly two places: a
 * getter that reads it and a setter that writes it, bare (`hp = v`). That
 * covers an inline `get:` / `set(v):` body and the function named by
 * `set = set_hp`, an override of that function in a subclass included. A read
 * in the setter runs the getter, and a write in the getter runs the setter,
 * which only makes no difference when that one does nothing else.
 * `self.hp` is refused there ("Must use 'hp' instead of 'self.hp' in setter"),
 * `ClassName.hp` runs the accessor again until the stack overflows, and so
 * does the bare name in a lambda, which is a function of its own.
 *
 * The bare name also loses to a local of the same name, so such a local or
 * parameter goes out renamed ({@link localName}).
 *
 * All of it is read off the AST, with no transformer state.
 */

import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { isAssignmentTarget } from './access-rewrite.ts';
import { effectiveParent } from './effective-parent.ts';
import { isStaticMember, getEnclosingClass } from './own-class-ref.ts';
import { isGdEvalCall } from './gd-helpers.ts';
import { renamedLocal } from './local-names.ts';
import type { TransformerDelegate } from './transformer-types.ts';

type AccessorFunction =
  | ts.AccessorDeclaration
  | ts.MethodDeclaration
  | ts.ArrowFunction
  | ts.FunctionExpression;

/** The `get` / `set` parts of a property, from a pair or `gd.getset`. */
interface AccessorParts {
  get?: ts.Node;
  set?: ts.Node;
}

/** The object literal of an `x = gd.getset({...})` property. */
function getsetConfig(
  t: TransformerDelegate,
  d: ts.Node,
): ts.ObjectLiteralExpression | undefined {
  if (!ts.isPropertyDeclaration(d) || !d.initializer) return undefined;
  if (!t.isGdHelperCall(d.initializer, 'getset')) return undefined;
  const arg = (d.initializer as ts.CallExpression).arguments[0];
  return arg && ts.isObjectLiteralExpression(arg) ? arg : undefined;
}

/** True for a class member that goes out as a `var` with accessors. */
export function isAccessorMember(
  t: TransformerDelegate,
  d: ts.Declaration,
): boolean {
  return (
    ts.isAccessorDeclaration(d) ||
    (ts.isPropertyDeclaration(d) &&
      !!d.initializer &&
      t.isGdHelperCall(d.initializer, 'getset'))
  );
}

function accessorParts(
  t: TransformerDelegate,
  declarations: readonly ts.Declaration[],
): AccessorParts {
  const parts: AccessorParts = {};
  for (const d of declarations) {
    if (ts.isGetAccessorDeclaration(d)) parts.get = d;
    else if (ts.isSetAccessorDeclaration(d)) parts.set = d;
    for (const p of getsetConfig(t, d)?.properties ?? []) {
      if (!ts.isPropertyAssignment(p)) continue;
      if (p.initializer.kind === ts.SyntaxKind.NullKeyword) continue;
      const key = p.name.getText();
      if (key === 'get') parts.get = p.initializer;
      else if (key === 'set') parts.set = p.initializer;
    }
  }
  return parts;
}

/**
 * The class member function `node` runs in, and whether a lambda stands
 * between them. An inline `gd.getset` body counts as the function itself.
 */
function memberFunction(
  t: TransformerDelegate,
  node: ts.Node,
): { fn: AccessorFunction; inLambda: boolean } | undefined {
  let inLambda = false;
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isClassLikeDeclaration(n) || ts.isConstructorDeclaration(n))
      return undefined;
    if (ts.isAccessorDeclaration(n) || ts.isMethodDeclaration(n)) {
      if (ts.isObjectLiteralExpression(n.parent)) continue;
      return { fn: n, inLambda };
    }
    if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
      if (inlineGetsetProperty(t, n)) return { fn: n, inLambda };
      inLambda = true;
    }
  }
  return undefined;
}

/** The property `fn` is the inline `get` or `set` body of. */
export function inlineGetsetProperty(
  t: TransformerDelegate,
  fn: ts.Node,
): ts.PropertyDeclaration | undefined {
  const config = fn.parent?.parent;
  const property = config?.parent?.parent;
  return ts.isPropertyAssignment(fn.parent) &&
    fn.parent.initializer === fn &&
    property &&
    getsetConfig(t, property) === config
    ? (property as ts.PropertyDeclaration)
    : undefined;
}

/** True when `part` (a getter or setter) is `fn` itself or names it. */
function isPart(part: ts.Node | undefined, fn: AccessorFunction): boolean {
  if (!part || part === fn) return part === fn;
  return (
    ts.isMethodDeclaration(fn) &&
    ts.isPropertyAccessExpression(part) &&
    part.name.text === fn.name.getText()
  );
}

/** `a.x` or `a['x']`, which are the same access. */
type MemberAccess =
  | ts.PropertyAccessExpression
  | (ts.ElementAccessExpression & { argumentExpression: ts.StringLiteral });

export function isMemberAccess(node: ts.Node): node is MemberAccess {
  return (
    ts.isPropertyAccessExpression(node) ||
    (ts.isElementAccessExpression(node) &&
      ts.isStringLiteral(node.argumentExpression))
  );
}

function accessedName(node: MemberAccess): ts.MemberName | ts.StringLiteral {
  return ts.isPropertyAccessExpression(node)
    ? node.name
    : node.argumentExpression;
}

/** `this.x`, or `ClassName.x` for the class around it. */
export function namesOwnMember(node: MemberAccess): boolean {
  if (node.expression.kind === ts.SyntaxKind.ThisKeyword) return true;
  return (
    ts.isIdentifier(node.expression) &&
    getEnclosingClass(node)?.name?.text === node.expression.text
  );
}

/**
 * How `this.x` / `ClassName.x` reaches the property's own field, or null when
 * it is an ordinary access. The other two mean it can't: a lambda inside the
 * accessor would run the accessor again, and a setter that reads (or a getter
 * that writes) runs the property's other accessor.
 */
export function ownFieldAccess(
  t: TransformerDelegate,
  node: MemberAccess,
): 'direct' | 'lambda' | 'getter' | 'setter' | null {
  if (!namesOwnMember(node)) return null;
  const scope = memberFunction(t, node);
  if (!scope) return null;
  const parts = accessorParts(
    t,
    resolvedDeclarations(t.ctx.checker, accessedName(node)),
  );
  const inGetter = isPart(parts.get, scope.fn);
  const inSetter = isPart(parts.set, scope.fn);
  if (!inGetter && !inSetter) return null;

  // Reading through a getter that only returns the field gives the field, and
  // so does writing where there is no setter.
  const name = accessedName(node).text;
  const writes = isAssignmentTarget(node);
  const reads = !writes || !isPlainAssignment(node);
  const getter = namedMethod(t, parts.get);
  const setter = namedMethod(t, parts.set);
  const readsField = !getter || returnsField(getter, name);
  const writesField = !setter || storesValue(setter, name);
  if (scope.inLambda) {
    return (reads && !readsField) || (writes && !writesField) ? 'lambda' : null;
  }
  // An accessor that keeps the value somewhere else is meant to run.
  const runsGetter = reads && !inGetter && !readsField;
  const runsSetter = writes && !inSetter && !writesField;
  if (runsGetter && mentionsField(t, parts.get, name)) return 'getter';
  if (runsSetter && mentionsField(t, parts.set, name)) return 'setter';
  return 'direct';
}

/** The method an accessor names (`get: this.get_x`), or the accessor itself. */
function namedMethod(
  t: TransformerDelegate,
  part: ts.Node | undefined,
): ts.Node | undefined {
  if (!part || !ts.isPropertyAccessExpression(part)) return part;
  const method = resolvedDeclarations(t.ctx.checker, part.name).find(
    ts.isMethodDeclaration,
  );
  return method ?? part;
}

/** True when an accessor, or the method it names, uses the field `name`. */
function mentionsField(
  t: TransformerDelegate,
  part: ts.Node | undefined,
  name: string,
): boolean {
  if (!part) return false;
  if (ts.isPropertyAccessExpression(part)) {
    return resolvedDeclarations(t.ctx.checker, part.name).some(
      (d) => ts.isMethodDeclaration(d) && mentionsField(t, d, name),
    );
  }
  const mentions = (n: ts.Node): boolean =>
    (isMemberAccess(n) && accessedName(n).text === name && namesOwnMember(n)) ||
    !!n.forEachChild(mentions);
  return mentions(part);
}

function isPlainAssignment(node: ts.Node): boolean {
  const n = effectiveParent(node);
  return (
    !!n &&
    ts.isBinaryExpression(n) &&
    n.operatorToken.kind === ts.SyntaxKind.EqualsToken
  );
}

/** The one expression a function returns or runs, or undefined. */
function onlyExpression(fn: ts.Node): ts.Expression | undefined {
  if (
    !ts.isAccessorDeclaration(fn) &&
    !ts.isMethodDeclaration(fn) &&
    !ts.isArrowFunction(fn) &&
    !ts.isFunctionExpression(fn)
  ) {
    return undefined;
  }
  const body = fn.body;
  if (!body || !ts.isBlock(body)) return body && withoutParentheses(body);
  const only = body.statements.length === 1 ? body.statements[0]! : undefined;
  if (!only) return undefined;
  if (!ts.isReturnStatement(only) && !ts.isExpressionStatement(only)) {
    return undefined;
  }
  return only.expression && withoutParentheses(only.expression);
}

function withoutParentheses(expr: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  return expr;
}

function isThisMember(node: ts.Expression, name: string): boolean {
  return (
    isMemberAccess(node) &&
    accessedName(node).text === name &&
    namesOwnMember(node)
  );
}

/** True for a getter that only returns `this.<name>`. */
export function returnsField(getter: ts.Node, name: string): boolean {
  const expr = onlyExpression(getter);
  return !!expr && isThisMember(expr, name);
}

/** True for a setter that only stores its argument in `this.<name>`. */
function storesValue(setter: ts.Node, name: string): boolean {
  const expr = onlyExpression(setter);
  return (
    !!expr &&
    ts.isBinaryExpression(expr) &&
    expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    isThisMember(expr.left, name) &&
    ts.isIdentifier(expr.right) &&
    (setter as ts.FunctionLikeDeclaration).parameters[0]?.name.getText() ===
      expr.right.text
  );
}

/**
 * The GDScript for `this.x` where it reaches the property's own field, or null
 * when it is an ordinary access. An access from a lambda is reported.
 */
export function emitOwnField(
  t: TransformerDelegate,
  node: MemberAccess,
): string | null {
  const access = ownFieldAccess(t, node);
  if (!access) return null;
  const name = accessedName(node).text;
  if (access === 'lambda') {
    t.addDiagnostic(
      node,
      'error',
      `\`${name}\` is used in a lambda inside its own accessor. A GDScript ` +
        'lambda has no access to the stored value there and would run the ' +
        'accessor again. Copy it into a local before the lambda, or keep the ' +
        'value in a separate field.',
    );
  } else if (access !== 'direct') {
    t.addDiagnostic(
      node,
      'error',
      `\`${name}\` runs its own ${access} here. A GDScript getter reads the ` +
        'stored value directly and a setter writes it directly, but not the ' +
        'other way round. Keep the value in a separate field, or make the ' +
        `${access} do nothing but ` +
        (access === 'getter' ? 'return it.' : 'store it.'),
    );
  }
  return name;
}

/** A property with a setter only, which stores nothing under its own name. */
export function isWithoutValue(
  t: TransformerDelegate,
  setter: ts.SetAccessorDeclaration,
): boolean {
  const name = setter.name.getText();
  const cls = setter.parent;
  if (!ts.isClassLikeDeclaration(cls)) return false;
  // The inspector shows what the getter of an exported one gives.
  if (ts.getDecorators(setter)) return false;
  const hasGetter = cls.members.some(
    (m) =>
      ts.isGetAccessorDeclaration(m) &&
      m.name.getText() === name &&
      isStaticMember(m) === isStaticMember(setter),
  );
  return !hasGetter && !mentionsField(t, setter.body, name);
}

// ---- Locals that share the property's name ----

const renamesByFunction = new WeakMap<ts.Node, ReadonlyMap<string, string>>();

/**
 * New names for the locals of an accessor function that share the name of a
 * field it reaches directly. Empty for nearly every function.
 */
function localRenames(
  t: TransformerDelegate,
  fn: AccessorFunction,
): ReadonlyMap<string, string> {
  const known = renamesByFunction.get(fn);
  if (known) return known;
  const fields = new Set<string>();
  const names = new Set<string>();
  const bound = new Map<string, ts.Node>();
  let raw = (fn.getFullText().match(/@gd\.eval:.*/g) ?? []).join('\n');
  const walk = (n: ts.Node): void => {
    if (ts.isIdentifier(n)) names.add(n.text);
    if (ts.isExpression(n) && isGdEvalCall(n)) raw += n.getText();
    const access = isMemberAccess(n) ? ownFieldAccess(t, n) : null;
    if (isMemberAccess(n) && access && access !== 'lambda') {
      fields.add(accessedName(n).text);
    }
    if (
      (ts.isParameterDeclaration(n) || ts.isVariableDeclaration(n)) &&
      ts.isIdentifier(n.name)
    ) {
      bound.set(n.name.text, n.name);
    }
    n.forEachChild(walk);
  };
  walk(fn);

  const renames = new Map<string, string>();
  const cls = getEnclosingClass(fn);
  const members = cls && t.ctx.checker.getTypeAtLocation(cls);
  for (const name of fields) {
    const local = bound.get(name);
    if (!local) continue;
    if (new RegExp(`\\b${name}\\b`).test(raw)) {
      t.addDiagnostic(
        local,
        'error',
        `Rename \`${name}\`: it is also the name of the property, and raw ` +
          'GDScript here uses that name, which can only mean one of the two.',
      );
    }
    let alias = `${name}_local`;
    for (let i = 2; names.has(alias) || members?.getProperty(alias); i++) {
      alias = `${name}_local${i}`;
    }
    renames.set(name, alias);
  }
  renamesByFunction.set(fn, renames);
  return renames;
}

/**
 * The GDScript name of a local or parameter — of its declaration or of a
 * reference to it. Anything else keeps its own name.
 */
export function localName(t: TransformerDelegate, id: ts.Identifier): string {
  // The outermost accessor function decides: `this` is the same in all of them.
  const fn = memberFunction(t, id)?.fn;
  const alias = fn && localRenames(t, fn).get(id.text);
  if (!alias) return renamedLocal(t, id) ?? id.text;
  const isLocal = resolvedDeclarations(t.ctx.checker, id).some(
    (d) =>
      (ts.isParameterDeclaration(d) || ts.isVariableDeclaration(d)) &&
      d.pos >= fn.pos &&
      d.end <= fn.end,
  );
  return isLocal ? alias : id.text;
}

/** True when every local called `name` around `node` goes out renamed. */
export function isLocalRenamed(
  t: TransformerDelegate,
  node: ts.Node,
  name: string,
): boolean {
  const fn = memberFunction(t, node)?.fn;
  return !!fn && localRenames(t, fn).has(name);
}

/**
 * The parameter of the GDScript setter of `property`. One the source doesn't
 * name must not hide the field.
 */
export function setterParameterName(
  t: TransformerDelegate,
  property: string,
  param: ts.ParameterDeclaration | undefined,
): string {
  if (param && ts.isIdentifier(param.name)) return localName(t, param.name);
  return property === 'value' ? 'new_value' : 'value';
}
