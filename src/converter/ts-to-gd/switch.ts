/**
 * `switch` -> `match`.
 *
 * A `match` pattern compares the type first, so `1` misses a `1.0`, and it
 * compares arrays and dictionaries by content. It also takes only constants
 * and names. A case that would answer differently, or not at all, becomes a
 * guard: `var _value when is_same(_value, k):`.
 */

import * as ts from '../../typescript/index.ts';
import { boxedLocal } from './captures.ts';
import { emitHoistedBoxes } from './capture-boxes.ts';
import { emitCaseStatements, isEndReached } from './case-body.ts';
import { isConstantDeclaration } from './constants.ts';
import { isDictionaryType } from './dictionary-keys.ts';
import { emitEquality } from './equality.ts';
import { emitMatchPatternExpr, isShadowedField } from './gd-match.ts';
import { emitInnerComments, emitOpeningComments } from './inline-comments.ts';
import { isIntLiteral } from './literals.ts';
import { provenKind, type NumberKind } from './proven-kind.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { atom, infix, type GdExpr } from './precedence.ts';
import {
  append,
  capture,
  emitClosed,
  keep,
  precede,
  precedeBlock,
} from './prelude.ts';
import { isConstantName } from './runtime-type.ts';
import { convertsToText } from './text.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { isCollection, valueKinds } from './value-kind.ts';
import { declarationsOf } from './value-type.ts';

const FALLTHROUGH_WARNING =
  'This case runs into the next one in TypeScript, and ends here in Godot. ' +
  'End it with `break` or `return`, or repeat the code of the next case.';

const LITERAL_CASE_ERROR =
  'A new array or object is never equal to anything, so this case never ' +
  'matches in TypeScript, while Godot would compare the content. Use ' +
  '`gd.match` for that.';

/** What the cases are compared with. */
export interface Subject {
  node: ts.Expression;
  mayBeNumber: boolean;
  /** The only kind of number it can be, null for either. */
  kind: NumberKind | null;
  /** `switch (true)`: the first case that holds. */
  isTrue: boolean;
  /** What a guard calls the value. */
  name: string;
}

export function subjectOf(
  t: TransformerDelegate,
  node: ts.Expression,
): Subject {
  // A `switch` in a `switch` can't use the same name.
  let depth = 0;
  for (let n: ts.Node = node.parent; n.parent; n = n.parent) {
    if (ts.isSwitchStatement(n.parent)) depth++;
  }
  const kinds = valueKinds(t, t.ctx.checker.getTypeAtLocation(node));
  return {
    node,
    mayBeNumber: kinds.has('number') || kinds.has('unknown'),
    kind: provenKind(t, node),
    isTrue: withoutOuterWrappers(node).kind === ts.SyntaxKind.TrueKeyword,
    name: t.generated.freeName(t, node, '_value', depth),
  };
}

// ─── Patterns ────────────────────────────────────────────────

/** `null` for a case that needs a guard. */
function patternsOf(
  t: TransformerDelegate,
  subject: Subject,
  expr: ts.Expression,
): string[] | null {
  const node = withoutOuterWrappers(expr);
  if (ts.isArrayLiteralExpression(node) || ts.isObjectLiteralExpression(node)) {
    t.addDiagnostic(expr, 'error', LITERAL_CASE_ERROR);
    return ['null'];
  }
  const kinds = valueKinds(t, t.ctx.checker.getTypeAtLocation(expr));
  if ([...kinds].some(isCollection)) return null;
  if (!isPattern(t, node) || isShadowedField(t, node)) return null;
  return mayMeetNumber(t, subject, expr)
    ? numberPatterns(t, subject, expr)
    : [emitMatchPatternExpr(t, expr, undefined, false)];
}

/** True for a number that is compared with what may be one, too. */
export function mayMeetNumber(
  t: TransformerDelegate,
  subject: Subject,
  expr: ts.Expression,
): boolean {
  const kinds = valueKinds(t, t.ctx.checker.getTypeAtLocation(expr));
  return subject.mayBeNumber && kinds.has('number');
}

/** The patterns that find a number of either kind, `null` when only a guard does. */
export function numberPatterns(
  t: TransformerDelegate,
  subject: Subject,
  expr: ts.Expression,
): string[] | null {
  const node = withoutOuterWrappers(expr);
  const emit = () => emitMatchPatternExpr(t, expr, undefined, false);
  const literal = numberLiteral(t, node);
  if (literal) {
    const { int, float } = literal;
    if (int === null) return [float];
    if (subject.kind) return [subject.kind === 'int' ? int : float];
    return [int, float];
  }
  const kind = provenKind(t, node);
  if (kind && kind === subject.kind) return [emit()];
  // Godot takes a call in a pattern when it can compute it while parsing.
  if (kind !== 'int' || !isConstant(t, node)) return null;
  const pattern = emit();
  return subject.kind === 'float'
    ? [`float(${pattern})`]
    : [pattern, `float(${pattern})`];
}

