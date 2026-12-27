/**
 * What code does to the object it runs on: for the order of field initializers
 * and constructors (`field-order.ts`).
 *
 * The code is followed through the methods and accessors it calls on `this`,
 * as the class of the object has them, so an override of a child counts.
 */

import * as ts from '../../typescript/index.ts';
import { isNumberType } from '../common/number-type.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { isAssignmentTarget } from './access-rewrite.ts';
import {
  baseClass,
  classesAbove,
  constructorOf,
  isEngineClass,
  isScriptClass,
  ownMembers,
  perProgram,
  type Program,
} from './class-chain.ts';
import { effectiveNode } from './effective-parent.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { isStaticMember } from './own-class-ref.ts';

export interface Effects {
  /** Members of `this` it reads or writes, with one place each. */
  readonly touched: Map<string, ts.Node>;
  /** Those it writes, or whose content it may change. */
  readonly written: Set<string>;
  /** It runs code that may do anything, but to `this` only when it `leaks`. */
  code: boolean;
  /** Some of that code is the project's own, not only a call of the engine. */
  own: boolean;
  /** It reads what other code can change: a static field, a module's `let`. */
  outer: boolean;
  /** It hands `this` to code that is not followed. */
  leaks: boolean;
}

export const noEffects = (): Effects => ({
  touched: new Map(),
  written: new Set(),
  code: false,
  own: false,
  outer: false,
  leaks: false,
});

export function addEffects(to: Effects, from: Effects): void {
  for (const [name, node] of from.touched) {
    if (!to.touched.has(name)) to.touched.set(name, node);
  }
  for (const name of from.written) to.written.add(name);
  to.code ||= from.code;
  to.own ||= from.own;
  to.outer ||= from.outer;
  to.leaks ||= from.leaks;
}

const isThis = (node: ts.Node) =>
  node.kind === ts.SyntaxKind.ThisKeyword ||
  node.kind === ts.SyntaxKind.SuperKeyword;

/** Follows code that runs on an object of the class `of`. */
export class EffectScan {
  private readonly seen = new Set<ts.Node>();
  private readonly at: Program;
  private readonly chain: readonly ts.ClassLikeDeclaration[];
  readonly effects: Effects = noEffects();

  /** Without a class, for code that has no `this`. */
  constructor(at: Program, of?: ts.ClassLikeDeclaration) {
    this.at = at;
    this.chain = of ? [of, ...classesAbove(at, of)] : [];
  }

  scan(node: ts.Node): void {
    if (this.seen.has(node)) return;
    this.seen.add(node);
    try {
      this.visit(node);
    } catch (error) {
      // Nested too deep for the stack: it may do anything.
      if (!(error instanceof RangeError)) throw error;
      this.effects.code = true;
      this.effects.own = true;
      this.effects.outer = true;
      this.effects.leaks = true;
    }
  }

  /** The constructor of one class of the chain, without the one it calls. */
  scanConstructor(cls: ts.ClassLikeDeclaration): void {
    const constructor = constructorOf(cls);
    for (const p of constructor?.parameters ?? []) {
      if (p.initializer) this.scan(p.initializer);
    }
    if (constructor?.body) this.scan(constructor.body);
  }

