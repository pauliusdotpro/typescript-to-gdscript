import * as ts from '../../typescript/index.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * True when GDScript sees that a run of statements always returns. It follows
 * `if` / `else` and a `match` with a `_` branch, but not a loop that never ends
 * and not a `match` that has every value of an enum.
 */
function alwaysReturns(statements: readonly ts.Statement[]): boolean {
  return statements.some((s) => {
    if (ts.isReturnStatement(s)) return true;
    if (ts.isBlock(s)) return alwaysReturns(s.statements);
    if (ts.isIfStatement(s)) {
      return (
        !!s.elseStatement &&
        alwaysReturns([s.thenStatement]) &&
        alwaysReturns([s.elseStatement])
      );
    }
    if (!ts.isSwitchStatement(s)) return false;
    const { clauses } = s.caseBlock;
    return (
      clauses.some(ts.isDefaultClause) &&
      clauses.every(
        (c, i) =>
          (c.statements.length === 0 && i < clauses.length - 1) ||
          alwaysReturns(c.statements),
      )
    );
  });
}

/**
 * Close a function that declares what it returns. Where TypeScript knows that
 * the end is never reached and GDScript doesn't ("Not all code paths return a
 * value"), it takes one more `return`: of an element that isn't there, which
 * fits any type and stops the script should it run after all.
 */
export function emitFunctionEnd(
  t: TransformerDelegate,
  body: ts.Block,
  type: ts.Type | undefined,
  gdType: string | null,
): void {
  if (!type || !gdType || gdType === 'void') return;
  if (alwaysReturns(body.statements)) return;
  const pos = t.getLineAndCol(body.getLastToken() ?? body);
  const members = type.isUnionType() ? type.getTypes() : [type];
  // `T | undefined` may end without a `return`.
  const mayEnd = members.some((m) => !!(m.flags & ts.TypeFlags.Undefined));
  t.emitter.writeLine(
    mayEnd ? 'return null' : 'return [][0] # never reached',
    pos.line,
    pos.col,
  );
}

/** What a function is written to return. */
export function writtenReturn(
  t: TransformerDelegate,
  fn: ts.SignatureDeclaration,
): ts.Type | undefined {
  return fn.type && t.ctx.checker.getTypeFromTypeNode(fn.type);
}
