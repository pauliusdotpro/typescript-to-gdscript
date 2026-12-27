/**
 * GDScript's operator precedence, and the one place that decides where an
 * emitted expression needs parentheses.
 *
 * The TypeScript tree says how an expression groups; the text has to say it
 * again in GDScript's own precedence, which is a different one: `not` binds
 * looser than `==`, `is` tighter than every arithmetic operator, `**` groups
 * to the left, `==` and `<` share a level. So an emitted expression carries
 * how loosely it binds, and whoever builds an operator around it groups it by
 * that. Parentheses appear only where GDScript would group differently; the
 * ones in the source are written back out on their own.
 */

/**
 * GDScript's levels, loosest first, checked against Godot 4.8 by running each
 * pair of operators both ways (`tests/converter/precedence.test.ts`).
 */
export const Prec = {
  /** Its body runs to the end of the expression. */
  Lambda: 0,
  /** A statement in GDScript, never an operand. */
  Assignment: 1,
  Cast: 2,
  Ternary: 3,
  Or: 4,
  And: 5,
  Not: 6,
  In: 7,
  Comparison: 8,
  BitOr: 9,
  BitXor: 10,
  BitAnd: 11,
  Shift: 12,
  Additive: 13,
  Multiplicative: 14,
  Sign: 15,
  BitNot: 16,
  Power: 17,
  TypeTest: 18,
  Await: 19,
  /** `.`, `[]`, `()`, and everything that is one token or bracketed. */
  Postfix: 20,
} as const;

/** The level of each infix operator; `is` and `as` take a type instead. */
export const INFIX_LEVEL: Readonly<Record<string, number>> = {
  or: Prec.Or,
  and: Prec.And,
  in: Prec.In,
  '==': Prec.Comparison,
  '!=': Prec.Comparison,
  '<': Prec.Comparison,
  '<=': Prec.Comparison,
  '>': Prec.Comparison,
  '>=': Prec.Comparison,
  '|': Prec.BitOr,
  '^': Prec.BitXor,
  '&': Prec.BitAnd,
  '<<': Prec.Shift,
  '>>': Prec.Shift,
  '+': Prec.Additive,
  '-': Prec.Additive,
  '*': Prec.Multiplicative,
  '/': Prec.Multiplicative,
  '%': Prec.Multiplicative,
  '**': Prec.Power,
  is: Prec.TypeTest,
};

/** GDScript text with what it takes to put an operator next to it. */
export interface GdExpr {
  readonly text: string;
  /** The loosest operator exposed in `text`. */
  readonly prec: number;
  /**
   * The loosest PREFIX operator (or ternary) whose operand is the end of
   * `text`. It goes on taking what follows, however tight the operator in
   * front of it is: in `a == not b == c` the `not` takes `b == c`.
   */
  readonly trail: number;
  /** Starts with its operator, so nothing on its left can take part of it. */
  readonly prefix: boolean;
  /** A variable made for this one value (`prelude.ts`): nothing changes it. */
  readonly isKept?: boolean;
}

/** One token, a bracketed expression, or a chain of `.` / `[]` / `()`. */
export function atom(text: string): GdExpr {
  return { text, prec: Prec.Postfix, trail: Prec.Postfix, prefix: false };
}

/** Text whose own operators are unknown (`gd.eval`) or run on (a lambda). */
export function opaque(text: string): GdExpr {
  return { text, prec: Prec.Lambda, trail: Prec.Lambda, prefix: false };
}

/** The text to the left of an operator of level `prec`. */
function leftOf(prec: number, e: GdExpr): GdExpr {
  return e.prec < prec || e.trail <= prec ? atom(`(${e.text})`) : e;
}

/** The text to its right. Every GDScript operator groups to the left. */
function rightOf(prec: number, e: GdExpr): GdExpr {
  return !e.prefix && e.prec <= prec ? atom(`(${e.text})`) : e;
}

/** `left op right`. */
export function infix(op: string, left: GdExpr, right: GdExpr): GdExpr {
  const prec = INFIX_LEVEL[op]!;
  const l = leftOf(prec, left);
  const r = rightOf(prec, right);
  return {
    text: `${l.text} ${op} ${r.text}`,
    prec,
    trail: r.trail,
    prefix: false,
  };
}

/** `op operand`; `op` brings its own space. */
export function prefix(prec: number, op: string, operand: GdExpr): GdExpr {
  const e =
    !operand.prefix && operand.prec < prec
      ? atom(`(${operand.text})`)
      : operand;
  return {
    text: `${op}${e.text}`,
    prec,
    trail: Math.min(prec, e.trail),
    prefix: true,
  };
}

/** `whenTrue if condition else whenFalse`. Only `else` chains bare. */
export function ternary(
  condition: GdExpr,
  whenTrue: GdExpr,
  whenFalse: GdExpr,
): GdExpr {
  const value =
    whenTrue.prec <= Prec.Ternary
      ? atom(`(${whenTrue.text})`)
      : leftOf(Prec.Ternary, whenTrue);
  const cond = rightOf(Prec.Ternary, condition);
  const other = rightOf(Prec.Ternary - 1, whenFalse);
  return {
    text: `${value.text} if ${cond.text} else ${other.text}`,
    prec: Prec.Ternary,
    trail: Math.min(Prec.Ternary, other.trail),
    prefix: false,
  };
}

/**
 * `value is T` / `value as T`. The value is grouped unless it is a plain
 * chain, `gd.is` and `gd.as` being calls that show no precedence in the
 * source. The type on the right takes no operator from outside.
 */
export function typeOperator(
  prec: typeof Prec.TypeTest | typeof Prec.Cast,
  op: 'is' | 'as',
  value: GdExpr,
  type: string,
): GdExpr {
  return {
    text: `${receiver(value)} ${op} ${type}`,
    prec,
    trail: Prec.Postfix,
    prefix: false,
  };
}

/** The text of an expression that `.`, `[]`, `()` or a helper goes on. */
export function receiver(e: GdExpr): string {
  return e.prec < Prec.Postfix ? `(${e.text})` : e.text;
}
