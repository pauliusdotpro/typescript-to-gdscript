/**
 * The operators whose result depends on the kind of the numbers: `/`, `%`, `**`
 * and the bit operators. TypeScript divides as floats, always. GDScript cuts
 * off the fraction for two ints, so unless the result goes into an `int`, one
 * side goes out as a float: `n / 2.0`, `float(a) / b`.
 */

import * as ts from '../../typescript/index.ts';
import { gdPlaceOf } from './emitted-type.ts';
import { checkEarlyCut } from './number-checks.ts';
import { isIntLiteral } from './literals.ts';
import { wholeFloat } from './float-slot.ts';
import { calledKind, declaredKind } from './called-kind.ts';
import {
  isBitwise,
  isFloatRemainder,
  isName,
  isNumber,
  isWholePower,
  kindOfHint,
  numberKind,
} from './number-kind.ts';
import { isIntCast, isIntSum } from './number-place.ts';
import {
  operatorOfAssignment,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { atom, infix, type GdExpr } from './precedence.ts';
import { provenKind } from './proven-kind.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** `a op b` for two numbers, null when nothing about it is special. */
export function emitNumberOperation(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): GdExpr | null {
  const op = node.operatorToken.kind;
  if (isBitwise(op)) {
    if (!mayBeFloat(t, node.left) && !mayBeFloat(t, node.right)) return null;
    const text = ts.tokenToString(op)!;
    return infix(text, wholeOperand(t, node.left), wholeOperand(t, node.right));
  }
  if (op === ts.SyntaxKind.PercentToken) {
    if (!isFloatRemainder(t, node)) return null;
    const left = ungrouped(t.emitExpression(node.left));
    const right = ungrouped(t.emitExpression(node.right));
    return atom(`fmod(${left}, ${right})`);
  }
  if (!needsFloatOperand(t, node)) {
    checkEarlyCut(t, node);
    return null;
  }
  const isPower = op === ts.SyntaxKind.AsteriskAsteriskToken;
  const [left, right] = withFloat(t, node.left, node.right, isPower);
  return infix(isPower ? '**' : '/', left, right);
}

/**
 * `int(a / b)` of two ints: GDScript's `a / b` is that already. They have to be
 * ints for sure, what is read from JSON is a float whatever its type says. Null
 * for any other call.
 */
export function emitIntDivision(
  t: TransformerDelegate,
  call: ts.CallExpression,
): GdExpr | null {
  const [value] = call.arguments;
  if (!value || !isIntCast(t, call)) return null;
  const node = withoutOuterWrappers(value);
  if (
    !ts.isBinaryExpression(node) ||
    node.operatorToken.kind !== ts.SyntaxKind.SlashToken ||
    provenKind(t, node.left) !== 'int' ||
    provenKind(t, node.right) !== 'int'
  ) {
    return null;
  }
  return t.emitGdExpr(value);
}

/** A number that a bit operator needs as an int, see {@link isName}. */
function mayBeFloat(t: TransformerDelegate, node: ts.Expression): boolean {
  if (!isNumber(t, node) || numberKind(t, node) === 'int') return false;
  if (calledKind(t, node) === 'float') return true;
  return !isName(node);
}

/** An operand of a bit operator, which takes no float in GDScript. */
function wholeOperand(t: TransformerDelegate, node: ts.Expression): GdExpr {
  return asInt(t, node, t.emitGdExpr(node));
}

/** `value`, the output for `node`, as an int. */
function asInt(
  t: TransformerDelegate,
  node: ts.Expression,
  value: GdExpr,
): GdExpr {
  return mayBeFloat(t, node) ? castTo('int', value) : value;
}

/** `~x` of a float: `~~x` and `x | 0` are how JavaScript drops a fraction. */
export function emitBitNotOperand(
  t: TransformerDelegate,
  node: ts.PrefixUnaryExpression,
): GdExpr {
  return node.operator === ts.SyntaxKind.TildeToken
    ? wholeOperand(t, node.operand)
    : t.emitGdExpr(node.operand);
}

function needsFloatOperand(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): boolean {
  const op = node.operatorToken.kind;
  if (
    op !== ts.SyntaxKind.SlashToken &&
    op !== ts.SyntaxKind.AsteriskAsteriskToken
  ) {
    return false;
  }
  if (!mayBeInts(t, op, node.left, node.right)) return false;
  return !isIntSum(t, node);
}

/** True when GDScript could compute `left op right` with ints, and lose by it. */
function mayBeInts(
  t: TransformerDelegate,
  op: ts.SyntaxKind,
  left: ts.Expression,
  right: ts.Expression,
): boolean {
  if (op === ts.SyntaxKind.AsteriskAsteriskToken && isWholePower(right)) {
    return false;
  }
  return numberKind(t, left) !== 'float' && numberKind(t, right) !== 'float';
}

/**
 * Both operands, one of them made a float: a literal by its spelling, else the
 * left one. An `any` may hold a vector, which divides by a float but is none.
 */
function withFloat(
  t: TransformerDelegate,
  left: ts.Expression,
  right: ts.Expression,
  isPower: boolean,
): [GdExpr, GdExpr] {
  const l = t.emitGdExpr(left);
  const r = t.emitGdExpr(right);
  if (isIntText(r.text) && !isPower) return [l, atom(wholeFloat(r.text))];
  if (isIntText(l.text)) return [atom(wholeFloat(l.text)), r];
  if (isNumber(t, left)) return [castTo('float', l), r];
  if (isNumber(t, right)) return [l, castTo('float', r)];
  return [infix('*', atom('1.0'), l), r];
}

function isIntText(text: string): boolean {
  return isIntLiteral(text.replaceAll('_', ''));
}

function castTo(type: 'int' | 'float', e: GdExpr): GdExpr {
  return atom(`${type}(${ungrouped(e.text)})`);
}

/** Without parentheses around the whole, which a call brings itself. */
function ungrouped(text: string): string {
  const inner = /^\(([^()"']*(?:\([^()"']*\)[^()"']*)*)\)$/.exec(text)?.[1];
  return inner ?? text;
}

