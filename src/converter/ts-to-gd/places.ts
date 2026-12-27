/**
 * Where a value lives, for the question of who can change it (`effects.ts`).
 *
 *   `l:x@12`  the local declared at 12
 *   `s:x@12`  the same, shared with a lambda, so that a call can change it
 *   `u:hp`    a field that the project never assigns
 *   `f:hp`    a field or file variable called `hp`, of whatever object
 *   `world`   what is in an object, an array, the engine
 *   `engine`  random numbers, the console
 *   `*`       everything but locals and `u:`: code of the project may run
 *   `?`       `u:` as well: code in GDScript, or time passes
 *   `**`      everything (`gd.eval`)
 */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import type { GodotClassRegistry } from '../../typings/godot-registry.ts';
import { isAccessorMember } from './accessor-field.ts';
import { functionEffects } from './function-effects.ts';
import { isBoxed } from './captures.ts';
import { isOrNullCall } from './gd-cast.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { isOptionalMethod } from './optional-method.ts';
import { isStaticContext } from './own-class-ref.ts';
import { ANYTHING, isStep, WORLD } from './place-names.ts';
import type { TransformerDelegate } from './transformer-types.ts';

export function isLocal(d: ts.Declaration): boolean {
  return (
    (ts.isVariableDeclaration(d) || ts.isParameterDeclaration(d)) &&
    !!ts.findAncestor(d, ts.isFunctionLike)
  );
}

const isConst = (d: ts.Declaration) =>
  ts.isVariableDeclaration(d) &&
  !!(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const);

/** Straight in the constructor, not in a lambda that it only makes. */
function isInConstructor(node: ts.Node): boolean {
  const around = ts.findAncestor(node.parent, ts.isFunctionLike);
  return !!around && ts.isConstructorDeclaration(around);
}

interface MemberNames {
  /** Assigned anywhere but at the start of a constructor's own object. */
  readonly assigned: Set<string>;
  /** Of members with a getter. */
  readonly getters: Set<string>;
}

function namesIn(file: ts.SourceFile): MemberNames {
  const names = new Set<string>();
  const getters = new Set<string>();
  const add = (expr: ts.Node): void => {
    const target = ts.isExpression(expr) ? withoutOuterWrappers(expr) : expr;
    if (ts.isPropertyAccessExpression(target)) {
      const isOwnStart =
        target.expression.kind === ts.SyntaxKind.ThisKeyword &&
        isInConstructor(target);
      if (!isOwnStart) names.add(target.name.text);
    } else if (ts.isElementAccessExpression(target)) {
      const key = target.argumentExpression;
      if (ts.isStringLiteralLikeNode(key)) names.add(key.text);
    } else if (
      ts.isArrayLiteralExpression(target) ||
      ts.isObjectLiteralExpression(target)
    ) {
      target.forEachChild(function each(n): void {
        add(n);
        n.forEachChild(each);
      });
    }
  };
  const visit = (n: ts.Node): void => {
    if (
      ts.isBinaryExpression(n) &&
      isAssignmentOperator(n.operatorToken.kind)
    ) {
      add(n.left);
    } else if (isStep(n)) {
      add(n.operand);
    } else if (ts.isCallExpression(n)) {
      // `enemy.set('hp', 3)`, `tween.tween_property(this, 'at:x', 9, 1)`
      for (const arg of n.arguments) {
        if (!ts.isStringLiteralLikeNode(arg)) continue;
        const [name] = /^\w+(?=$|:)/.exec(arg.text) ?? [];
        if (name) names.add(name);
      }
    } else if (
      (ts.isGetAccessorDeclaration(n) || ts.isPropertyDeclaration(n)) &&
      (ts.isGetAccessorDeclaration(n) ||
        n.initializer?.getText().startsWith('gd.getset'))
    ) {
      getters.add(n.name.getText());
    }
    n.forEachChild(visit);
  };
  try {
    visit(file);
  } catch {
    // Nested too deep for the stack; its conversion is what reports that.
  }
  return { assigned: names, getters };
}

const inFile = new WeakMap<ts.SourceFile, MemberNames>();
const inProgram = new WeakMap<ts.Program, MemberNames>();

function memberNames(program: ts.Program): MemberNames {
  let all = inProgram.get(program);
  if (all) return all;
  all = { assigned: new Set(), getters: new Set() };
  for (const file of ts.getCodeFiles(program)) {
    if (file.isDeclarationFile) continue;
    let own = inFile.get(file);
    if (!own) inFile.set(file, (own = namesIn(file)));
    for (const name of own.assigned) all.assigned.add(name);
    for (const name of own.getters) all.getters.add(name);
  }
  inProgram.set(program, all);
  return all;
}

/**
 * Every member name the project assigns after construction. A field that isn't
 * among them never changes while an expression runs.
 */
const assignedNames = (program: ts.Program): ReadonlySet<string> =>
  memberNames(program).assigned;

/**
 * All that the order of an expression in one file takes from function bodies in
 * the others. Part of the cache key (`program-facts.ts`).
 */
export function describeEffects(
  program: ts.Program,
  registry: GodotClassRegistry | undefined,
): string {
  const { assigned, getters } = memberNames(program);
  return [
    [...assigned].sort().join(' '),
    [...getters].sort().join(' '),
    functionEffects(program, registry).describe(),
  ].join('\n');
}