  private visit(node: ts.Node): void {
    const { effects } = this;
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isClassLikeDeclaration(node)) return;
    if (ts.isPropertyAccessExpression(node)) {
      if (isThis(node.expression)) {
        this.member(node, node.name.text, node.expression);
      } else if (!this.isFixed(node)) {
        effects.outer = true;
        effects.code ||= resolvedDeclarations(this.at.checker, node.name).some(
          (d) => ts.isAccessorDeclaration(d) && !isAmbient(d),
        );
        this.visit(node.expression);
      }
      return;
    }
    if (ts.isElementAccessExpression(node) && isThis(node.expression)) {
      const key = node.argumentExpression;
      if (ts.isStringLiteralLikeNode(key)) {
        this.member(node, key.text, node.expression);
      } else {
        effects.leaks = true;
        this.visit(key);
      }
      return;
    }
    if (isThis(node)) {
      // `const self = this`, `f(this)`: whoever has it may do anything.
      if (!isComparedOnly(node)) effects.leaks = true;
      return;
    }
    if (ts.isIdentifier(node)) {
      if (this.isVariable(node)) effects.outer = true;
      return;
    }
    if (ts.isElementAccessExpression(node)) effects.outer = true;
    if (ts.isCallExpression(node)) return this.call(node);
    if (ts.isNewExpression(node)) {
      if (!this.isPlainNew(node)) this.runs(node.expression);
      this.children(node.arguments ?? []);
      return;
    }
    if (ts.isAwaitExpression(node) || ts.isYieldExpression(node)) {
      effects.code = true;
    }
    const target =
      ts.isBinaryExpression(node) &&
      isAssignmentOperator(node.operatorToken.kind)
        ? node.left
        : (ts.isPrefixUnaryExpression(node) ||
              ts.isPostfixUnaryExpression(node)) &&
            (node.operator === ts.SyntaxKind.PlusPlusToken ||
              node.operator === ts.SyntaxKind.MinusMinusToken)
          ? node.operand
          : undefined;
    if (target) this.write(target);
    node.forEachChild((child) => this.visit(child));
  }

  private children(nodes: readonly ts.Node[]): void {
    for (const node of nodes) this.visit(node);
  }

  /** `target` gets another value, or other content. */
  private write(target: ts.Expression): void {
    let root: ts.Expression = withoutOuterWrappers(target);
    let name: string | undefined;
    while (
      ts.isPropertyAccessExpression(root) ||
      ts.isElementAccessExpression(root)
    ) {
      if (ts.isPropertyAccessExpression(root)) name = root.name.text;
      else name = undefined;
      root = withoutOuterWrappers(root.expression);
    }
    if (isThis(root)) {
      if (name === undefined) this.effects.leaks = true;
      else this.effects.written.add(name);
    } else if (!ts.isIdentifier(root) || !isLocalVariable(this.at, root)) {
      this.runs(root);
    }
  }

  /** What `callee` names runs, or changes: it may do anything. */
  private runs(callee: ts.Node): void {
    this.effects.code = true;
    const declarations = resolvedDeclarations(
      this.at.checker,
      ts.isPropertyAccessExpression(callee) ? callee.name : callee,
    );
    this.effects.own ||= !declarations.some(isAmbient);
  }

  private call(node: ts.CallExpression): void {
    const { effects } = this;
    const callee = withoutOuterWrappers(node.expression);
    if (callee.kind === ts.SyntaxKind.SuperKeyword) {
      return this.children(node.arguments);
    }
    if (ts.isPropertyAccessExpression(callee)) {
      if (isThis(callee.expression)) {
        const own = this.lookUp(callee.name.text, callee.expression);
        if (own.length === 0) {
          // A function of the engine, which may notify the object.
          effects.code = true;
          this.hooks();
        } else if (!own.some(ts.isMethodDeclaration)) {
          // A function kept in a field: it may be anyone's.
          effects.code = true;
          effects.leaks = true;
        }
        this.member(callee, callee.name.text, callee.expression);
      } else if (!this.isGdHelper(callee)) {
        // `this.list.append(1)`
        this.write(callee.expression);
        if (!this.isOwnData(callee.expression)) this.runs(callee);
        this.visit(callee);
      }
    } else if (!ts.isIdentifier(callee) || !this.isValueConstructor(callee)) {
      this.runs(callee);
      this.visit(callee);
    }
    this.children(node.arguments);
  }

  /** `this.name`: a field, or code to follow. */
  private member(node: ts.Node, name: string, receiver: ts.Expression): void {
    const { effects } = this;
    if (!effects.touched.has(name)) effects.touched.set(name, node);
    const own = this.lookUp(name, receiver);
    if (own.length === 0) {
      // The engine, or the typings of a script written in GDScript.
      if (this.chain.some((c) => !isScriptClass(c) && !this.isEngine(c))) {
        effects.code = true;
      }
      return;
    }
    for (const member of own) {
      if (ts.isPropertyDeclaration(member)) {
        for (const run of accessorsOf(member, node)) this.scan(run);
      } else if (isRun(member, node)) {
        const { body } = member as ts.MethodDeclaration;
        if (body) this.scan(body);
      }
    }
  }

  /** What `this.name` is on this object; `super.name` starts further up. */
  private lookUp(name: string, receiver: ts.Expression): ts.ClassElement[] {
    let from = 0;
    if (receiver.kind === ts.SyntaxKind.SuperKeyword) {
      const cls = ts.findAncestor(receiver, ts.isClassLikeDeclaration);
      const base = cls && baseClass(this.at, cls);
      from = base ? this.chain.indexOf(base) : -1;
      if (from < 0) return [];
    }
    for (const cls of this.chain.slice(from)) {
      const own = ownMembers(cls, name);
      if (own.length > 0) return isScriptClass(cls) ? own : [];
    }
    return [];
  }

  private isEngine(cls: ts.ClassLikeDeclaration): boolean {
    return isEngineClass(this.at, cls);
  }

  /** Functions like `_notification` and `_set`, which any engine call may run. */
  private hooks(): void {
    const object = this.at.registry?.getAllMembers('Object');
    const { chain } = this;
    for (const cls of chain.filter(isScriptClass)) {
      for (const m of cls.members) {
        if (!ts.isMethodDeclaration(m) || !m.body) continue;
        const name = m.name.getText();
        if (name.startsWith('_') && (object?.has(name) ?? true)) {
          this.scan(m.body);
        }
      }
    }
  }

  // ---- What never changes, or does nothing ----

  /** An enum member, a constant, a class: the same whenever it is read. */
  private isFixed(node: ts.PropertyAccessExpression): boolean {
    const [d] = resolvedDeclarations(this.at.checker, node.name);
    if (!d) return false;
    if (
      ts.isEnumMember(d) ||
      ts.isEnumDeclaration(d) ||
      ts.isClassLikeDeclaration(d) ||
      ts.isMethodDeclaration(d) ||
      ts.isFunctionDeclaration(d)
    ) {
      return true;
    }
    if (ts.isVariableDeclaration(d)) return isConst(d);
    const isConstant = /^[A-Z][A-Z0-9_]*$/.test(node.name.text);
    return isConstant && isAmbient(d);
  }

  private isVariable(node: ts.Identifier): boolean {
    const [d] = resolvedDeclarations(this.at.checker, node);
    return !!d && ts.isVariableDeclaration(d) && !isConst(d) && !isAmbient(d);
  }

  private isGdHelper(callee: ts.PropertyAccessExpression): boolean {
    const helpers = ['as', 'is', 'dict', 'ops', 'orNull', 'typeof'];
    const { expression } = callee;
    return (
      (expression.getText() === 'gd' && helpers.includes(callee.name.text)) ||
      expression.getText() === 'gd.ops'
    );
  }

  /** Text, a number, a `Vector2`, or a list in a field of its own. */
  private isOwnData(node: ts.Expression): boolean {
    const { checker, registry } = this.at;
    const type = checker.getTypeAtLocation(node);
    if (type.flags & ts.TypeFlags.StringLike || isNumberType(type)) {
      return true;
    }
    const name = (type.getAliasSymbol() ?? type.getSymbol())?.name ?? '';
    if (name === 'Array' || name.endsWith('Dictionary')) {
      let root = withoutOuterWrappers(node);
      while (ts.isPropertyAccessExpression(root)) root = root.expression;
      return isThis(root);
    }
    return !!registry?.isConstructor(name) && !HOLDS_CODE.has(name);
  }

  private isValueConstructor(callee: ts.Identifier): boolean {
    const name = callee.text;
    if (name === 'preload') return true;
    return (
      !!this.at.registry?.isConstructor(name) &&
      resolvedDeclarations(this.at.checker, callee).every(isAmbient)
    );
  }

  /** `new Foo()` that only makes the object. */
  private isPlainNew(node: ts.NewExpression): boolean {
    const [d] = resolvedDeclarations(this.at.checker, node.expression);
    return !!d && ts.isClassLikeDeclaration(d) && isPlainClass(this.at, d);
  }
}

