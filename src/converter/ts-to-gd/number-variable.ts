/**
 * The kind of number a variable without a written type holds: for a local what
 * everything it is given has in common, for the rest the `: float` hint that
 * keeps it one.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { calledKind } from './called-kind.ts';
import {
  isBitwise,
  isNumber,
  mayBeNull,
  numberKind,
  type NumberKind,
} from './number-kind.ts';
import {
  isAssignmentOperator,
  operatorOfAssignment,
  storesRight,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { returnedValues } from './runtime-type.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** Variables whose kind is being worked out, with the one that is tried. */
const assumed = new Map<ts.Node, NumberKind | null>();

/** True while an answer may rest on an assumption, so it isn't remembered. */
export function isAssuming(): boolean {
  return assumed.size > 0;
}

/**
 * What a local holds from its first line to its last: `int` when it starts
 * with an int and everything written to it is one.
 */
export function assignedKind(
  t: TransformerDelegate,
  d: ts.VariableDeclaration,
): NumberKind | null {
  if (assumed.has(d)) return assumed.get(d)!;
  if (!d.initializer) return null;
  assumed.set(d, null);
  try {
    const kind = numberKind(t, d.initializer);
    if (!kind) return null;
    const writes = writesTo(t, d);
    if (writes.length === 0) return kind;
    assumed.set(d, kind);
    return writes.every((write) => writtenBy(t, write) === kind) ? kind : null;
  } finally {
    assumed.delete(d);
  }
}

type Write =
  ts.BinaryExpression | ts.PrefixUnaryExpression | ts.PostfixUnaryExpression;

/** The kind the target of an assignment or `++` has after it. */
function writtenBy(t: TransformerDelegate, node: Write): NumberKind | null {
  if (!ts.isBinaryExpression(node)) return numberKind(t, node.operand);
  const op = node.operatorToken.kind;
  if (storesRight(op)) return numberKind(t, node.right);
  const plain = operatorOfAssignment(op);
  if (plain === null) return null;
  if (isBitwise(plain)) return 'int';
  const left = numberKind(t, node.left);
  const right = numberKind(t, node.right);
  if (left === 'float' || right === 'float') return 'float';
  if (plain === ts.SyntaxKind.SlashToken) return 'float';
  if (plain === ts.SyntaxKind.AsteriskAsteriskToken) return null;
  return left && right;
}

const written = new WeakMap<ts.VariableDeclaration, readonly Write[]>();

/** Every assignment to a local, in the function it is declared in. */
export function writesTo(
  t: TransformerDelegate,
  d: ts.VariableDeclaration,
): readonly Write[] {
  if (d.parent.flags & ts.NodeFlags.Const) return [];
  const known = written.get(d);
  if (known) return known;
  const name = d.name.getText();
  const found: Write[] = [];
  const isIt = (target: ts.Expression): boolean => {
    const node = withoutOuterWrappers(target);
    return (
      ts.isIdentifier(node) &&
      node.text === name &&
      resolvedDeclarations(t.ctx.checker, node).includes(d)
    );
  };
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node)) {
      if (isAssignmentOperator(node.operatorToken.kind) && isIt(node.left)) {
        found.push(node);
      }
    } else if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken) &&
      isIt(node.operand)
    ) {
      found.push(node);
    }
    node.forEachChild(visit);
  };
  visit(functionAround(d));
  written.set(d, found);
  return found;
}

function functionAround(d: ts.Node): ts.Node {
  let scope: ts.Node = d;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  return scope;
}

/** True for a local that is given a new value by `=` somewhere, by its name. */
export function isAssigned(d: ts.VariableDeclaration): boolean {
  const name = d.name.getText();
  const assigns = (n: ts.Node): boolean =>
    (ts.isBinaryExpression(n) &&
      storesRight(n.operatorToken.kind) &&
      withoutOuterWrappers(n.left).getText() === name) ||
    !!n.forEachChild(assigns);
  return assigns(functionAround(d));
}

