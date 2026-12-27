/** Calculations that make a number of something else in JavaScript. */

import * as ts from '../../../typescript/index.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { partsOf, sourceOf, typeOf } from './values.ts';

const SIGNS: ReadonlyMap<ts.SyntaxKind, string> = new Map([
  [ts.SyntaxKind.PlusToken, '+'],
  [ts.SyntaxKind.MinusToken, '-'],
  [ts.SyntaxKind.TildeToken, '~'],
]);

/** `+text`: the one operator that TypeScript lets anything stand behind. */
export function checkSignOfText(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isPrefixUnaryExpression(node)) return;
  const sign = SIGNS.get(node.operator);
  if (!sign || ts.isNumericLiteral(node.operand)) return;
  const parts = partsOf(typeOf(t, node.operand));
  const isAll = (flags: ts.TypeFlags) =>
    parts.length > 0 && parts.every((part) => !!(part.flags & flags));
  const isText = isAll(ts.TypeFlags.StringLike);
  if (!isText && !isAll(ts.TypeFlags.BooleanLike)) return;
  const value = sourceOf(node.operand);
  const make = isText ? `float(${value})` : `int(${value})`;
  t.addDiagnostic(
    node,
    'error',
    `\`${sign}\` makes no number of a ${isText ? 'text' : 'boolean'} in Godot, ` +
      `and the function ends here. Write \`${sign === '+' ? '' : sign}${make}\`.`,
  );
}