/** An assignment runs the setter, and reading the getter. */
function isRun(member: ts.ClassElement, access: ts.Node): boolean {
  const isWrite = isAssignmentTarget(access as ts.Expression);
  if (ts.isSetAccessorDeclaration(member)) return isWrite;
  if (!ts.isGetAccessorDeclaration(member)) return true;
  const { parent } = effectiveNode(access);
  return (
    !isWrite ||
    !ts.isBinaryExpression(parent) ||
    parent.operatorToken.kind !== ts.SyntaxKind.EqualsToken
  );
}

/** The functions of a `gd.getset({ get: this.get_hp, … })` that run. */
function accessorsOf(
  field: ts.PropertyDeclaration,
  access: ts.Node,
): ts.Expression[] {
  const call = field.initializer;
  if (
    !call ||
    !ts.isCallExpression(call) ||
    call.expression.getText() !== 'gd.getset'
  ) {
    return [];
  }
  const [options] = call.arguments;
  if (!options || !ts.isObjectLiteralExpression(options)) return [call];
  const wanted = isAssignmentTarget(access as ts.Expression) ? 'set' : 'get';
  return options.properties
    .filter(ts.isPropertyAssignment)
    .filter((p) => p.name.getText() === wanted)
    .map((p) => p.initializer);
}

/** Values that run code when their methods are called. */
const HOLDS_CODE = new Set(['Callable', 'Signal']);

const plainClasses = perProgram<ts.Node, boolean>();

/** Making one runs nothing that anything else could notice. */
function isPlainClass(at: Program, cls: ts.ClassLikeDeclaration): boolean {
  const plain = plainClasses(at);
  const known = plain.get(cls);
  if (known !== undefined) return known;
  // Until it is known: a class that makes one of its own is none.
  plain.set(cls, false);
  const result = [cls, ...classesAbove(at, cls)].every((c) => {
    if (isEngineClass(at, c)) return true;
    if (!isScriptClass(c)) return false;
    const run = new EffectScan(at, cls);
    run.scanConstructor(c);
    for (const m of c.members) {
      if (ts.isPropertyDeclaration(m) && !isStaticMember(m) && m.initializer) {
        run.scan(m.initializer);
      }
    }
    const { code, outer, leaks } = run.effects;
    return !code && !outer && !leaks;
  });
  plain.set(cls, result);
  return result;
}

/** `this === other`, `this != null`. */
function isComparedOnly(node: ts.Node): boolean {
  const { parent } = node;
  return (
    ts.isBinaryExpression(parent) &&
    !isAssignmentOperator(parent.operatorToken.kind)
  );
}

const isConst = (d: ts.Node) =>
  !!(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const);

/** A variable of the function around it, or a parameter. */
function isLocalVariable(at: Program, node: ts.Identifier): boolean {
  return resolvedDeclarations(at.checker, node).some(
    (d) =>
      ts.isParameterDeclaration(d) ||
      (ts.isVariableDeclaration(d) && !!ts.findAncestor(d, ts.isFunctionLike)),
  );
}
