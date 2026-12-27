/** A comparison that never comes out as the author expects. */

import * as ts from '../../../typescript/index.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { builtInOf, isCopied, literalNumber, sourceOf } from './values.ts';

const EQUALS = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
]);
const DIFFERS = new Set([
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

/** `v.x === 0.7`: the parts of a vector have 32 bits, and `0.7` has 64. */
export function checkSinglePrecision(
  t: TransformerDelegate,
  node: ts.Node,
): void {
  if (!ts.isBinaryExpression(node)) return;
  const { kind } = node.operatorToken;
  if (!EQUALS.has(kind) && !DIFFERS.has(kind)) return;
  const { left, right } = node;
  for (const [value, literal] of [
    [left, right],
    [right, left],
  ] as const) {
    const number = literalNumber(literal);
    if (number === null || Math.fround(number) === number) continue;
    const part = withoutOuterWrappers(value);
    if (!isSinglePart(t, part)) continue;
    t.addDiagnostic(
      node,
      'warning',
      `\`${sourceOf(part)}\` has 32 bits, too few for ${number}, so this is ` +
        `always ${EQUALS.has(kind) ? 'false' : 'true'}. Write ` +
        `\`is_equal_approx(${sourceOf(part)}, ${number})\`.`,
    );
    return;
  }
}

function isSinglePart(t: TransformerDelegate, node: ts.Expression): boolean {
  if (ts.isPropertyAccessExpression(node)) return isCopied(t, node.expression);
  return (
    ts.isElementAccessExpression(node) &&
    builtInOf(t, node.expression) === 'PackedFloat32Array'
  );
}
