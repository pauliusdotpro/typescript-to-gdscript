/** `??`, and `||` / `&&`, which hand out an operand in TypeScript. */
import * as ts from '../../typescript/index.ts';
import { isNumberType } from '../common/number-type.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { emitOptionalChain, openLink } from './optional-chain.ts';
import { isRepeatable } from './places.ts';
import { infix, ternary, type GdExpr } from './precedence.ts';
import { append, capture, keep, precede, precedeBlock } from './prelude.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { keptCollection } from './typed-collection.ts';
import { emitCondition, isNotNull, testOf, type Test } from './truthiness.ts';

/** A value that is written twice: once to look at it, once to use it. */
export function emitTwice(t: TransformerDelegate, node: ts.Expression): GdExpr {
  const value = t.emitGdExpr(node);
  return isRepeatable(t, node) || value.isKept
    ? value
    : keep(t, node, value.text);
}

/**
 * The left operand when its test says so, else the right one, which runs only
 * then: a ternary, or an `if` when it needs statements.
 */
function emitEither(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
  testOfLeft: (value: GdExpr) => Test,
  isLeftWhen: 'yes' | 'no' = 'yes',
): GdExpr {
  const value = emitTwice(t, node.left);
  const [other, first] = capture(t, () => t.emitGdExpr(node.right));
  if (first.length === 0) {
    const { yes } = testOfLeft(value);
    return isLeftWhen === 'yes'
      ? ternary(yes, value, other)
      : ternary(yes, other, value);
  }
  const result = value.isKept ? value : keep(t, node, value.text);
  precedeBlock(
    t,
    node,
    `if ${testOfLeft(result)[isLeftWhen === 'yes' ? 'no' : 'yes'].text}:`,
    capture(t, () => {
      append(t, first);
      const text = keptCollection(t, node.right, other.text);
      precede(t, node, `${result.text} = ${text}`);
    })[1],
  );
  return result;
}

export function emitNullish(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): GdExpr {
  const { left, right } = node;
  // There is one `null` in GDScript, for `undefined` as well.
  if (withoutOuterWrappers(right).kind === ts.SyntaxKind.NullKeyword) {
    return t.emitGdExpr(left);
  }
  const chain = withoutOuterWrappers(left);
  const link = openLink(t, chain);
  if (link && isNeverNull(t, chain)) {
    return emitOptionalChain(t, chain, link, () => t.emitGdExpr(right));
  }
  return emitEither(t, node, isNotNull);
}

/** A field of a class with a value type can't hold null in GDScript. */
function isNeverNull(t: TransformerDelegate, node: ts.Expression): boolean {
  if (!ts.isPropertyAccessExpression(node)) return false;
  const symbol = t.ctx.checker.getSymbolAtLocation(node.name);
  const [d] = ts.getDeclarations(symbol);
  if (
    !d ||
    !ts.isPropertyDeclaration(d) ||
    !d.type ||
    ts.isOptionalProperty(d)
  ) {
    return false;
  }
  const type = t.ctx.checker.getTypeFromTypeNode(d.type);
  return (
    !!(type.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.BooleanLike)) ||
    (isNumberType(type) && !type.isUnionType()) ||
    !!t.ctx.registry?.isConstructor(type.getSymbol()?.name ?? '')
  );
}

const isOr = (node: ts.BinaryExpression) =>
  node.operatorToken.kind === ts.SyntaxKind.BarBarToken;

export function emitLogicalValue(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): GdExpr {
  return emitEither(
    t,
    node,
    (value) => testOf(t, node.left, value),
    isOr(node) ? 'yes' : 'no',
  );
}

/** `and` / `or`, where only counts whether the whole is true. */
export function emitLogicalTest(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): GdExpr {
  const left = emitCondition(t, node.left);
  const [right, first] = capture(t, () => emitCondition(t, node.right));
  if (first.length === 0) return infix(isOr(node) ? 'or' : 'and', left, right);
  const result = keep(t, node, left.text);
  precedeBlock(
    t,
    node,
    `if ${isOr(node) ? 'not ' : ''}${result.text}:`,
    capture(t, () => {
      append(t, first);
      precede(t, node, `${result.text} = ${right.text}`);
    })[1],
  );
  return result;
}