// ─── Compound assignment ─────────────────────────────────────

type Compound = ts.BinaryExpression;

/** `value`, the output for the right side of `target op= value`. */
export function compoundRight(
  t: TransformerDelegate,
  { left, right, operatorToken }: Compound,
  value: GdExpr,
): GdExpr {
  const op = operatorOfAssignment(operatorToken.kind);
  if (op === null) return value;
  if (isBitwise(op)) return asInt(t, right, value);
  const isDivision =
    op === ts.SyntaxKind.SlashToken ||
    op === ts.SyntaxKind.AsteriskAsteriskToken;
  // In an int, the fraction is cut off when it is stored, and not before.
  if (
    !isDivision ||
    !mayBeInts(t, op, left, right) ||
    numberKind(t, left) === 'int'
  ) {
    return value;
  }
  return isIntText(value.text)
    ? atom(wholeFloat(value.text))
    : castTo('float', value);
}

/**
 * True for `target op= value` where GDScript has no such assignment, or gives
 * another result: `x %= 2` and `x |= 0` of a float, `hero.hp *= 1.5` where
 * nothing in GDScript knows that `hp` is an int.
 */
export function needsWholeValue(
  t: TransformerDelegate,
  node: Compound,
): boolean {
  const op = operatorOfAssignment(node.operatorToken.kind);
  if (op === null) return false;
  if (isBitwise(op)) return mayBeFloat(t, node.left);
  return (
    isUnhintedIntTarget(t, node) ||
    (op === ts.SyntaxKind.PercentToken && isFloatRemainder(t, node))
  );
}

/** The new value of the target, from the old one and {@link compoundRight}. */
export function compoundValue(
  t: TransformerDelegate,
  node: Compound,
  old: GdExpr,
  value: GdExpr,
): GdExpr {
  const op = operatorOfAssignment(node.operatorToken.kind)!;
  if (isBitwise(op)) {
    return infix(ts.tokenToString(op)!, asInt(t, node.left, old), value);
  }
  const result =
    op === ts.SyntaxKind.PercentToken
      ? atom(`fmod(${old.text}, ${value.text})`)
      : infix(ts.tokenToString(op)!, old, value);
  return isUnhintedIntTarget(t, node) ? castTo('int', result) : result;
}

function isUnhintedIntTarget(t: TransformerDelegate, node: Compound): boolean {
  const op = operatorOfAssignment(node.operatorToken.kind)!;
  if (isBitwise(op) || !isNumber(t, node.right)) return false;
  if (numberKind(t, node.right) === 'int') return false;
  if (declaredKind(t, node.left) !== 'int') return false;
  const place = gdPlaceOf(t, node.right);
  return !place.isEngine && kindOfHint(place.gdType) === null;
}
