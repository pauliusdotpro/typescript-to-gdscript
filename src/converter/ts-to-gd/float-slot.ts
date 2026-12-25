/**
 * Ints and floats, which TypeScript doesn't tell apart.
 *
 * A GDScript variable holds the kind of number it was given, and `1 / 2` is 0
 * where `1.0 / 2` is 0.5. A type hint converts the value, so `speed: float`
 * takes a `200`. Where a place has no hint although the source calls it a
 * `float` (a property of an object type, a tuple, a rest parameter, a signal's
 * argument), a whole number goes out as one: `{ interval: 1 }` as
 * `{"interval": 1.0}`. And a variable without a type that starts with a float
 * gets the hint.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { resolveWritten, type Written } from './declared-type.ts';
import { effectiveNode } from './effective-parent.ts';
import { emittedType, gdPlaceOf, isEngine } from './emitted-type.ts';
import { emitNumericLiteral, isIntLiteral } from './literals.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { returnedValues } from './runtime-type.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  calledDeclaration,
  declarationsOf,
  declaredPlace,
  typeOfExpression,
} from './value-type.ts';

type NumberKind = 'int' | 'float';

/** The kind of number a written type stands for; `number` is a float. */
function writtenKind(t: TransformerDelegate, type: Written): NumberKind | null {
  const { node, args } = resolveWritten(t, type);
  if (node.kind === ts.SyntaxKind.NumberKeyword) return 'float';
  if (ts.isUnionTypeNode(node)) {
    const kinds = new Set(
      node.types.map((part) => writtenKind(t, { node: part, args })),
    );
    kinds.delete(null);
    return kinds.size === 1 ? [...kinds][0]! : null;
  }
  if (!ts.isTypeReferenceNode(node)) return null;
  const name = node.typeName.getText();
  const declarations = resolvedDeclarations(t.ctx.checker, node.typeName);
  if ((name === 'int' || name === 'float') && declarations.every(isAmbient)) {
    return name;
  }
  const isEnum = declarations.some(
    (d) => ts.isEnumDeclaration(d) || ts.isEnumMember(d),
  );
  const type_ = t.ctx.checker.getTypeFromTypeNode(node);
  return isEnum && type_.flags & ts.TypeFlags.NumberLike ? 'int' : null;
}

function isNumber(t: TransformerDelegate, node: ts.Expression): boolean {
  const { checker } = t.ctx;
  const type = checker.getNonNullableType(checker.getTypeAtLocation(node));
  const members = type.isUnionType() ? type.getTypes() : [type];
  return members.every((m) => !!(m.flags & ts.TypeFlags.NumberLike));
}

function mayBeNull(t: TransformerDelegate, node: ts.Expression): boolean {
  const type = t.ctx.checker.getTypeAtLocation(node);
  const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  return (type.isUnionType() ? type.getTypes() : [type]).some(
    (m) => !!(m.flags & nullish),
  );
}

const ARITHMETIC = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AsteriskAsteriskToken,
]);

const BITWISE = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
]);

/**
 * What GDScript computes for `expr`, when that is certain. A float counts by
 * the hint its declaration goes out with, see {@link declaredInt}.
 */
