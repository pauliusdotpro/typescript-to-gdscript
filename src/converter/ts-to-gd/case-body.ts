/**
 * The body of a `case`, and how it ends.
 *
 * A `match` branch ends by itself and has no `break`. One that ends a case is
 * left out. One in the middle skips the rest, so the rest goes into the other
 * side of the `if` it stands in: `if (q) break; more();` becomes
 * `if not q: more()`.
 */

import * as ts from '../../typescript/index.ts';
import {
  emitCommentsBeforeElse,
  emitInnerComments,
  emitOpeningComments,
} from './inline-comments.ts';
import { emitHoistedBoxes } from './capture-boxes.ts';
import { append, capture } from './prelude.ts';
import { emitStatement, isSwitchBreak } from './statement-body.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitTest, type Test } from './truthiness.ts';

export const EARLY_BREAK_ERROR =
  'This `break` skips the rest of the case, and a GDScript `match` branch has ' +
  'nothing like it. Put the rest into an `else`, or move the case into a ' +
  'method and `return` from it.';

// ─── Where the end is reached ────────────────────────────────

/** How often the end of the statements is reached, over all paths. */
function endings(statements: readonly ts.Statement[]): number {
  let paths = 1;
  for (const s of statements) {
    paths *= endingsOf(s);
    if (paths === 0) return 0;
  }
  return paths;
}

function endingsOf(s: ts.Statement): number {
  if (ts.isBlock(s)) return endings(s.statements);
  if (ts.isIfStatement(s)) {
    if (!hasSwitchBreak(s)) return isEndReached([s]) ? 1 : 0;
    return (
      endingsOf(s.thenStatement) +
      (s.elseStatement ? endingsOf(s.elseStatement) : 1)
    );
  }
  return isEndReached([s]) ? 1 : 0;
}

/** False when nothing runs into what follows the statements. */
export function isEndReached(
  statements: readonly ts.Statement[],
  t?: TransformerDelegate,
): boolean {
  return statements.every((s) => {
    if (
      ts.isReturnStatement(s) ||
      ts.isThrowStatement(s) ||
      ts.isBreakStatement(s) ||
      ts.isContinueStatement(s)
    ) {
      return false;
    }
    if (ts.isBlock(s)) return isEndReached(s.statements, t);
    if (ts.isIfStatement(s)) {
      return (
        !s.elseStatement ||
        isEndReached([s.thenStatement], t) ||
        isEndReached([s.elseStatement], t)
      );
    }
    if (ts.isWhileStatement(s) || ts.isDoStatement(s)) {
      const isEndless = s.expression.kind === ts.SyntaxKind.TrueKeyword;
      return !isEndless || hasBreakTo(s, s.statement);
    }
    if (ts.isForStatement(s)) {
      return !!s.condition || hasBreakTo(s, s.statement);
    }
    if (ts.isSwitchStatement(s)) return isSwitchLeft(s, t);
    if (ts.isExpressionStatement(s) && t) {
      const type = t.ctx.checker.getTypeAtLocation(s.expression);
      return !(type.flags & ts.TypeFlags.Never);
    }
    return true;
  });
}

function isSwitchLeft(
  node: ts.SwitchStatement,
  t: TransformerDelegate | undefined,
): boolean {
  const { clauses } = node.caseBlock;
  const last = clauses.at(-1);
  if (!last || hasBreakTo(node, node.caseBlock)) return true;
  if (isEndReached(last.statements, t)) return true;
  if (clauses.some(ts.isDefaultClause) || !t) return false;
  // Without a `default` the end is reached unless every value has its case.
  const type = t.ctx.checker.getTypeAtLocation(node.expression);
  const values = type.isUnionType() ? type.getTypes().length : 1;
  return values > clauses.length;
}

/** A `break` in `body` that leaves `target`. */
function hasBreakTo(target: ts.Node, body: ts.Node): boolean {
  const visit = (n: ts.Node): boolean => {
    if (ts.isFunctionLike(n) || ts.isClassLikeDeclaration(n)) return false;
    if (ts.isBreakStatement(n)) return !n.label;
    if (n !== body && ts.isIterationStatement(n, false)) return false;
    if (ts.isSwitchStatement(n) && n !== target) return false;
    return !!n.forEachChild(visit);
  };
  return visit(body);
}

