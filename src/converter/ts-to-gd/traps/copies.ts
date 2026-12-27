/**
 * Changes that go to a copy. GDScript copies a `Vector2` whenever it is read,
 * and an engine class hands out its packed arrays as copies, so a change to
 * what was read is lost. `a.b.c = v` is fine as long as every step up to `a` can
 * be written back, which is what Godot does with it.
 */

import * as ts from '../../../typescript/index.ts';
import { effectiveNode } from '../effective-parent.ts';
import {
  changedEngineList,
  isWrittenBack,
  writtenElement,
} from '../engine-lists.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { calledDeclaration, declarationsOf } from '../value-type.ts';
import {
  builtInOf,
  isCopied,
  isEngineProperty,
  isPackedArray,
  methodCall,
  sourceOf,
} from './values.ts';

type Access = ts.PropertyAccessExpression | ts.ElementAccessExpression;

const isAccess = (node: ts.Node): node is Access =>
  ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node);

const isAssignment = (node: ts.Node): node is ts.BinaryExpression =>
  ts.isBinaryExpression(node) &&
  node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
  node.operatorToken.kind <= ts.SyntaxKind.LastAssignment;

const isIncrement = (
  node: ts.Node,
): node is ts.PrefixUnaryExpression | ts.PostfixUnaryExpression =>
  (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
  (node.operator === ts.SyntaxKind.PlusPlusToken ||
    node.operator === ts.SyntaxKind.MinusMinusToken);

/** What `node` writes to, if it is a write. */
export function targetOf(node: ts.Node): ts.Expression | null {
  if (isAssignment(node)) return withoutOuterWrappers(node.left);
  return isIncrement(node) ? withoutOuterWrappers(node.operand) : null;
}

export function checkLostWrite(t: TransformerDelegate, node: ts.Node): void {
  const list = changedEngineList(t, node);
  if (list) {
    if (!isWrittenBack(t, node, list)) reportEngineList(t, list);
    return;
  }
  const target = targetOf(node);
  if (target) checkSteps(t, target);
  const mutated = methodCall(node);
  if (mutated && isMutation(t, mutated.base, mutated.method)) {
    checkArray(t, mutated.base);
  }
}

/** `list.append(v)`: a method that changes the array it is called on. */
function isMutation(
  t: TransformerDelegate,
  owner: ts.Expression,
  method: string,
): boolean {
  const name = isAccess(owner) || ts.isCallExpression(owner);
  const type = name ? builtInOf(t, owner) : null;
  return (
    (type === 'Array' || type === 'Dictionary' || isPackedArray(type)) &&
    t.ctx.registry?.isConstMethod(type!, method) === false
  );
}

/** Follow `a.b.c` from the part that is written back to where the value lives. */
function checkSteps(t: TransformerDelegate, target: ts.Expression): void {
  let at = target;
  while (isAccess(at)) {
    const owner = withoutOuterWrappers(at.expression);
    if (!isCopied(t, owner)) {
      if (!ts.isElementAccessExpression(at)) return;
      // `dict.values()[0]!.x = 1`: a new array holds copies.
      if (at !== target && isNewCollection(t, owner)) {
        reportCopy(t, target, owner);
      } else checkArray(t, owner);
      return;
    }
    if (ts.isIdentifier(owner)) return;
    if (!isAccess(owner)) {
      if (!writtenElement(t, owner)) reportCopy(t, target, owner);
      return;
    }
    if (ts.isPropertyAccessExpression(owner) && hasOnlyGetter(t, owner)) {
      t.addDiagnostic(
        target,
        'error',
        `\`${owner.name.text}\` has a getter and no setter, so this changes a ` +
          `copy that is lost: \`${builtInOf(t, owner)}\` is copied when it is read. ` +
          'Change the field behind it, or give it a setter.',
      );
      return;
    }
    at = owner;
  }
}

/** `list.slice(1)`, `dict.values()`, but not `lists.front()`, which is shared. */
function isNewCollection(t: TransformerDelegate, node: ts.Expression): boolean {
  const made = methodCall(node);
  const type = made && builtInOf(t, made.owner);
  if (!type || !t.ctx.registry?.isConstMethod(type, made.method)) return false;
  const result = calledDeclaration(t, made.call)?.type;
  return (
    !!result &&
    ts.isTypeReferenceNode(result) &&
    result.typeName.getText() === 'Array'
  );
}

function hasOnlyGetter(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression,
): boolean {
  const declarations = declarationsOf(t, node);
  return (
    declarations.some(
      (d) => ts.isGetAccessorDeclaration(d) || givesOther(t, d),
    ) && !declarations.some(ts.isSetAccessorDeclaration)
  );
}

/** `gd.getset({ get: () => this.other, set: null })`: a write goes elsewhere. */
function givesOther(t: TransformerDelegate, d: ts.Declaration): boolean {
  const init = ts.isPropertyDeclaration(d) && d.initializer;
  if (!init || !t.isGdHelperCall(init, 'getset')) return false;
  const [config] = (init as ts.CallExpression).arguments;
  if (!config || !ts.isObjectLiteralExpression(config)) return false;
  const isNull = (name: string) =>
    config.properties.some(
      (p) =>
        ts.isPropertyAssignment(p) &&
        p.name.getText() === name &&
        p.initializer.kind === ts.SyntaxKind.NullKeyword,
    );
  return isNull('set') && !isNull('get');
}

/** What the elements at the ends are called as elements. */
const ELEMENT_OF: Readonly<Record<string, string>> = { front: '0', back: '-1' };

function reportCopy(
  t: TransformerDelegate,
  target: ts.Expression,
  owner: ts.Expression,
): void {
  const type = builtInOf(t, owner);
  const made = methodCall(owner);
  const index = made && ELEMENT_OF[made.method];
  const hint =
    index && builtInOf(t, made.owner) === 'Array'
      ? `Write \`${sourceOf(made.owner)}[${index}]!\` instead.`
      : 'Change the variable or field the value comes from, or keep the ' +
        'result, change it and assign it back.';
  t.addDiagnostic(
    target,
    'error',
    `This changes a copy that is lost: \`${sourceOf(owner)}\` gives a ` +
      (type === 'Array'
        ? 'new array, and its values are copied. '
        : `\`${type}\`, which GDScript copies. `) +
      hint,
  );
}

/** A change that can't be written back, as its value is used. */
function reportEngineList(
  t: TransformerDelegate,
  list: ts.PropertyAccessExpression,
): void {
  const text = sourceOf(list);
  const name = list.name.text;
  // Some of the others are the engine's own array, and some a copy.
  const isCertain = isPackedArray(builtInOf(t, list));
  t.addDiagnostic(
    list,
    isCertain ? 'error' : 'warning',
    `Reading \`${text}\` ${isCertain ? 'gives' : 'may give'} a copy, so this ` +
      'change is lost. Change a variable and assign it back: ' +
      `\`const ${name} = ${text}\`, change \`${name}\`, then ` +
      `\`${text} = ${name}\`.`,
  );
}

/** A packed array that a method of the engine returns is a copy. */
function checkArray(t: TransformerDelegate, owner: ts.Expression): void {
  const type = builtInOf(t, owner);
  const made = methodCall(owner);
  // What `bytes.compress()` makes belongs to nobody in TypeScript, either.
  if (
    made &&
    isPackedArray(type) &&
    isEngineProperty(t, made.callee) &&
    !builtInOf(t, made.owner)
  ) {
    t.addDiagnostic(
      owner,
      'error',
      `\`${sourceOf(owner)}\` gives a copy, so this change is lost. Keep the ` +
        'array in a variable, change it, and set it again.',
    );
  }
}

// ─── A local copy that is changed and never read ─────────────

type Local = ts.VariableDeclaration | ts.ParameterDeclaration;

/**
 * `let p = this.position; p.x = 1;` and nothing more with `p`: the author
 * expects the position to change. A copy that is read again may be meant as
 * one, so it is left alone.
 */
export function checkUnreadCopy(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isVariableDeclaration(node) && !ts.isParameterDeclaration(node)) {
    return;
  }
  if (!ts.isIdentifier(node.name)) return;
  const { name } = node;
  const scope = scopeOf(node);
  // Asked first, as it is seen without the types.
  if (!scope || !hasPartWrite(scope, name.text)) return;
  const type = builtInOf(t, name);
  if (!type || !mayBeCopy(t, node, type)) return;
  const change = unreadChange(t, node, scope, type);
  if (!change) return;
  const what = isPackedArray(type)
    ? 'an array of the engine when it is read'
    : `a \`${type}\` when it is assigned or passed`;
  t.addDiagnostic(
    change,
    'error',
    `\`${name.text}\` is a copy, and nothing reads it after this change: ` +
      `GDScript copies ${what}. ${hintFor(node)}`,
  );
}