function computedKind(
  t: TransformerDelegate,
  expr: ts.Expression,
): NumberKind | null {
  const node = withoutOuterWrappers(expr);
  if (ts.isNumericLiteral(node)) {
    const text = emitNumericLiteral(t, node).replaceAll('_', '');
    return isIntLiteral(text) ? 'int' : 'float';
  }
  if (ts.isPrefixUnaryExpression(node)) {
    switch (node.operator) {
      case ts.SyntaxKind.MinusToken:
      case ts.SyntaxKind.PlusToken:
        return isNumber(t, node.operand) ? operandKind(t, node.operand) : null;
      case ts.SyntaxKind.TildeToken:
        return 'int';
      default:
        return null;
    }
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (BITWISE.has(op)) return 'int';
    if (!ARITHMETIC.has(op)) return null;
    if (!isNumber(t, node.left) || !isNumber(t, node.right)) return null;
    const left = operandKind(t, node.left);
    const right = operandKind(t, node.right);
    if (left === 'float' || right === 'float') return 'float';
    return left && right;
  }
  if (ts.isConditionalExpression(node)) {
    const kind = computedKind(t, node.whenTrue);
    return kind === computedKind(t, node.whenFalse) ? kind : null;
  }
  if (ts.isCallExpression(node)) {
    return callKind(t, node) ?? declaredInt(t, node);
  }
  if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
    return hintedKind(t, node) ?? declaredInt(t, node);
  }
  return ts.isElementAccessExpression(node) ? declaredInt(t, node) : null;
}

/** The kind the source calls a value, an element or a property say. */
function declaredKind(
  t: TransformerDelegate,
  node: ts.Expression,
): NumberKind | null {
  if (!isNumber(t, node)) return null;
  const type = typeOfExpression(t, node);
  return type && writtenKind(t, type);
}

/**
 * `int` for a value the source calls one, without a hint that makes it so. A
 * cast of what is a float already changes nothing. The other way round is no
 * use: a value that is only called a float may be `null`, which a hint refuses.
 */
function declaredInt(
  t: TransformerDelegate,
  node: ts.Expression,
): 'int' | null {
  return declaredKind(t, node) === 'int' ? 'int' : null;
}

/** An operand can't be `null`, so what it is called is enough. */
function operandKind(
  t: TransformerDelegate,
  node: ts.Expression,
): NumberKind | null {
  return computedKind(t, node) ?? declaredKind(t, withoutOuterWrappers(node));
}

/** `int` or `float`, or null for any other type. */
function kindOfHint(gdType: string | null): NumberKind | null {
  return gdType === 'int' || gdType === 'float' ? gdType : null;
}

function hintedKind(
  t: TransformerDelegate,
  node: ts.Identifier | ts.PropertyAccessExpression,
): NumberKind | null {
  if (!isNumber(t, node)) return null;
  const [d] = declarationsOf(t, node);
  if (!d) return null;
  if (ts.isEnumMember(d)) return 'int';
  // The engine's own properties: `position.x`.
  if (isAmbient(d) && isEngine(t, d)) {
    const { type } = d as ts.PropertySignatureDeclaration;
    return type ? writtenKind(t, { node: type, args: new Map() }) : null;
  }
  // A local that is never assigned again is exactly its value, any other name
  // what its hint says.
  if (
    ts.isVariableDeclaration(d) &&
    !d.type &&
    d.initializer &&
    !isAmbient(d) &&
    !ts.findAncestor(d, ts.isModuleBlock) &&
    (d.parent.flags & ts.NodeFlags.Const || !isAssigned(d)) &&
    !inferring.has(d)
  ) {
    inferring.add(d);
    try {
      return computedKind(t, d.initializer);
    } finally {
      inferring.delete(d);
    }
  }
  return kindOfHint(emittedType(t, d));
}

function callKind(
  t: TransformerDelegate,
  call: ts.CallExpression,
): NumberKind | null {
  const declaration = calledDeclaration(t, call);
  if (!declaration || !isNumber(t, call)) return null;
  if (!declaration.type) return returnedKind(t, declaration);
  // `max(): float` returns the int it was given.
  if (
    ts.isIdentifier(call.expression) &&
    isAmbient(declaration) &&
    t.ctx.registry?.returnsVariant(call.expression.text)
  ) {
    return null;
  }
  // What a lambda returns is not converted, and a type parameter is no type.
  if (ts.isFunctionTypeNode(declaration)) return null;
  const isAsync = declaration.type.getText().startsWith('Promise');
  return isAsync
    ? null
    : writtenKind(t, { node: declaration.type, args: new Map() });
}