/** The one value the local `name` ever has, null for any other name. */
export function assignedOnce(
  t: TransformerDelegate,
  name: ts.Identifier,
): ts.Expression | null {
  const [d] = resolvedDeclarations(t.ctx.checker, name);
  return d &&
    ts.isVariableDeclaration(d) &&
    d.initializer &&
    d.getSourceFile() === name.getSourceFile() &&
    d.end <= name.pos &&
    writesTo(t, d).length === 0
    ? d.initializer
    : null;
}

/** True for a local that is given a new value by `=` somewhere. */
export function isReplaced(
  t: TransformerDelegate,
  d: ts.VariableDeclaration,
): boolean {
  return writesTo(t, d).some(
    (write) =>
      ts.isBinaryExpression(write) && storesRight(write.operatorToken.kind),
  );
}

/**
 * `float` for a variable, field or parameter without a written type that
 * starts with a float and may be given another number later. TypeScript keeps
 * `let x = 1.0; x = 3; x / 2` fractional; an untyped GDScript variable would
 * hold the int. No other type is inferred: an int may become a fraction later,
 * and anything else may be `null` in GDScript, which a hint refuses.
 */
export function inferredFloat(
  t: TransformerDelegate,
  d: ts.VariableDeclaration | ts.PropertyDeclaration | ts.ParameterDeclaration,
): 'float' | null {
  if (d.type || !d.initializer || assumed.has(d)) return null;
  if (ts.isPropertyDeclaration(d) && isReadonly(d)) return null;
  if (ts.isVariableDeclaration(d) && ts.isVariableDeclarationList(d.parent)) {
    if (d.parent.flags & ts.NodeFlags.Const) return null;
    // Nothing else is ever in it, so it needs no hint.
    if (!hasFloatLiteral(t, d.initializer) && !isReplaced(t, d)) return null;
  }
  if (mayBeNull(t, d.initializer) || !isNumber(t, d.initializer)) return null;
  assumed.set(d, null);
  try {
    // A value that is only called a float may be `null`, a result can't.
    const node = withoutOuterWrappers(d.initializer);
    const isResult =
      ts.isBinaryExpression(node) || ts.isPrefixUnaryExpression(node);
    const kind = isResult ? calledKind(t, node) : numberKind(t, node);
    return kind === 'float' ? 'float' : null;
  } finally {
    assumed.delete(d);
  }
}

function hasFloatLiteral(t: TransformerDelegate, node: ts.Node): boolean {
  if (ts.isNumericLiteral(node)) return numberKind(t, node) === 'float';
  if (ts.isCallExpression(node)) return false;
  return !!node.forEachChild((child) => hasFloatLiteral(t, child));
}

function isReadonly(d: ts.PropertyDeclaration): boolean {
  return !!d.modifiers?.some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword);
}

/** The lambda of `list.reduce((sum, x) => …, start)`. */
export function reducerOf(
  t: TransformerDelegate,
  call: ts.Node,
): ts.ArrowFunction | ts.FunctionExpression | null {
  if (!ts.isCallExpression(call)) return null;
  const callee = withoutOuterWrappers(call.expression);
  if (!ts.isPropertyAccessExpression(callee)) return null;
  if (callee.name.text !== 'reduce' || call.arguments.length !== 2) return null;
  if (!resolvedDeclarations(t.ctx.checker, callee.name).every(isAmbient)) {
    return null;
  }
  const lambda = withoutOuterWrappers(call.arguments[0]!);
  return ts.isArrowFunction(lambda) || ts.isFunctionExpression(lambda)
    ? lambda
    : null;
}

/**
 * What a `reduce` counts with from its start to its result, when the start and
 * everything the lambda gives back are of one kind.
 */
export function reducedKind(
  t: TransformerDelegate,
  call: ts.CallExpression,
): NumberKind | null {
  const lambda = reducerOf(t, call);
  const sum = lambda?.parameters[0];
  if (!lambda || !sum) return null;
  if (assumed.has(sum)) return assumed.get(sum)!;
  const kind = numberKind(t, call.arguments[1]!);
  const values = kind && returnedValues(lambda);
  if (!values) return null;
  assumed.set(sum, kind);
  try {
    return values.every((v) => numberKind(t, v) === kind) ? kind : null;
  } finally {
    assumed.delete(sum);
  }
}
