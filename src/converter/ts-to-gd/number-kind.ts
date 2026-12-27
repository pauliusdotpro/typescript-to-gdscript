/**
 * Whether a number is an int or a float in the running game.
 *
 * TypeScript has one kind of number, GDScript two, and a variable without a
 * type hint holds the kind it was given: `1 / 2` is 0 there and `1.0 / 2` is
 * 0.5. {@link numberKind} is the one answer for whoever emits something that
 * depends on it. Where it is null, emit what is right for both kinds.
 */

import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { isNumberType, numberName } from '../common/number-type.ts';
import { resolveWritten, type Written } from './declared-type.ts';
import {
  contentType,
  emittedType,
  isEngine,
  isEngineValue,
} from './emitted-type.ts';
import { calledKind, declaredInt } from './called-kind.ts';
import { emitNumericLiteral, isIntLiteral } from './literals.ts';
import {
  operatorOfAssignment,
  storesRight,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { isStep } from './place-names.ts';
import { returnedValues } from './runtime-type.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  assignedKind,
  isAssuming,
  reducedKind,
  reducerOf,
} from './number-variable.ts';
import { effectiveNode } from './effective-parent.ts';
import { goesIntoInt, isIntSum } from './number-place.ts';
import { calledDeclaration, declarationsOf } from './value-type.ts';

export type NumberKind = 'int' | 'float';

export const ARITHMETIC = new Set<ts.SyntaxKind>([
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
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
]);

/** What these give is one of their operands. */
const GIVES_AN_OPERAND = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.AmpersandAmpersandToken,
]);

export function isBitwise(operator: ts.SyntaxKind): boolean {
  return BITWISE.has(operator);
}

/** True for a value that is a number, or a number and `null`. */
export function isNumber(t: TransformerDelegate, node: ts.Expression): boolean {
  return isNumberType(t.ctx.checker.getTypeAtLocation(node));
}

export function mayBeNull(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  const type = t.ctx.checker.getTypeAtLocation(node);
  const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  return (type.isUnionType() ? type.getTypes() : [type]).some(
    (m) => !!(m.flags & nullish),
  );
}

/** The kind of number a written type stands for; `number` is a float. */
export function writtenKind(
  t: TransformerDelegate,
  type: Written,
): NumberKind | null {
  const { node, args } = resolveWritten(t, type);
  if (node.kind === ts.SyntaxKind.NumberKeyword) return 'float';
  if (ts.isUnionTypeNode(node)) {
    const kinds = new Set(
      node.types.map((part) => writtenKind(t, { node: part, args })),
    );
    kinds.delete(null);
    return kinds.size === 1 ? [...kinds][0]! : null;
  }
  const resolved = t.ctx.checker.getTypeFromTypeNode(node);
  // `Hero['hp']`, `Pick<Hero, 'hp'>['hp']`, `ReturnType<typeof f>`
  if (!ts.isTypeReferenceNode(node)) return branded(resolved);
  const name = node.typeName.getText();
  const declarations = resolvedDeclarations(t.ctx.checker, node.typeName);
  if ((name === 'int' || name === 'float') && declarations.every(isAmbient)) {
    return name;
  }
  const isEnum = declarations.some(
    (d) => ts.isEnumDeclaration(d) || ts.isEnumMember(d),
  );
  return isEnum && isNumberType(resolved) ? 'int' : branded(resolved);
}

export function branded(type: ts.Type): NumberKind | null {
  const name = numberName(type);
  return name === 'number' ? null : name;
}

/**
 * `int` or `float` when the running game certainly holds that kind, null when
 * it can't be told: ask `null` as "could be both". A place the source calls an
 * `int` holds one (whatever goes there is converted), and a type hint makes a
 * float. A value that is only CALLED a float may still be an int: `max(1, 2)`,
 * an element of an array that was made from whole numbers.
 */
export function numberKind(
  t: TransformerDelegate,
  expr: ts.Expression,
): NumberKind | null {
  const node = withoutOuterWrappers(expr);
  let known = kinds.get(t.ctx.checker);
  if (!known) kinds.set(t.ctx.checker, (known = new WeakMap()));
  const answer = known.get(node);
  if (answer) return answer.kind;
  const kind = kindOf(t, node);
  if (!isAssuming() && returning.size === 0) known.set(node, { kind });
  return kind;
}

const kinds = new WeakMap<
  ts.TypeChecker,
  WeakMap<ts.Node, { kind: NumberKind | null }>
>();

