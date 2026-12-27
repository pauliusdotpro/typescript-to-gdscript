/** Whether the place a number goes into is an int's, as the source says. */

import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { numberName } from '../common/number-type.ts';
import { isDictionaryType } from './dictionary-keys.ts';
import { effectiveNode } from './effective-parent.ts';
import { calledKind } from './called-kind.ts';
import { ARITHMETIC, isBitwise, isNumber, writtenKind } from './number-kind.ts';
import { isAssuming } from './number-variable.ts';
import { storesRight, withoutOuterWrappers } from './operator-tokens.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { declaredPlace, destinationOf } from './value-type.ts';

/**
 * True for a number that becomes an int right where it stands: it goes into a
 * declared `int`, an index, `int(...)` or a bit operator. JavaScript's bit
 * operators drop a fraction, too, so `(a / b) | 0` is an int division.
 */
export function goesIntoInt(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  const to = destinationOf(node);
  if (!to) return false;
  const { parent, value } = to;
  if (ts.isPropertyAssignment(parent) && parent.initializer !== value) {
    return false;
  }
  if (ts.isBinaryExpression(parent)) {
    const op = parent.operatorToken.kind;
    if (isBitwise(op)) return true;
    if (!storesRight(op) || parent.right !== value) {
      return false;
    }
  } else if (ts.isPrefixUnaryExpression(parent)) {
    return parent.operator === ts.SyntaxKind.TildeToken;
  } else if (ts.isElementAccessExpression(parent)) {
    return parent.argumentExpression === value && isIndex(t, parent);
  } else if (ts.isCallExpression(parent) && isIntCast(t, parent)) {
    return true;
  }
  if (ts.isArrayLiteralExpression(parent) && isPackedInts(t, parent)) {
    return true;
  }
  const place = declaredPlace(t, node);
  const kind = place && writtenKind(t, place);
  if (kind) return kind === 'int';
  // Through an inferred type, which nobody wrote down.
  const type = hasPlace(parent) && t.ctx.checker.getContextualType(value);
  return !!type && numberName(type) === 'int';
}

/** The whole sum or product `node` is a part of. */
function arithmeticAround(
  t: TransformerDelegate,
  node: ts.Expression,
): ts.Expression {
  for (let top = node; ;) {
    const { parent } = effectiveNode(top);
    const isPart =
      (ts.isBinaryExpression(parent) &&
        ARITHMETIC.has(parent.operatorToken.kind) &&
        // `a / 2 + text` is a text.
        isNumber(t, parent)) ||
      (ts.isPrefixUnaryExpression(parent) &&
        parent.operator !== ts.SyntaxKind.TildeToken);
    if (!isPart) return top;
    top = parent;
  }
}

/**
 * True for a part of a computation that is multiplied or divided again, so
 * that a fraction dropped here changes more than the fraction of the result.
 */
export function isScaled(t: TransformerDelegate, node: ts.Expression): boolean {
  const top = arithmeticAround(t, node);
  for (let part: ts.Node = node; part !== top; part = part.parent) {
    const { parent } = part;
    if (
      ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind !== ts.SyntaxKind.PlusToken &&
      parent.operatorToken.kind !== ts.SyntaxKind.MinusToken
    ) {
      return true;
    }
  }
  return false;
}

const sums = new WeakMap<ts.TypeChecker, WeakMap<ts.Node, boolean>>();

/**
 * True for a part of a computation that goes into an `int` and has only ints
 * in it. GDScript counts with ints all the way there, like GDScript code does.
 */
export function isIntSum(t: TransformerDelegate, node: ts.Expression): boolean {
  const top = arithmeticAround(t, node);
  let known = sums.get(t.ctx.checker);
  if (!known) sums.set(t.ctx.checker, (known = new WeakMap()));
  let answer = known.get(top);
  if (answer === undefined) {
    answer = goesIntoInt(t, top) && !hasFloatPart(t, top);
    if (!isAssuming()) known.set(top, answer);
  }
  return answer;
}

function hasFloatPart(t: TransformerDelegate, expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  if (ts.isBinaryExpression(node) && ARITHMETIC.has(node.operatorToken.kind)) {
    return hasFloatPart(t, node.left) || hasFloatPart(t, node.right);
  }
  if (ts.isPrefixUnaryExpression(node)) return hasFloatPart(t, node.operand);
  return isNumber(t, node) && calledKind(t, node) === 'float';
}

/** The array in `PackedInt32Array([1, 2])`. */
function isPackedInts(
  t: TransformerDelegate,
  array: ts.ArrayLiteralExpression,
): boolean {
  const { parent } = effectiveNode(array);
  if (!ts.isCallExpression(parent) || !ts.isIdentifier(parent.expression)) {
    return false;
  }
  if (!t.ctx.registry?.isConstructor(parent.expression.text)) return false;
  const type = t.ctx.checker.getTypeAtLocation(parent);
  const element = t.ctx.checker.getIndexInfoOfType(type, ts.IndexKind.Number);
  return !!element && numberName(element.valueType) === 'int';
}

function hasPlace(parent: ts.Node): boolean {
  return (
    ts.isBinaryExpression(parent) ||
    ts.isCallExpression(parent) ||
    ts.isNewExpression(parent) ||
    ts.isReturnStatement(parent) ||
    ts.isArrowFunction(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isArrayLiteralExpression(parent) ||
    ts.isVariableDeclaration(parent) ||
    ts.isPropertyDeclaration(parent) ||
    ts.isParameterDeclaration(parent)
  );
}

/** GDScript's `int(x)`. */
export function isIntCast(
  t: TransformerDelegate,
  call: ts.CallExpression,
): boolean {
  return (
    ts.isIdentifier(call.expression) &&
    call.expression.text === 'int' &&
    resolvedDeclarations(t.ctx.checker, call.expression).every(isAmbient)
  );
}

/** An index, not the key of a dictionary (`dictionary-keys.ts`). */
function isIndex(
  t: TransformerDelegate,
  access: ts.ElementAccessExpression,
): boolean {
  const { checker } = t.ctx;
  const type = checker.getNonNullableType(
    checker.getTypeAtLocation(access.expression),
  );
  return (
    !isDictionaryType(t, type) &&
    !!checker.getIndexInfoOfType(type, ts.IndexKind.Number)
  );
}