/** `1` and `1.0` for either of them, only a float for a fraction. */
function numberLiteral(
  t: TransformerDelegate,
  node: ts.Expression,
): { int: string | null; float: string } | null {
  const digits = ts.isPrefixUnaryExpression(node) ? node.operand : node;
  if (!ts.isNumericLiteral(digits)) return null;
  const text = t.emitExpression(node);
  const sign = /^[-+]/.exec(text)?.[0] ?? '';
  const value = text.slice(sign.length).replaceAll('_', '');
  if (isIntLiteral(value)) {
    const isDecimal = /^\d+$/.test(value);
    return { int: text, float: isDecimal ? `${text}.0` : `float(${text})` };
  }
  const number = Number(digits.text);
  return {
    int: Number.isSafeInteger(number) ? `${sign}${number}` : null,
    float: text,
  };
}

/** Whether Godot takes it as a pattern: a literal, a name, or one behind dots. */
function isPattern(t: TransformerDelegate, expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  // `-x` of a variable is no pattern, only `x`.
  if (ts.isPrefixUnaryExpression(node) || ts.isBinaryExpression(node)) {
    return isConstant(t, node);
  }
  if (ts.isPropertyAccessExpression(node)) {
    const owner = t.ctx.checker.getTypeAtLocation(node.expression);
    return (
      !isDictionaryType(t, owner) &&
      (node.expression.kind === ts.SyntaxKind.ThisKeyword ||
        isPattern(t, node.expression))
    );
  }
  // One shared with a lambda goes out as `n[0]`.
  if (ts.isIdentifier(node)) return !boxedLocal(t, node);
  return (
    ts.isNumericLiteral(node) ||
    ts.isStringLiteralLikeNode(node) ||
    node.kind === ts.SyntaxKind.NullKeyword ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword
  );
}

/** Known to Godot while it reads the script. */
function isConstant(t: TransformerDelegate, expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  if (ts.isNumericLiteral(node) || ts.isStringLiteralLikeNode(node)) {
    return true;
  }
  if (ts.isPrefixUnaryExpression(node)) return isConstant(t, node.operand);
  if (ts.isBinaryExpression(node)) {
    return (
      isConstant(t, node.left) &&
      isConstant(t, node.right) &&
      !convertsToText(t, node)
    );
  }
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return false;
  }
  return (
    isConstantName(t, node) ||
    declarationsOf(t, node).some(
      (d) =>
        ts.isEnumMember(d) ||
        (ts.isVariableDeclaration(d) && isConstantDeclaration(t, d)),
    )
  );
}

/** The patterns of a branch, or a guard that does the comparison itself. */
function headOf(
  t: TransformerDelegate,
  subject: Subject,
  cases: readonly ts.Expression[],
): string {
  if (!subject.isTrue) {
    const patterns = cases.map((c) => patternsOf(t, subject, c));
    if (patterns.every((p) => p !== null)) {
      return [...new Set(patterns.flat())].join(', ');
    }
  }
  const guard = emitClosed(
    t,
    cases[0]!,
    () => guardOf(t, subject, cases),
    cases,
  );
  return subject.isTrue
    ? `_ when ${guard}`
    : `var ${subject.name} when ${guard}`;
}

/** The test of a guard: whether the value is one of these. */
export function guardOf(
  t: TransformerDelegate,
  subject: Subject,
  cases: readonly ts.Expression[],
): GdExpr {
  const testOf = (c: ts.Expression): GdExpr =>
    subject.isTrue
      ? t.emitGdExpr(c)
      : emitEquality(
          t,
          { node: subject.node, gd: atom(subject.name) },
          { node: c, gd: t.emitGdExpr(c) },
          { isGuarded: true },
        );
  const [first, ...rest] = cases;
  return rest.reduce((found, c) => {
    const [test, prelude] = capture(t, () => testOf(c));
    if (prelude.length === 0) return infix('or', found, test);
    // Only looked at when none before it is the value.
    const result = keep(t, c, found.text);
    const body = capture(t, () => {
      append(t, prelude);
      precede(t, c, `${result.text} = ${test.text}`);
    })[1];
    precedeBlock(t, c, `if not ${result.text}:`, body);
    return result;
  }, testOf(first!));
}

// ─── Branches ────────────────────────────────────────────────

/**
 * Emit one `match` branch for a run of clauses. Only the last clause of
 * the run carries a body — the ones before it were empty and stack onto
 * it as extra patterns.
 */
