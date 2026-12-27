/**
 * The kind of number a value certainly has while the game runs.
 *
 * `float-slot.ts` goes by what the source calls a number, which is enough to
 * convert it. Where the output has to be right for both kinds (`match`, text,
 * keys), a kind only counts when GDScript makes sure of it: a type hint, which
 * converts, an operator, or a function of the engine.
 */

import * as ts from '../../typescript/index.ts';
import { isNumberType } from '../common/number-type.ts';
import { isFloatRemainder, isWholePower, numberKind } from './number-kind.ts';
import { isIntSum } from './number-place.ts';
import { isAmbient } from '../common/gd-names.ts';
import { resolveWritten, written } from './declared-type.ts';
import {
  contentType,
  emittedType,
  gdTypeOf,
  isEngine,
} from './emitted-type.ts';
import { isDictionaryType } from './dictionary-keys.ts';
import { staysEnum } from './held-values.ts';
import { emitNumericLiteral, isIntLiteral } from './literals.ts';
import { storesRight, withoutOuterWrappers } from './operator-tokens.ts';
import { returnedValues } from './runtime-type.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { calledDeclaration, declarationsOf } from './value-type.ts';

export type NumberKind = 'int' | 'float';

const BITWISE = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
]);

const ARITHMETIC = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.PercentToken,
]);

const proving = new Set<ts.Node>();

/** The kind of a number, null when it can be either, or is no number. */
export function provenKind(
  t: TransformerDelegate,
  expr: ts.Expression,
): NumberKind | null {
  const node = withoutOuterWrappers(expr);
  if (ts.isNumericLiteral(node)) {
    const text = emitNumericLiteral(t, node).replaceAll('_', '');
    return isIntLiteral(text) ? 'int' : 'float';
  }
  if (ts.isPrefixUnaryExpression(node)) {
    if (node.operator === ts.SyntaxKind.TildeToken) return 'int';
    // `-0` goes out as `-0.0`.
    if (ts.isNumericLiteral(node.operand)) return numberKind(t, node);
    return node.operator === ts.SyntaxKind.MinusToken ||
      node.operator === ts.SyntaxKind.PlusToken
      ? provenKind(t, node.operand)
      : null;
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (BITWISE.has(op)) return 'int';
    const left = provenKind(t, node.left);
    const right = provenKind(t, node.right);
    if (left !== 'float' && right !== 'float') {
      const isDivision = op === ts.SyntaxKind.SlashToken;
      const isPower = op === ts.SyntaxKind.AsteriskAsteriskToken;
      if (isDivision || (isPower && !isWholePower(node.right))) {
        // It goes out with a float operand, see `number-operators.ts`.
        if (!isNumber(t, node.left) || !isNumber(t, node.right)) return null;
        return isIntSum(t, node) ? left && right : 'float';
      }
      if (op === ts.SyntaxKind.PercentToken && isFloatRemainder(t, node)) {
        return 'float';
      }
      if (isPower) return left && right;
    } else if (
      op === ts.SyntaxKind.SlashToken ||
      op === ts.SyntaxKind.AsteriskAsteriskToken
    ) {
      return 'float';
    }
    if (!ARITHMETIC.has(op) || !left || !right) return null;
    return left === 'float' || right === 'float' ? 'float' : 'int';
  }
  if (ts.isConditionalExpression(node)) {
    return common([node.whenTrue, node.whenFalse], t);
  }
  if (ts.isAwaitExpression(node)) return provenKind(t, node.expression);
  if (!isNumber(t, node)) return null;
  if (ts.isCallExpression(node)) return callKind(t, node);
  if (ts.isElementAccessExpression(node)) {
    return elementKind(t, node.expression);
  }
  if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
    return nameKind(t, node);
  }
  return null;
}

function common(
  values: readonly ts.Expression[],
  t: TransformerDelegate,
): NumberKind | null {
  const kinds = new Set(values.map((v) => provenKind(t, v)));
  return kinds.size === 1 ? [...kinds][0]! : null;
}

