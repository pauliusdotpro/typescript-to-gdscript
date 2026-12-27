import * as ts from '../../typescript/index.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * True when `node` evaluates to nothing. GDScript refuses to take the
 * value of a call to a function that returns `void`, so `return` must
 * not be put in front of one.
 */
export function isVoidExpression(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  if (ts.isVoidExpression(node)) return true;
  const type = t.ctx.checker.getTypeAtLocation(node);
  // `a?.f()` of a function that returns nothing is `void | undefined`.
  return (type.isUnionType() ? type.getTypes() : [type]).some(
    (m) => !!(m.flags & ts.TypeFlags.Void),
  );
}