function kindOf(
  t: TransformerDelegate,
  node: ts.Expression,
): NumberKind | null {
  if (ts.isNumericLiteral(node)) {
    const text = emitNumericLiteral(t, node).replaceAll('_', '');
    return isIntLiteral(text) ? 'int' : 'float';
  }
  if (isStep(node)) return numberKind(t, node.operand);
  if (ts.isPrefixUnaryExpression(node)) {
    switch (node.operator) {
      case ts.SyntaxKind.MinusToken:
      case ts.SyntaxKind.PlusToken:
        // `-0` goes out as `-0.0`.
        if (
          node.operator === ts.SyntaxKind.MinusToken &&
          Number(node.operand.getText()) === 0 &&
          !goesIntoInt(t, node)
        ) {
          return 'float';
        }
        return isNumber(t, node.operand) ? numberKind(t, node.operand) : null;
      case ts.SyntaxKind.TildeToken:
        return 'int';
      default:
        return null;
    }
  }
  if (ts.isBinaryExpression(node)) return operationKind(t, node);
  if (ts.isConditionalExpression(node)) {
    const kind = numberKind(t, node.whenTrue);
    return kind === numberKind(t, node.whenFalse) ? kind : null;
  }
  if (ts.isAwaitExpression(node)) {
    const call = withoutOuterWrappers(node.expression);
    return ts.isCallExpression(call)
      ? (callKind(t, call, true) ?? declaredInt(t, node))
      : declaredInt(t, node);
  }
  if (ts.isCallExpression(node)) {
    if (reducerOf(t, node)) return reducedKind(t, node);
    return callKind(t, node, false) ?? declaredInt(t, node);
  }
  if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
    return hintedKind(t, node) ?? declaredInt(t, node);
  }
  return ts.isElementAccessExpression(node)
    ? (elementKind(t, node) ?? declaredInt(t, node))
    : null;
}

function operationKind(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): NumberKind | null {
  const op = node.operatorToken.kind;
  if (isBitwise(op)) return 'int';
  if (op === ts.SyntaxKind.CommaToken) return numberKind(t, node.right);
  const compound = operatorOfAssignment(op);
  if (compound !== null && isBitwise(compound)) return 'int';
  // What `x = 1` and `x += 1` give is what `x` has then.
  const isKept =
    compound !== null &&
    compound !== ts.SyntaxKind.SlashToken &&
    compound !== ts.SyntaxKind.AsteriskAsteriskToken;
  if (GIVES_AN_OPERAND.has(op) || storesRight(op) || isKept) {
    const kind = numberKind(t, node.left);
    return kind === numberKind(t, node.right) ? kind : null;
  }
  if (!ARITHMETIC.has(op)) return null;
  if (!isNumber(t, node.left) || !isNumber(t, node.right)) return null;
  const left = numberKind(t, node.left);
  const right = numberKind(t, node.right);
  if (left === 'float' || right === 'float') return 'float';
  if (op === ts.SyntaxKind.PercentToken && isFloatRemainder(t, node)) {
    return 'float';
  }
  // Goes out as a float division, see `number-operators.ts`.
  if (op === ts.SyntaxKind.SlashToken && !isIntSum(t, node)) return 'float';
  if (
    op === ts.SyntaxKind.AsteriskAsteriskToken &&
    !isWholePower(node.right) &&
    !isIntSum(t, node)
  ) {
    return 'float';
  }
  return left && right;
}

/**
 * A variable that nobody calls a float is most likely an int, `this.count % 2`,
 * and a float in it stops Godot with an error.
 */
export function isName(expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  return ts.isIdentifier(node) || ts.isPropertyAccessExpression(node);
}

/** GDScript has `%` for ints only: what may be a float goes to `fmod()`. */
export function isFloatRemainder(
  t: TransformerDelegate,
  { left, right }: Pick<ts.BinaryExpression, 'left' | 'right'>,
): boolean {
  const isAny = (side: ts.Expression) =>
    !!(t.ctx.checker.getTypeAtLocation(side).flags & ts.TypeFlags.Any);
  const sides = [left, right];
  return (
    sides.every((side) => isNumber(t, side) || isAny(side)) &&
    sides.some((side) => {
      if (!isNumber(t, side)) return false;
      const kind = calledKind(t, side);
      return kind === 'float' || (!kind && !isName(side));
    })
  );
}

/** `n ** 2`: no fraction can come out of two ints. */
export function isWholePower(exponent: ts.Expression): boolean {
  return ts.isNumericLiteral(withoutOuterWrappers(exponent));
}

/** What `Array[float]` and `PackedFloat32Array` give back is a float. */
function elementKind(
  t: TransformerDelegate,
  { expression }: ts.ElementAccessExpression,
): NumberKind | null {
  const node = withoutOuterWrappers(expression);
  if (isEngineValue(t, node)) {
    const { checker } = t.ctx;
    const type = checker.getNonNullableType(checker.getTypeAtLocation(node));
    const element = checker.getIndexInfoOfType(type, ts.IndexKind.Number);
    return element ? branded(element.valueType) : null;
  }
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return null;
  }
  const [d] = declarationsOf(t, node);
  if (!d || (!isWrittenHere(t, d) && !typeNodeOf(d))) return null;
  return kindOfHint(contentType(emittedType(t, d)));
}