function hintFor(node: Local): string {
  const name = node.name.getText();
  if (ts.isParameterDeclaration(node)) {
    return 'Return the changed value, and assign it where the function is called.';
  }
  if (isLoopVariable(node)) {
    return 'Change the element itself: `list[i]!.x = 1`.';
  }
  return `Assign it back: \`${sourceOf(node.initializer!)} = ${name}\`.`;
}

const isLoopVariable = (node: ts.VariableDeclaration): boolean =>
  ts.isForOfStatement(node.parent.parent);

function scopeOf(node: Local): ts.Node | undefined {
  if (ts.isParameterDeclaration(node)) {
    return (node.parent as ts.FunctionLikeDeclaration).body;
  }
  if (isLoopVariable(node)) {
    return (node.parent.parent as ts.ForOfStatement).statement;
  }
  return ts.findAncestor(node, ts.isBlock);
}

/** Whether the value was made somewhere else, where it does not change. */
function mayBeCopy(t: TransformerDelegate, node: Local, type: string): boolean {
  const init = ts.isVariableDeclaration(node) && node.initializer;
  const from = init ? withoutOuterWrappers(init) : null;
  if (isPackedArray(type)) return !!from && isEngineProperty(t, from);
  if (!t.ctx.registry?.getClass(type)?.properties.length) return false;
  if (from === null) {
    return ts.isParameterDeclaration(node) || isLoopVariable(node);
  }
  return ts.isIdentifier(from) || isAccess(from);
}

