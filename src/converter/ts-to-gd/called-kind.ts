/** What the source calls a number, whatever it is in the running game. */

import * as ts from '../../typescript/index.ts';
import { isNumberEnum } from '../common/number-type.ts';
import {
  ARITHMETIC,
  branded,
  isNumber,
  numberKind,
  writtenKind,
  type NumberKind,
} from './number-kind.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { typeOfExpression } from './value-type.ts';

/**
 * The kind a number has, or the one the source calls it. A calculation with
 * something that is called a float is called one as well.
 */
export function calledKind(
  t: TransformerDelegate,
  expr: ts.Expression,
): NumberKind | null {
  const node = withoutOuterWrappers(expr);
  const kind = numberKind(t, node) ?? declaredKind(t, node);
  if (kind) return kind;
  if (ts.isConditionalExpression(node)) {
    const parts = [node.whenTrue, node.whenFalse];
    return parts.some((part) => calledKind(t, part) === 'float')
      ? 'float'
      : null;
  }
  if (ts.isPrefixUnaryExpression(node)) return calledKind(t, node.operand);
  if (
    !ts.isBinaryExpression(node) ||
    !ARITHMETIC.has(node.operatorToken.kind) ||
    !isNumber(t, node.left) ||
    !isNumber(t, node.right)
  ) {
    return null;
  }
  const left = calledKind(t, node.left);
  const right = calledKind(t, node.right);
  return left === 'float' || right === 'float' ? 'float' : left && right;
}

/** The kind the source calls a value, an element or a property say. */
export function declaredKind(
  t: TransformerDelegate,
  expr: ts.Expression,
): NumberKind | null {
  const node = withoutOuterWrappers(expr);
  if (!isNumber(t, node)) return null;
  const resolved = t.ctx.checker.getTypeAtLocation(node);
  const kind = isNumberEnum(resolved) ? 'int' : branded(resolved);
  if (kind) return kind;
  const choices = choicesOf(node);
  if (choices) {
    const [first, ...rest] = choices.map(
      (c) => numberKind(t, c) ?? declaredKind(t, c),
    );
    return rest.every((k) => k === first) ? first! : null;
  }
  const type = typeOfExpression(t, node);
  return type && writtenKind(t, type);
}

/** The values that an expression hands out one of, null for any other. */
function choicesOf(node: ts.Expression): readonly ts.Expression[] | null {
  if (ts.isConditionalExpression(node)) return [node.whenTrue, node.whenFalse];
  return ts.isBinaryExpression(node) &&
    (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
    ? [node.left, node.right]
    : null;
}

/**
 * `int` for a value the source calls one, without a hint that makes it so. The
 * other way round says nothing: what is called a float may be an int.
 */
export function declaredInt(
  t: TransformerDelegate,
  node: ts.Expression,
): 'int' | null {
  return declaredKind(t, node) === 'int' ? 'int' : null;
}

/** An operand that is, or is called, an int. */
export function isCertainlyInt(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  return (numberKind(t, node) ?? declaredKind(t, node)) === 'int';
}