/** Never `null` either: a hint can't promise the kind of a missing value. */
function isNumber(t: TransformerDelegate, node: ts.Expression): boolean {
  const type = t.ctx.checker.getTypeAtLocation(node);
  return (type.isUnionType() ? type.getTypes() : [type]).every(isNumberType);
}

/** Of a hint that a number fits: any but `float` is `int` or an enum. */
function kindOfHint(hint: string | null | undefined): NumberKind | null {
  if (!hint) return null;
  return hint === 'float' ? 'float' : 'int';
}

/** Of a type in the typings of the engine, which does what they say. */
function engineKind(
  t: TransformerDelegate,
  type: ts.TypeNode | undefined,
): NumberKind | null {
  if (!type) return null;
  const { node } = resolveWritten(t, written(type));
  if (node.kind === ts.SyntaxKind.NumberKeyword) return 'float';
  const name = node.getText();
  if (name === 'int' || name === 'float') return name;
  const { flags } = t.ctx.checker.getTypeFromTypeNode(node);
  return flags & ts.TypeFlags.EnumLike ? 'int' : null;
}

/** The hint of the array or dictionary `node` names. */
export function containerType(
  t: TransformerDelegate,
  node: ts.Expression,
): string | null {
  const value = withoutOuterWrappers(node);
  if (!ts.isIdentifier(value) && !ts.isPropertyAccessExpression(value)) {
    return null;
  }
  const [d] = declarationsOf(t, value);
  return d ? emittedType(t, d) : null;
}

function nameKind(
  t: TransformerDelegate,
  node: ts.Identifier | ts.PropertyAccessExpression,
): NumberKind | null {
  const [d] = declarationsOf(t, node);
  if (!d) return null;
  if (ts.isEnumMember(d)) return 'int';
  // The key of a dictionary has no hint, however its type is declared.
  if (
    ts.isPropertyAccessExpression(node) &&
    isDictionaryType(t, t.ctx.checker.getTypeAtLocation(node.expression))
  ) {
    return null;
  }
  if (isAmbient(d) && isEngine(t, d)) {
    const { type } = d as ts.PropertySignatureDeclaration;
    return engineKind(t, type);
  }
  if (staysEnum(t.ctx, d)) return 'int';
  const hint = kindOfHint(emittedType(t, d));
  if (hint || !ts.isVariableDeclaration(d) || isAmbient(d)) return hint;
  if (d.type || proving.has(d)) return null;
  proving.add(d);
  try {
    return localKind(t, d);
  } finally {
    proving.delete(d);
  }
}

/** Of a variable without a hint: that of everything it is given. */
function localKind(
  t: TransformerDelegate,
  d: ts.VariableDeclaration,
): NumberKind | null {
  if (!ts.isVariableDeclarationList(d.parent)) return null;
  if (ts.isForOfStatement(d.parent.parent)) {
    return elementKind(t, d.parent.parent.expression);
  }
  if (!d.initializer) return null;
  const kind = provenKind(t, d.initializer);
  if (!kind || d.parent.flags & ts.NodeFlags.Const) return kind;
  const values = assignedTo(t, d);
  // Another value of the same kind may read the variable itself: `i = i + 1`.
  return values?.every((v) => kindGiven(t, v, d, kind) === kind) ? kind : null;
}

function kindGiven(
  t: TransformerDelegate,
  value: ts.Expression,
  d: ts.VariableDeclaration,
  kind: NumberKind,
): NumberKind | null {
  const node = withoutOuterWrappers(value);
  if (ts.isIdentifier(node) && declarationsOf(t, node).includes(d)) return kind;
  if (
    ts.isBinaryExpression(node) &&
    ARITHMETIC.has(node.operatorToken.kind) &&
    kindGiven(t, node.left, d, kind) === kind &&
    kindGiven(t, node.right, d, kind) === kind
  ) {
    return kind;
  }
  return provenKind(t, node);
}