function emitMatchBranch(
  t: TransformerDelegate,
  subject: Subject,
  clauses: ts.CaseOrDefaultClause[],
  trailing?: ts.Node,
): void {
  const pos = t.getLineAndCol(clauses[0]!);
  // A comment between two branches is leading trivia of the `case`
  // below it, not of any statement — so nothing a branch body visits
  // ever reaches it. Emitting it here is what keeps it in the output.
  for (const clause of clauses) {
    t.emitLeadingComments(clause);
    emitInnerComments(t, clause);
  }
  // `_` already matches everything, so a run containing `default` needs
  // no other pattern next to it.
  const head = clauses.some(ts.isDefaultClause)
    ? '_'
    : headOf(
        t,
        subject,
        clauses.filter(ts.isCaseClause).map((c) => c.expression),
      );
  t.emitter.writeLine(`${head}:`, pos.line, pos.col);

  t.emitter.indent();
  for (const clause of clauses) {
    emitOpeningComments(t, clause.statements.pos, clause);
  }
  const mark = t.emitter.mark();
  emitHoistedBoxes(t, clauses.at(-1)!.statements);
  emitCaseStatements(t, clauses.at(-1)!.statements);
  if (trailing) t.emitLeadingComments(trailing);
  if (!t.emitter.hasCodeSince(mark)) {
    t.emitter.writeLine('pass', pos.line, pos.col);
  }
  t.emitter.dedent();
}

// ---- Switch -> Match ----

export function visitSwitchStatement(
  t: TransformerDelegate,
  node: ts.SwitchStatement,
): void {
  const { clauses } = node.caseBlock;
  // A `match` with no branch below it does not parse. The value may
  // still be computed for what that does.
  if (clauses.length === 0) {
    if (doesSomething(node.expression)) {
      t.emitExpressionAsStatement(node.expression);
    }
    return;
  }

  const pos = t.getLineAndCol(node);
  t.emitter.writeLine(
    `match ${t.emitExpression(node.expression)}:`,
    pos.line,
    pos.col,
  );
  t.emitter.indent();
  emitOpeningComments(t, clauses.pos, node);

  // A `case` with no body falls through in TS; GDScript has no
  // fall-through but takes several patterns per branch, so a run of
  // empty clauses stacks onto the body that follows it.
  const runs: ts.CaseOrDefaultClause[][] = [];
  let stacked: ts.CaseOrDefaultClause[] = [];
  const lastBody = clauses.reduce(
    (last, c, i) => (c.statements.length > 0 ? i : last),
    -1,
  );
  for (const [i, clause] of clauses.entries()) {
    stacked.push(clause);
    if (clause.statements.length === 0) continue;
    if (i < lastBody && isEndReached(clause.statements, t)) {
      t.addDiagnostic(clause, 'warning', FALLTHROUGH_WARNING);
    }
    runs.push(stacked);
    stacked = [];
  }
  // Trailing empty clauses have nothing to stack onto — they do nothing.
  if (stacked.length > 0) runs.push(stacked);

  // `default` becomes `_`, which matches everything, so GDScript only
  // reaches a branch written below it if there is none — it has to go
  // last. Moving it is what PRESERVES the meaning rather than changing
  // it: TypeScript tests every `case` label before falling back to
  // `default`, wherever `default` sits, so the branch order carries no
  // information to lose. The rest keep their order, and a run's
  // comments travel with it.
  const isFallback = (run: ts.CaseOrDefaultClause[]) =>
    run.some(ts.isDefaultClause);
  const ordered = [
    ...runs.filter((r) => !isFallback(r)),
    ...runs.filter(isFallback),
  ];
  // A comment after the last clause's statements is leading trivia of
  // the case block's `}` — no clause below it to carry it — so the run
  // that ENDED the source closes it out, wherever the reordering put
  // that run.
  const lastClause = clauses.at(-1);
  const closeBrace = node.caseBlock.getLastToken();
  const subject = subjectOf(t, node.expression);
  for (const run of ordered) {
    emitMatchBranch(
      t,
      subject,
      run,
      run.at(-1) === lastClause ? closeBrace : undefined,
    );
  }

  t.emitter.dedent();
}

/** Anything but reading a value. */
function doesSomething(node: ts.Node): boolean {
  if (ts.isFunctionLike(node)) return false;
  return (
    ts.isCallExpression(node) ||
    ts.isNewExpression(node) ||
    ts.isAwaitExpression(node) ||
    ts.isDeleteExpression(node) ||
    (ts.isBinaryExpression(node) &&
      isAssignmentOperator(node.operatorToken.kind)) ||
    ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken)) ||
    !!node.forEachChild(doesSomething)
  );
}