/** What a function without a written return type gives back. */
function returnedKind(
  t: TransformerDelegate,
  fn: ts.SignatureDeclaration,
): NumberKind | null {
  if (!ts.isMethodDeclaration(fn) && !ts.isFunctionDeclaration(fn)) return null;
  const values = returnedValues(fn);
  if (!values || inferring.has(fn)) return null;
  inferring.add(fn);
  try {
    const kinds = new Set(values.map((v) => computedKind(t, v)));
    return kinds.size === 1 ? [...kinds][0]! : null;
  } finally {
    inferring.delete(fn);
  }
}

// ─── Hints for variables without a type ──────────────────────

const inferring = new Set<ts.Node>();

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
  if (d.type || !d.initializer || inferring.has(d)) return null;
  if (ts.isPropertyDeclaration(d) && isReadonly(d)) return null;
  if (ts.isVariableDeclaration(d) && ts.isVariableDeclarationList(d.parent)) {
    if (d.parent.flags & ts.NodeFlags.Const) return null;
    // Nothing else is ever in it, so it needs no hint.
    if (!hasFloatLiteral(t, d.initializer) && !isAssigned(d)) return null;
  }
  if (mayBeNull(t, d.initializer) || !isNumber(t, d.initializer)) return null;
  inferring.add(d);
  try {
    return computedKind(t, d.initializer) === 'float' ? 'float' : null;
  } finally {
    inferring.delete(d);
  }
}

function hasFloatLiteral(t: TransformerDelegate, node: ts.Node): boolean {
  if (ts.isNumericLiteral(node)) return computedKind(t, node) === 'float';
  if (ts.isCallExpression(node)) return false;
  return !!node.forEachChild((child) => hasFloatLiteral(t, child));
}

/** True for a local that is given a new value somewhere. */
function isAssigned(d: ts.VariableDeclaration): boolean {
  const name = d.name.getText();
  let scope: ts.Node = d;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  const assigns = (n: ts.Node): boolean =>
    (ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      withoutOuterWrappers(n.left).getText() === name) ||
    !!n.forEachChild(assigns);
  return assigns(scope);
}

function isReadonly(d: ts.PropertyDeclaration): boolean {
  return !!d.modifiers?.some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword);
}

// ─── Whole numbers in places declared as a float ─────────────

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
    parent.operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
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
    : isNumber(t, init) && computedKind(t, init) === 'float';
}

/**
 * The text of a numeric literal for the place it stands in: `1.0` for a `1`
 * where a float is meant and GDScript has no hint that would convert it.
 */
export function floatLiteral(
  t: TransformerDelegate,
  node: ts.NumericLiteral,
  text: string,
): string {
  if (!isIntLiteral(text.replaceAll('_', ''))) return text;
  let value: ts.Expression = node;
  for (;;) {
    const { parent } = value;
    if (!isSigned(parent) && !ts.isParenthesizedExpression(parent)) break;
    value = parent;
  }
  if (!isUnhintedFloat(t, value)) return text;
  return /^\d/.test(text) && !/^0[xob]/i.test(text)
    ? `${text}.0`
    : `${BigInt(text.replaceAll('_', ''))}.0`;
}

/**
 * True for a number that goes to a place declared as a float and isn't known to
 * be one, so it is cast. That changes nothing about a float.
 */
export function needsFloatCast(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  if (
    !ts.isIdentifier(node) &&
    !ts.isPropertyAccessExpression(node) &&
    !ts.isElementAccessExpression(node) &&
    !ts.isCallExpression(node) &&
    !ts.isBinaryExpression(node) &&
    !ts.isPrefixUnaryExpression(node)
  ) {
    return false;
  }
  if (isSignedLiteral(node) || !isNumber(t, node)) return false;
  // `null` stays `null`.
  if (mayBeNull(t, effectiveNode(node) as ts.Expression)) return false;
  return operandKind(t, node) !== 'float' && isUnhintedFloat(t, node);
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