/** `int` or `float`, or null for any other type. */
export function kindOfHint(gdType: string | null): NumberKind | null {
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
  if (ts.isParameterDeclaration(d) && !d.type) {
    const call = effectiveNode(d.parent).parent;
    if (call && reducerOf(t, call)?.parameters[0] === d) {
      return reducedKind(t, call as ts.CallExpression);
    }
  }
  // A local holds what it was given, any other name what its hint says.
  if (
    ts.isVariableDeclaration(d) &&
    !d.type &&
    d.initializer &&
    !isAmbient(d) &&
    !ts.findAncestor(d, ts.isModuleBlock)
  ) {
    const kind = assignedKind(t, d);
    if (kind) return kind;
  }
  // The output of this file isn't redone when a value in another one changes.
  if (!isWrittenHere(t, d) && !typeNodeOf(d)) return null;
  return kindOfHint(emittedType(t, d));
}

function isWrittenHere(t: TransformerDelegate, node: ts.Node): boolean {
  return node.getSourceFile() === t.ctx.sourceFile;
}

function typeNodeOf(d: ts.Declaration): ts.TypeNode | undefined {
  return (d as ts.VariableDeclaration).type;
}

/** `lerp` counts with floats, whatever it is given. */
const ALWAYS_FLOAT = 'lerp';

function callKind(
  t: TransformerDelegate,
  call: ts.CallExpression,
  isAwaited: boolean,
): NumberKind | null {
  const declaration = calledDeclaration(t, call);
  if (!declaration) return null;
  if (!isAwaited && !isNumber(t, call)) return null;
  if (t.isGdHelperCall(call, 'as')) {
    const type = call.arguments[1]?.getText();
    return type === 'int' || type === 'float' ? type : null;
  }
  const callee = call.expression.getText();
  if (callee.startsWith('gd.ops.')) return sharedKind(t, call.arguments);
  if (!declaration.type) return returnedKind(t, declaration);
  // `max(a, b)` gives back the int it was given.
  if (
    ts.isIdentifier(call.expression) &&
    isAmbient(declaration) &&
    t.ctx.registry?.returnsVariant(call.expression.text)
  ) {
    if (call.expression.text === ALWAYS_FLOAT) return 'float';
    return sharedKind(t, call.arguments);
  }
  // What a lambda returns is not converted, and a type parameter is no type.
  if (
    ts.isFunctionTypeNode(declaration) ||
    ((ts.isMethodSignatureDeclaration(declaration) ||
      ts.isCallSignatureDeclaration(declaration)) &&
      !isEngine(t, declaration))
  ) {
    return null;
  }
  const passed = passedThrough(t, call, declaration);
  if (passed) return passed;
  const isAsync = declaration.type.getText().startsWith('Promise');
  if (isAsync !== isAwaited) return null;
  const kind = writtenKind(t, { node: declaration.type, args: new Map() });
  // `gd.eval<float>('5')`: nothing converts it.
  return isAmbient(declaration) && call.typeArguments?.length ? null : kind;
}

/** What `pick<T>(a: T, b: T): T` gives back: one of its arguments. */
function passedThrough(
  t: TransformerDelegate,
  call: ts.CallExpression,
  { type, parameters }: ts.SignatureDeclaration,
): NumberKind | null {
  // With `same<float>(3)`, the argument goes out as `3.0`.
  if (call.typeArguments?.length) return null;
  if (!type || !ts.isTypeReferenceNode(type)) return null;
  const isParameter = resolvedDeclarations(t.ctx.checker, type.typeName).some(
    ts.isTypeParameterDeclaration,
  );
  if (!isParameter) return null;
  const name = type.typeName.getText();
  const given: ts.Expression[] = [];
  for (const [i, p] of parameters.entries()) {
    const text = ts.isParameterDeclaration(p) ? p.type?.getText() : undefined;
    const argument = call.arguments[i];
    if (text === name && argument) given.push(argument);
    // It may come out of a list or a callback.
    else if (text && new RegExp(`\\b${name}\\b`).test(text)) return null;
  }
  return given.length > 0 ? sharedKind(t, given) : null;
}

/** The kind all of them have. */
function sharedKind(
  t: TransformerDelegate,
  values: readonly ts.Expression[],
): NumberKind | null {
  const found = new Set(values.map((value) => numberKind(t, value)));
  return found.size === 1 ? [...found][0]! : null;
}

const returning = new Set<ts.Node>();

/** What a function without a written return type gives back. */
function returnedKind(
  t: TransformerDelegate,
  fn: ts.SignatureDeclaration,
): NumberKind | null {
  let values: readonly ts.Expression[] | null = null;
  if (ts.isMethodDeclaration(fn) || ts.isFunctionDeclaration(fn)) {
    values = returnedValues(fn);
  } else if (ts.isArrowFunction(fn) && ts.isExpression(fn.body)) {
    values = [fn.body];
  }
  if (!values || returning.has(fn) || !isWrittenHere(t, fn)) return null;
  returning.add(fn);
  try {
    return sharedKind(t, values);
  } finally {
    returning.delete(fn);
  }
}