/** The places a name or a member stands for; none for what never changes. */
export function placesOf(
  t: TransformerDelegate,
  node: ts.Identifier | ts.PropertyAccessExpression,
): readonly string[] {
  const name = ts.isPropertyAccessExpression(node) ? node.name : node;
  const field = `f:${name.text}`;
  const decls = resolvedDeclarations(t.ctx.checker, name);
  const [d] = decls;
  if (!d) return ts.isPropertyAccessExpression(node) ? [ANYTHING] : [];
  if (isLocal(d)) {
    if (isConst(d)) return [];
    // One that a lambda shares can change in any call, as a field can.
    const kind = isBoxed(t, name) ? 's' : 'l';
    return [`${kind}:${name.text}@${d.pos}`];
  }
  if (ts.isVariableDeclaration(d)) {
    return isConst(d) || isAmbient(d) ? [] : [field];
  }
  // The typings write a property of the engine as a pair of accessors, too.
  const isOwn = decls.some((x) => isAccessorMember(t, x) && !isAmbient(x));
  if (isOwn) return [ANYTHING];
  if (ts.isPropertyDeclaration(d) && !isAmbient(d)) {
    if (d.modifiers?.some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword)) {
      return [];
    }
    return isInConstructor(node) || assignedNames(t.ctx.program).has(name.text)
      ? [field]
      : [`u:${name.text}`];
  }
  if (
    ts.isPropertyDeclaration(d) &&
    (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Readonly ||
      d.type?.getText().startsWith('Signal<'))
  ) {
    return [];
  }
  if (
    ts.isPropertyDeclaration(d) ||
    ts.isPropertySignatureDeclaration(d) ||
    ts.isPropertyAssignment(d) ||
    ts.isShorthandPropertyAssignment(d) ||
    ts.isAccessorDeclaration(d)
  ) {
    // An object behind an interface may be one of a class.
    return [WORLD, field];
  }
  if (isOptionalMethod(d)) return [field];
  return []; // a method, a class, an enum
}

/** Whether code runs when the property is read (`get`) or written (`set`). */
export function runsAccessor(
  t: TransformerDelegate,
  node: ts.Node,
  part: 'get' | 'set',
): boolean {
  if (!ts.isPropertyAccessExpression(node)) return true;
  const decls = resolvedDeclarations(t.ctx.checker, node.name);
  // Nothing says what it is: then its name has to do.
  if (decls.length === 0) {
    return (
      part === 'set' || memberNames(t.ctx.program).getters.has(node.name.text)
    );
  }
  return decls.some((d) => {
    if (isAmbient(d)) return false;
    if (part === 'get' && ts.isGetAccessorDeclaration(d)) return true;
    if (part === 'set' && ts.isSetAccessorDeclaration(d)) return true;
    if (!ts.isPropertyDeclaration(d) || !isAccessorMember(t, d)) return false;
    const [config] = (d.initializer as ts.CallExpression).arguments;
    return (
      !config ||
      !ts.isObjectLiteralExpression(config) ||
      config.properties.some(
        (p) =>
          (ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) &&
          p.name.getText() === part &&
          !(
            ts.isPropertyAssignment(p) &&
            p.initializer.kind === ts.SyntaxKind.NullKeyword
          ),
      )
    );
  });
}

/**
 * The place GDScript reads only when the operator, the call or the literal
 * around it runs, after every operand: a local and a field of the script,
 * which are addresses to it. Everything else is evaluated in its turn.
 * `text` is what was emitted for the expression.
 */
export function latePlace(
  t: TransformerDelegate,
  expr: ts.Expression,
  text: string,
): string | null {
  const node = withoutOuterWrappers(expr);
  if (ts.isCallExpression(node)) {
    return isOrNullCall(node) ? latePlace(t, node.arguments[0]!, text) : null;
  }
  // The value of an operator that ends in a variable: `(a, x)`, `x ??= 1`.
  if (
    ts.isBinaryExpression(node) ||
    ts.isPrefixUnaryExpression(node) ||
    ts.isConditionalExpression(node)
  ) {
    const [, field, local] =
      /^\(*(?:self\.(\w+)|([A-Za-z_]\w*))\)*$/.exec(text) ?? [];
    if (field) return `f:${field}`;
    return local ? `l:${local}@` : null;
  }
  if (ts.isIdentifier(node)) {
    // Not `n[0]`, the box of a local that a lambda changes.
    return /^\w+$/.test(text)
      ? (placesOf(t, node).find((p) => /^[ls]:/.test(p)) ?? null)
      : null;
  }
  if (
    ts.isPropertyAccessExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ThisKeyword &&
    !isStaticContext(node)
  ) {
    return placesOf(t, node).find((p) => /^[fu]:/.test(p)) ?? null;
  }
  return null;
}

/** Can be written twice: a plain variable or a constant, no code behind it. */
export function isRepeatable(
  t: TransformerDelegate,
  expr: ts.Expression,
): boolean {
  const node = withoutOuterWrappers(expr);
  if (node.kind === ts.SyntaxKind.ThisKeyword) return true;
  if (ts.isIdentifier(node)) {
    const [d] = resolvedDeclarations(t.ctx.checker, node);
    return !!d && isLocal(d);
  }
  if (
    !ts.isPropertyAccessExpression(node) ||
    node.expression.kind !== ts.SyntaxKind.ThisKeyword ||
    isStaticContext(node)
  ) {
    return false;
  }
  const decls = resolvedDeclarations(t.ctx.checker, node.name);
  return (
    decls.length > 0 &&
    decls.every(
      (d) =>
        ts.isPropertyDeclaration(d) &&
        !isAmbient(d) &&
        !runsAccessor(t, node, 'get'),
    )
  );
}
