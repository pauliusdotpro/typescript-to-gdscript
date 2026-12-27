/** What kind of value an expression gives, as far as the traps need it. */

import * as ts from '../../../typescript/index.ts';
import { isAmbient } from '../../common/gd-names.ts';
import { isArrayLikeType } from '../diagnostics.ts';
import { isDictionaryType } from '../dictionary-keys.ts';
import { isEngine } from '../emitted-type.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { declarationsOf } from '../value-type.ts';

const NULLISH = ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;

/** The types a value may have, without `null`. */
export function partsOf(type: ts.Type): readonly ts.Type[] {
  const parts = type.isUnionType() ? type.getTypes() : [type];
  return parts.filter((part) => !(part.flags & NULLISH));
}

export const typeOf = (t: TransformerDelegate, node: ts.Expression): ts.Type =>
  t.ctx.checker.getTypeAtLocation(node);

/** `any` and `unknown`, but not what TypeScript has an error about. */
export const isUntyped = (type: ts.Type): boolean =>
  !!(type.flags & ts.TypeFlags.AnyOrUnknown) && !type.isErrorType();

/** The name of a type without members of a class: `Vector2`, `String`, `Array`. */
function builtInName(t: TransformerDelegate, type: ts.Type): string | null {
  if (type.flags & ts.TypeFlags.StringLike) return 'String';
  if (isArrayLikeType(type, t.ctx.checker)) return 'Array';
  const symbol = type.getSymbol();
  const name = symbol?.name;
  if (
    name &&
    t.ctx.registry?.isConstructor(name) &&
    ts.getDeclarations(symbol).every(isAmbient)
  ) {
    return name;
  }
  return isDictionaryType(t, type) ? 'Dictionary' : null;
}

/** The one built-in type of a value, null for a class, `any` or several. */
export function builtInOf(
  t: TransformerDelegate,
  node: ts.Expression,
): string | null {
  const names = new Set(
    partsOf(typeOf(t, node)).map((part) => builtInName(t, part)),
  );
  return names.size === 1 ? [...names][0]! : null;
}

/** `Vector2`, `Color`: has parts, and is copied when it is assigned. */
export function isCopied(t: TransformerDelegate, node: ts.Expression): boolean {
  const name = builtInOf(t, node);
  const parts = name ? t.ctx.registry?.getClass(name)?.properties : undefined;
  return !!parts && parts.length > 0;
}

export const isPackedArray = (name: string | null): boolean =>
  !!name && name.startsWith('Packed') && name.endsWith('Array');

/** `line.points`: a property of an engine class, whose getter may hand out a copy. */
export function isEngineProperty(
  t: TransformerDelegate,
  node: ts.Expression,
): node is ts.PropertyAccessExpression {
  if (!ts.isPropertyAccessExpression(node)) return false;
  const [d] = declarationsOf(t, node);
  return !!d && isEngine(t, d);
}

/** `s.length()`, `list.find(x)`: a method called on a value, and what it is called on. */
export interface MethodCall {
  call: ts.CallExpression;
  callee: ts.PropertyAccessExpression;
  /** As written, so with the type it is cast to. */
  owner: ts.Expression;
  /** The same without parentheses and casts. */
  base: ts.Expression;
  method: string;
  args: readonly ts.Expression[];
}

export function methodCall(node: ts.Node): MethodCall | null {
  if (!ts.isCallExpression(node)) return null;
  const callee = withoutOuterWrappers(node.expression);
  if (!ts.isPropertyAccessExpression(callee)) return null;
  return {
    call: node,
    callee,
    owner: callee.expression,
    base: withoutOuterWrappers(callee.expression),
    method: callee.name.text,
    args: node.arguments,
  };
}

export const isInlineFunction = (
  node: ts.Node,
): node is ts.ArrowFunction | ts.FunctionExpression =>
  ts.isArrowFunction(node) || ts.isFunctionExpression(node);

export const isFunctionValue = (
  t: TransformerDelegate,
  node: ts.Expression,
): boolean =>
  partsOf(typeOf(t, node)).some(
    (part) => ts.getCallSignatures(part).length > 0,
  );

/** The text of a literal, null for a value that is computed. */
export const literalText = (node: ts.Expression | undefined): string | null => {
  const inner = node && withoutOuterWrappers(node);
  return inner && ts.isStringLiteralLikeNode(inner) ? inner.text : null;
};

/** `-0.7` and `0.7`, null for a value that is computed. */
export function literalNumber(node: ts.Expression | undefined): number | null {
  const inner = node && withoutOuterWrappers(node);
  if (!inner) return null;
  if (ts.isNumericLiteral(inner)) return Number(inner.text);
  if (
    ts.isPrefixUnaryExpression(inner) &&
    inner.operator === ts.SyntaxKind.MinusToken
  ) {
    const value = literalNumber(inner.operand);
    return value === null ? null : -value;
  }
  return null;
}

/** Short enough for a message. */
export function sourceOf(node: ts.Node): string {
  const text = node.getText().replace(/\s+/g, ' ');
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}
