/**
 * Whole numbers in places the source calls a float, and the other way round.
 *
 * A type hint converts the value, so `speed: float` takes a `200` and `hp: int`
 * a `2.0`. Where a place has no hint although the source calls it a `float` or
 * an `int` (a property of an object type, a tuple, a rest parameter, a signal's
 * argument), the number goes out as one: `{ interval: 1 }` as
 * `{"interval": 1.0}`, `{ level: n * 0.5 }` as `{"level": int(n * 0.5)}`.
 */

import * as ts from '../../typescript/index.ts';
import { effectiveNode } from './effective-parent.ts';
import { gdPlaceOf } from './emitted-type.ts';
import { isIntLiteral } from './literals.ts';
import { calledKind } from './called-kind.ts';
import {
  isNumber,
  kindOfHint,
  mayBeNull,
  numberKind,
  writtenKind,
  type NumberKind,
} from './number-kind.ts';
import { goesIntoInt } from './number-place.ts';
import { storesRight, withoutOuterWrappers } from './operator-tokens.ts';
import { provenKind } from './proven-kind.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  declarationsOf,
  declaredPlace,
  typeOfExpression,
} from './value-type.ts';

/** True when `node` goes to a place the source calls a float, without a hint. */
function isUnhintedFloat(t: TransformerDelegate, node: ts.Expression): boolean {
  const type = declaredPlace(t, node);
  if (type) {
    if (writtenKind(t, type) !== 'float') return false;
  } else if (!isFloatTarget(t, node)) {
    return false;
  }
  const place = gdPlaceOf(t, node);
  return !place.isEngine && kindOfHint(place.gdType) === null;
}

/** `v = 3` for a `v` without a written type that started with a float. */
function isFloatTarget(t: TransformerDelegate, node: ts.Expression): boolean {
  let value: ts.Node = node;
  while (
    ts.isParenthesizedExpression(value.parent) ||
    ts.isConditionalExpression(value.parent)
  ) {
    value = value.parent;
  }
  const { parent } = value;
  if (
    !ts.isBinaryExpression(parent) ||
    !storesRight(parent.operatorToken.kind) ||
    parent.right !== value
  ) {
    return false;
  }
  const target = withoutOuterWrappers(parent.left);
  if (!ts.isPropertyAccessExpression(target) && !ts.isIdentifier(target)) {
    return false;
  }
  const [d] = declarationsOf(t, target);
  const init =
    d &&
    (ts.isPropertyAssignment(d) || ts.isVariableDeclaration(d)) &&
    d.initializer;
  if (!init) return false;
  const type = typeOfExpression(t, init);
  return type
    ? writtenKind(t, type) === 'float'
    : isNumber(t, init) && calledKind(t, init) === 'float';
}

/**
 * The text of a numeric literal for the place it stands in: `1.0` for a `1`
 * where a float is meant and GDScript has no hint that would convert it, `1000`
 * for a `1e3` where an int is.
 */
export function placedLiteral(
  t: TransformerDelegate,
  node: ts.NumericLiteral,
  text: string,
): string {
  let value: ts.Expression = node;
  for (;;) {
    const { parent } = value;
    if (!isSigned(parent) && !ts.isParenthesizedExpression(parent)) break;
    value = parent;
  }
  if (!isIntLiteral(text.replaceAll('_', ''))) {
    if (!goesIntoInt(t, value)) return text;
    const number = Number(text.replaceAll('_', ''));
    if (Number.isSafeInteger(number)) return String(number);
    return isUnhintedInt(t, value) ? `int(${text})` : text;
  }
  // An int has no `-0`.
  const isMinusZero =
    Number(node.text) === 0 &&
    ts.isPrefixUnaryExpression(node.parent) &&
    node.parent.operator === ts.SyntaxKind.MinusToken;
  return isUnhintedFloat(t, value) || (isMinusZero && !goesIntoInt(t, value))
    ? wholeFloat(text)
    : text;
}

/** `2.0` for `2`, `255.0` for `0xff`. */
export function wholeFloat(text: string): string {
  return /^\d/.test(text) && !/^0[xob]/i.test(text)
    ? `${text}.0`
    : `${BigInt(text.replaceAll('_', ''))}.0`;
}

/**
 * The conversion a number needs because its place is declared as the other
 * kind and has no hint, null for none. It changes nothing about a number that
 * is of that kind already, so one that can't be told gets it, too.
 */
export function neededCast(
  t: TransformerDelegate,
  node: ts.Expression,
): NumberKind | null {
  if (
    !ts.isIdentifier(node) &&
    !ts.isPropertyAccessExpression(node) &&
    !ts.isElementAccessExpression(node) &&
    !ts.isCallExpression(node) &&
    !ts.isBinaryExpression(node) &&
    !ts.isPrefixUnaryExpression(node)
  ) {
    return null;
  }
  if (isSignedLiteral(node) || !isNumber(t, node)) return null;
  // What is looked at first may be missing, whatever its type says.
  const { parent } = effectiveNode(node);
  if (
    ts.isBinaryExpression(parent) &&
    parent.left === effectiveNode(node) &&
    (parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      parent.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return null;
  }
  // `null` stays `null`.
  if (mayBeNull(t, effectiveNode(node) as ts.Expression)) return null;
  const kind = numberKind(t, node);
  if (calledKind(t, node) !== 'float' && isUnhintedFloat(t, node)) {
    return 'float';
  }
  // Two numbers from JSON that are only called ints still leave a fraction.
  const isInt =
    kind === 'int' && (!isDivision(node) || provenKind(t, node) === 'int');
  return !isInt && isUnhintedInt(t, node) ? 'int' : null;
}

function isDivision(node: ts.Expression): boolean {
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.SlashToken
  );
}

/** True when `node` goes to a place the source calls an int, without a hint. */
function isUnhintedInt(t: TransformerDelegate, node: ts.Expression): boolean {
  const { parent } = effectiveNode(node);
  // An index and `int(x)` take any number, a bit operator converts by itself.
  if (
    ts.isElementAccessExpression(parent) ||
    ts.isBinaryExpression(parent) !== isAssignment(parent) ||
    ts.isPrefixUnaryExpression(parent) ||
    !goesIntoInt(t, node)
  ) {
    return false;
  }
  const place = gdPlaceOf(t, node);
  return !place.isEngine && kindOfHint(place.gdType) === null;
}

function isAssignment(node: ts.Node): boolean {
  return ts.isBinaryExpression(node) && storesRight(node.operatorToken.kind);
}

/** `-1`: {@link floatLiteral} has made it a float already. */
function isSignedLiteral(node: ts.Expression): boolean {
  for (;;) {
    if (ts.isParenthesizedExpression(node)) node = node.expression;
    else if (isSigned(node)) node = node.operand;
    else return ts.isNumericLiteral(node);
  }
}

function isSigned(node: ts.Node): node is ts.PrefixUnaryExpression {
  return (
    ts.isPrefixUnaryExpression(node) &&
    (node.operator === ts.SyntaxKind.MinusToken ||
      node.operator === ts.SyntaxKind.PlusToken)
  );
}
