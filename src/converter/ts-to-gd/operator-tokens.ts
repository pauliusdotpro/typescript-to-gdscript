import * as ts from '../../typescript/index.ts';
import { emitBitNotOperand } from './number-operators.ts';
import { atom, Prec, prefix, type GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitTest } from './truthiness.ts';

/** `=` and every compound assignment. */
/** `a = b`, `a ??= b`, `a ||= b` and `a &&= b`: `b` itself goes into `a`. */
export function storesRight(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.EqualsToken ||
    kind === ts.SyntaxKind.QuestionQuestionEqualsToken ||
    kind === ts.SyntaxKind.BarBarEqualsToken ||
    kind === ts.SyntaxKind.AmpersandAmpersandEqualsToken
  );
}

export function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return (
    kind >= ts.SyntaxKind.FirstAssignment &&
    kind <= ts.SyntaxKind.LastAssignment
  );
}

const COMPOUND = new Map<ts.SyntaxKind, ts.SyntaxKind>([
  [ts.SyntaxKind.PlusEqualsToken, ts.SyntaxKind.PlusToken],
  [ts.SyntaxKind.MinusEqualsToken, ts.SyntaxKind.MinusToken],
  [ts.SyntaxKind.AsteriskEqualsToken, ts.SyntaxKind.AsteriskToken],
  [ts.SyntaxKind.SlashEqualsToken, ts.SyntaxKind.SlashToken],
  [ts.SyntaxKind.PercentEqualsToken, ts.SyntaxKind.PercentToken],
  [
    ts.SyntaxKind.AsteriskAsteriskEqualsToken,
    ts.SyntaxKind.AsteriskAsteriskToken,
  ],
  [ts.SyntaxKind.AmpersandEqualsToken, ts.SyntaxKind.AmpersandToken],
  [ts.SyntaxKind.BarEqualsToken, ts.SyntaxKind.BarToken],
  [ts.SyntaxKind.CaretEqualsToken, ts.SyntaxKind.CaretToken],
  [
    ts.SyntaxKind.LessThanLessThanEqualsToken,
    ts.SyntaxKind.LessThanLessThanToken,
  ],
  [
    ts.SyntaxKind.GreaterThanGreaterThanEqualsToken,
    ts.SyntaxKind.GreaterThanGreaterThanToken,
  ],
]);

/** `+` for `+=`; null for `=` and for what GDScript has no operator for. */
export function operatorOfAssignment(
  kind: ts.SyntaxKind,
): ts.SyntaxKind | null {
  return COMPOUND.get(kind) ?? null;
}

/** The message for an operator {@link binaryOperator} has no answer for. */
export function unsupportedOperator(kind: ts.SyntaxKind): string {
  return `The \`${ts.tokenToString(kind)}\` operator has no GDScript equivalent`;
}

/**
 * The GDScript spelling of a TS binary operator, or null when GDScript has
 * none. `??`, `>>>`, the comma and their assignments have emitters of their own.
 */
export function binaryOperator(kind: ts.SyntaxKind): string | null {
  switch (kind) {
    case ts.SyntaxKind.PlusToken:
      return '+';
    case ts.SyntaxKind.MinusToken:
      return '-';
    case ts.SyntaxKind.AsteriskToken:
      return '*';
    case ts.SyntaxKind.SlashToken:
      return '/';
    case ts.SyntaxKind.PercentToken:
      return '%';
    case ts.SyntaxKind.AsteriskAsteriskToken:
      return '**';
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
      return '==';
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return '!=';
    case ts.SyntaxKind.EqualsEqualsToken:
      return '==';
    case ts.SyntaxKind.ExclamationEqualsToken:
      return '!=';
    case ts.SyntaxKind.LessThanToken:
      return '<';
    case ts.SyntaxKind.LessThanEqualsToken:
      return '<=';
    case ts.SyntaxKind.GreaterThanToken:
      return '>';
    case ts.SyntaxKind.GreaterThanEqualsToken:
      return '>=';
    case ts.SyntaxKind.AmpersandAmpersandToken:
      return 'and';
    case ts.SyntaxKind.BarBarToken:
      return 'or';
    case ts.SyntaxKind.EqualsToken:
      return '=';
    case ts.SyntaxKind.PlusEqualsToken:
      return '+=';
    case ts.SyntaxKind.MinusEqualsToken:
      return '-=';
    case ts.SyntaxKind.AsteriskEqualsToken:
      return '*=';
    case ts.SyntaxKind.SlashEqualsToken:
      return '/=';
    case ts.SyntaxKind.PercentEqualsToken:
      return '%=';
    case ts.SyntaxKind.AsteriskAsteriskEqualsToken:
      return '**=';
    case ts.SyntaxKind.AmpersandEqualsToken:
      return '&=';
    case ts.SyntaxKind.BarEqualsToken:
      return '|=';
    case ts.SyntaxKind.CaretEqualsToken:
      return '^=';
    case ts.SyntaxKind.LessThanLessThanEqualsToken:
      return '<<=';
    case ts.SyntaxKind.GreaterThanGreaterThanEqualsToken:
      return '>>=';
    case ts.SyntaxKind.AmpersandToken:
      return '&';
    case ts.SyntaxKind.BarToken:
      return '|';
    case ts.SyntaxKind.CaretToken:
      return '^';
    case ts.SyntaxKind.LessThanLessThanToken:
      return '<<';
    case ts.SyntaxKind.GreaterThanGreaterThanToken:
      return '>>';
    case ts.SyntaxKind.InKeyword:
      return 'in';
    case ts.SyntaxKind.InstanceOfKeyword:
      return 'is';
    default:
      return null;
  }
}

/** The GDScript spelling and level of the prefix operators. */
const PREFIX_OPERATORS = new Map<ts.PrefixUnaryOperator, [string, number]>([
  [ts.SyntaxKind.MinusToken, ['-', Prec.Sign]],
  [ts.SyntaxKind.PlusToken, ['+', Prec.Sign]],
  [ts.SyntaxKind.TildeToken, ['~', Prec.BitNot]],
]);

/**
 * A prefix operator and its operand. `++` / `--` never get here: they are
 * statements in GDScript (`assignment.ts`).
 */
export function emitPrefixUnary(
  t: TransformerDelegate,
  node: ts.PrefixUnaryExpression,
): GdExpr {
  if (node.operator === ts.SyntaxKind.ExclamationToken) {
    return emitTest(t, node.operand).no;
  }
  const [text, level] = PREFIX_OPERATORS.get(node.operator)!;
  const operand = emitBitNotOperand(t, node);
  // Godot reads a plus in front of one of these as part of the number, and
  // then fails to read the number: `+0x1f` is 0.
  if (text === '+' && /^0[xb]/i.test(operand.text)) {
    return prefix(level, text, atom(`(${operand.text})`));
  }
  return prefix(level, text, operand);
}

/** Parentheses, or a wrapper the emitter erases (`!`, `as`, `satisfies`, `<T>`). */
export function isOuterWrapper(node: ts.Node): node is ts.Expression & {
  expression: ts.Expression;
} {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertion(node)
  );
}

/**
 * An expression with the parentheses and erased wrappers around it taken
 * off — for a statement or a `for` incrementor, where they mean nothing
 * in GDScript, and around an assignment they are an error:
 * `(this.n++);` has to go out as `self.n += 1`, not `(self.n += 1)`.
 */
export function withoutOuterWrappers(expr: ts.Expression): ts.Expression {
  let inner = expr;
  while (isOuterWrapper(inner)) inner = inner.expression;
  return inner;
}
