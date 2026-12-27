import * as ts from '../../typescript/index.ts';
import { atom, infix, opaque, type GdExpr } from './precedence.ts';
import { emitText } from './text.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Template literal -> string concatenation. One token becomes a `+` chain, so
 * it is grouped next to any operator, needed or not, to stay visible as one.
 */
export function emitTemplateExpression(
  t: TransformerDelegate,
  node: ts.TemplateExpression,
): GdExpr {
  let result = atom(t.emitStringLiteral(node.head));
  for (const span of node.templateSpans) {
    const value = atom(emitText(t, span.expression));
    result = infix('+', result, value);
    if (span.literal.text) {
      result = infix('+', result, atom(t.emitStringLiteral(span.literal)));
    }
  }
  return opaque(result.text);
}