/** Every value written to a local, null for one that can't be told. */
function assignedTo(
  t: TransformerDelegate,
  d: ts.VariableDeclaration,
): ts.Expression[] | null {
  const name = d.name.getText();
  let scope: ts.Node = d;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  const values: ts.Expression[] = [];
  let isKnown = true;
  const visit = (n: ts.Node): void => {
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
      withoutOuterWrappers(n.left).getText() === name
    ) {
      const op = n.operatorToken.kind;
      if (
        storesRight(op) ||
        op === ts.SyntaxKind.PlusEqualsToken ||
        op === ts.SyntaxKind.MinusEqualsToken ||
        op === ts.SyntaxKind.AsteriskEqualsToken
      ) {
        values.push(n.right);
      } else {
        isKnown = false;
      }
    }
    n.forEachChild(visit);
  };
  visit(scope);
  return isKnown ? values : null;
}

/** Of what is in an array or a dictionary. */
export function elementKind(
  t: TransformerDelegate,
  list: ts.Expression,
): NumberKind | null {
  const node = withoutOuterWrappers(list);
  if (ts.isArrayLiteralExpression(node)) return common(node.elements, t);
  const packed = packedKind(t, node);
  if (packed || !ts.isCallExpression(node)) {
    return packed ?? kindOfHint(contentType(containerType(t, node)));
  }
  const callee = node.expression;
  const [d] = declarationsOf(t, callee);
  if (!d || !isAmbient(d)) return kindOfHint(contentType(callHint(t, node)));
  if (ts.isIdentifier(callee)) return callee.text === 'range' ? 'int' : null;
  if (!ts.isPropertyAccessExpression(callee)) return null;
  const owner = containerType(t, callee.expression);
  if (callee.name.text === 'values') return kindOfHint(contentType(owner));
  return callee.name.text === 'keys' ? dictionaryKeyKind(owner) : null;
}

/** `int` for the hint `Dictionary[int, V]`. Godot converts a key to it. */
export function dictionaryKeyKind(hint: string | null): NumberKind | null {
  const [, key] = /^Dictionary\[(int|float), /.exec(hint ?? '') ?? [];
  return kindOfHint(key);
}

/** Of what a `PackedInt32Array` holds, whoever made it. */
function packedKind(
  t: TransformerDelegate,
  node: ts.Expression,
): NumberKind | null {
  const type = t.ctx.checker.getTypeAtLocation(node);
  const [, name] =
    /^Packed(Int|Byte|Float)/.exec(type.getSymbol()?.name ?? '') ?? [];
  if (!name) return null;
  return name === 'Float' ? 'float' : 'int';
}

function callHint(
  t: TransformerDelegate,
  call: ts.CallExpression,
): string | null {
  const declaration = calledDeclaration(t, call);
  return declaration && !isAmbient(declaration)
    ? gdTypeOf(t, declaration.type)
    : null;
}

function callKind(
  t: TransformerDelegate,
  call: ts.CallExpression,
): NumberKind | null {
  const declaration = calledDeclaration(t, call);
  if (!declaration) return null;
  if (isAmbient(declaration)) {
    if (!isEngine(t, declaration)) return null;
    // `max(): float` returns the int it was given.
    if (
      ts.isIdentifier(call.expression) &&
      t.ctx.registry?.returnsVariant(call.expression.text)
    ) {
      return null;
    }
    return engineKind(t, declaration.type);
  }
  if (
    !ts.isMethodDeclaration(declaration) &&
    !ts.isFunctionDeclaration(declaration)
  ) {
    return null;
  }
  if (declaration.type) return kindOfHint(gdTypeOf(t, declaration.type));
  const values = returnedValues(declaration);
  if (!values || proving.has(declaration)) return null;
  proving.add(declaration);
  try {
    return common(values, t);
  } finally {
    proving.delete(declaration);
  }
}