function hasSwitchBreak(node: ts.Node): boolean {
  if (isSwitchBreak(node)) return true;
  if (
    ts.isIterationStatement(node, false) ||
    ts.isSwitchStatement(node) ||
    ts.isFunctionLike(node) ||
    ts.isClassLikeDeclaration(node)
  ) {
    return false;
  }
  return !!node.forEachChild(hasSwitchBreak);
}

// ─── Output ──────────────────────────────────────────────────

/** Statements of a case, with what follows them in the case. */
export function emitCaseStatements(
  t: TransformerDelegate,
  statements: readonly ts.Statement[],
  rest: readonly ts.Statement[] = [],
): void {
  for (const [i, s] of statements.entries()) {
    const after = [...statements.slice(i + 1), ...rest];
    if (isSwitchBreak(s)) {
      // Only its comments are left. Nothing behind it runs.
      emitStatement(t, s);
      return;
    }
    if (hasSwitchBreak(s)) {
      if (ts.isBlock(s)) {
        emitBlock(t, s, after);
        return;
      }
      if (ts.isIfStatement(s)) {
        if (after.length > 0 && endingsOf(s) > 1) {
          t.addDiagnostic(s, 'error', EARLY_BREAK_ERROR);
          return;
        }
        emitStatement(t, s, () => emitIf(t, s, after));
        return;
      }
    }
    emitStatement(t, s);
  }
  if (rest.length > 0) emitCaseStatements(t, rest);
}

function emitBlock(
  t: TransformerDelegate,
  block: ts.Block,
  after: readonly ts.Statement[],
): void {
  emitOpeningComments(t, block.statements.pos, block, false);
  emitHoistedBoxes(t, block.statements);
  emitCaseStatements(t, block.statements, after);
}

function emitIf(
  t: TransformerDelegate,
  node: ts.IfStatement,
  after: readonly ts.Statement[],
  keyword: 'if' | 'elif' = 'if',
): void {
  const pos = t.getLineAndCol(node);
  const [test, first] = capture(t, () => emitTest(t, node.expression));
  if (first.length > 0 && keyword === 'elif') {
    // Nothing can stand between a branch and its `elif`.
    t.emitter.writeLine('else:', pos.line, pos.col);
    t.emitter.indent();
    append(t, first);
    emitIfTested(t, node, after, 'if', test);
    t.emitter.dedent();
    return;
  }
  append(t, first);
  emitIfTested(t, node, after, keyword, test);
}

function emitIfTested(
  t: TransformerDelegate,
  node: ts.IfStatement,
  after: readonly ts.Statement[],
  keyword: 'if' | 'elif',
  { yes, no }: Test,
): void {
  const pos = t.getLineAndCol(node);
  const other = node.elseStatement;
  const isPlainBreak =
    isSwitchBreak(withoutBlock(node.thenStatement)) &&
    !/\/[/*]/.test(node.thenStatement.getFullText());
  if (isPlainBreak && !other && after.length > 0) {
    t.emitter.writeLine(`${keyword} ${no.text}:`, pos.line, pos.col);
    emitBranch(t, [], after, pos);
    return;
  }
  t.emitter.writeLine(`${keyword} ${yes.text}:`, pos.line, pos.col);
  emitBranch(t, [node.thenStatement], after, pos);
  if (other) {
    emitCommentsBeforeElse(t, node);
    if (ts.isIfStatement(other)) {
      emitInnerComments(t, other);
      emitIf(t, other, after, 'elif');
      return;
    }
    const elsePos = t.getLineAndCol(other);
    t.emitter.writeLine('else:', elsePos.line, elsePos.col);
    emitBranch(t, [other], after, elsePos);
  } else if (after.length > 0) {
    t.emitter.writeLine('else:', pos.line, pos.col);
    emitBranch(t, [], after, pos);
  }
}

function withoutBlock(s: ts.Statement): ts.Statement {
  return ts.isBlock(s) && s.statements.length === 1 ? s.statements[0]! : s;
}

function emitBranch(
  t: TransformerDelegate,
  own: readonly ts.Statement[],
  after: readonly ts.Statement[],
  pos: { line: number; col: number },
): void {
  t.emitter.indent();
  const mark = t.emitter.mark();
  emitCaseStatements(t, own, endings(own) > 0 ? after : []);
  if (!t.emitter.hasCodeSince(mark)) {
    t.emitter.writeLine('pass', pos.line, pos.col);
  }
  t.emitter.dedent();
}