/** The first change of a part of `node`, if nothing else is done with it. */
function unreadChange(
  t: TransformerDelegate,
  node: Local,
  scope: ts.Node,
  type: string,
): ts.Node | null {
  let change: ts.Node | null = null;
  let isRead = false;
  const name = node.name as ts.Identifier;
  const visit = (at: ts.Node): void => {
    if (isRead) return;
    if (!ts.isIdentifier(at)) {
      at.forEachChild(visit);
      return;
    }
    if (at.text !== name.text || at === name || isMemberName(at)) return;
    if (declarationsOf(t, at)[0] !== node) return;
    const write = partWrite(at);
    const method = write && methodCall(write)?.method;
    const isChange =
      write &&
      (!method || t.ctx.registry?.isConstMethod(type, method) === false);
    if (isChange) change ??= write;
    else if (!isInOwnChange(at)) isRead = true;
  };
  visit(scope);
  return isRead ? null : change;
}

const isMemberName = (node: ts.Identifier): boolean =>
  (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) ||
  (ts.isPropertyAssignment(node.parent) && node.parent.name === node);

function hasPartWrite(scope: ts.Node, name: string): boolean {
  const visit = (at: ts.Node): boolean =>
    (ts.isIdentifier(at) && at.text === name && partWrite(at) !== null) ||
    !!at.forEachChild((child) => visit(child) || undefined);
  return visit(scope);
}

/** The assignment `p.x = 1`, `p.x++` or the call `p.append(1)`, as a statement. */
function partWrite(use: ts.Identifier): ts.Node | null {
  let at = effectiveNode(use);
  while (at.parent && isAccess(at.parent) && at.parent.expression === at) {
    at = effectiveNode(at.parent);
  }
  const { parent } = at;
  if (at === effectiveNode(use) || !parent || !isStatement(parent)) return null;
  if (ts.isCallExpression(parent)) {
    return parent.expression === at ? parent : null;
  }
  const target = targetOf(parent);
  return target && effectiveNode(target) === at ? parent : null;
}

const isStatement = (node: ts.Node): boolean =>
  ts.isExpressionStatement(effectiveNode(node).parent);

/** `p.x = p.x + 1`: the second `p` only serves the change of the first. */
function isInOwnChange(use: ts.Identifier): boolean {
  const statement = ts.findAncestor(use, ts.isExpressionStatement);
  if (!statement) return false;
  let root = targetOf(withoutOuterWrappers(statement.expression));
  while (root && isAccess(root)) root = withoutOuterWrappers(root.expression);
  if (!root || !ts.isIdentifier(root) || root.text !== use.text) return false;
  const around = (n: ts.Node) => ts.isCallExpression(n) || n === statement;
  return ts.findAncestor(use, around) === statement;
}
