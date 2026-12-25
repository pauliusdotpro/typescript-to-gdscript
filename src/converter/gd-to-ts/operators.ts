/**
 * Operators for GD→TS, read as Godot parses them (`precedence.ts`) and
 * grouped as TypeScript needs them. Split out of `expressions.ts` for the
 * 500-line cap; `emitExpr` dispatches here.
 */
import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import { GD_OPS_BY_OPERATOR } from '../common/gd-ops.ts';
import type { GdToTsContext } from './context.ts';
import {
  baseTypeName,
  contentTestMethodFor,
  inferExprType,
  GD_IS_PRIMITIVE_TYPES,
} from './type-inference.ts';
import { firstSyntaxChild, typeSourceText } from './syntax-children.ts';
import { emitExpr } from './expressions.ts';
import { operatorText, reassociate } from './precedence.ts';
import { reportUnconvertible } from './report.ts';
import { isEnumTypeName, resolveTypeName } from './type-names.ts';

// ─── TypeScript precedence ────────────────────────────────────

/**
 * How tightly emitted TypeScript text binds. GDScript's order differs
 * (`a & b == c` is `(a & b) == c` there, `a & (b === c)` here), so every
 * operand is parenthesised by what TypeScript would make of it.
 */
export const TS_PREC = {
  conditional: 3,
  or: 4,
  and: 5,
  bitOr: 6,
  bitXor: 7,
  bitAnd: 8,
  equality: 9,
  relational: 10,
  shift: 11,
  additive: 12,
  multiplicative: 13,
  power: 14,
  unary: 15,
  primary: 20,
} as const;

/** GDScript binary operators that stay operators in TypeScript. */
const TS_BINARY: Readonly<Record<string, { op: string; prec: number }>> = {
  or: { op: '||', prec: TS_PREC.or },
  '||': { op: '||', prec: TS_PREC.or },
  and: { op: '&&', prec: TS_PREC.and },
  '&&': { op: '&&', prec: TS_PREC.and },
  '|': { op: '|', prec: TS_PREC.bitOr },
  '^': { op: '^', prec: TS_PREC.bitXor },
  '&': { op: '&', prec: TS_PREC.bitAnd },
  '==': { op: '===', prec: TS_PREC.equality },
  '!=': { op: '!==', prec: TS_PREC.equality },
  '<': { op: '<', prec: TS_PREC.relational },
  '>': { op: '>', prec: TS_PREC.relational },
  '<=': { op: '<=', prec: TS_PREC.relational },
  '>=': { op: '>=', prec: TS_PREC.relational },
  in: { op: 'in', prec: TS_PREC.relational },
  '<<': { op: '<<', prec: TS_PREC.shift },
  '>>': { op: '>>', prec: TS_PREC.shift },
  '+': { op: '+', prec: TS_PREC.additive },
  '-': { op: '-', prec: TS_PREC.additive },
  '*': { op: '*', prec: TS_PREC.multiplicative },
  '/': { op: '/', prec: TS_PREC.multiplicative },
  '%': { op: '%', prec: TS_PREC.multiplicative },
  '**': { op: '**', prec: TS_PREC.power },
};

export interface TsExpr {
  text: string;
  prec: number;
}

const primary = (text: string): TsExpr => ({ text, prec: TS_PREC.primary });

/** An expression's text with how tightly it binds in TypeScript. */
export function emitWithPrec(raw: SyntaxNode, ctx: GdToTsContext): TsExpr {
  const node = reassociate(raw);
  switch (node.type) {
    case SyntaxType.BinaryOperator:
      return emitBinaryOp(node, ctx);
    case SyntaxType.UnaryOperator:
      return emitUnaryOp(node, ctx);
    case SyntaxType.ConditionalExpression:
      return emitConditional(node, ctx);
    case SyntaxType.AwaitExpression: {
      const operand = firstSyntaxChild(node);
      const text = operand ? emitOperand(operand, ctx, TS_PREC.unary) : '';
      return { text: `await ${text}`, prec: TS_PREC.unary };
    }
    default:
      return primary(emitExpr(node, ctx));
  }
}

/** An operand, in parentheses when it binds less tightly than `minPrec`. */
export function emitOperand(
  node: SyntaxNode,
  ctx: GdToTsContext,
  minPrec: number,
): string {
  const { text, prec } = emitWithPrec(node, ctx);
  return prec < minPrec ? `(${text})` : text;
}

// ─── Binary / Unary Operators ─────────────────────────────────

/** GD: `value if cond else other` -> TS: `cond ? value : other`. */
function emitConditional(node: SyntaxNode, ctx: GdToTsContext): TsExpr {
  const part = (field: string, minPrec: number) => {
    const child = node.childForFieldName(field);
    return child ? emitOperand(child, ctx, minPrec) : '';
  };
  const condition = part('condition', TS_PREC.conditional + 1);
  const left = part('left', TS_PREC.conditional);
  const right = part('right', TS_PREC.conditional);
  return {
    text: `${condition} ? ${left} : ${right}`,
    prec: TS_PREC.conditional,
  };
}

/** `is` / `is not`: `instanceof`, or `gd.is()` for a type TS erases. */
function emitTypeTest(
  left: SyntaxNode,
  type: SyntaxNode,
  ctx: GdToTsContext,
): TsExpr {
  const typeName = emitTypeOperand(type, ctx);
  if (GD_IS_PRIMITIVE_TYPES.has(type.text)) {
    return primary(`gd.is(${emitExpr(left, ctx)}, ${type.text})`);
  }
  const value = emitOperand(left, ctx, TS_PREC.relational);
  return {
    text: `${value} instanceof ${typeName}`,
    prec: TS_PREC.relational,
  };
}

/** The class on the right of `is` / `as`, spelled as TypeScript reaches it. */
function emitTypeOperand(type: SyntaxNode, ctx: GdToTsContext): string {
  const raw = typeSourceText(type);
  return resolveTypeName(raw, ctx) ?? raw;
}

function emitBinaryOp(node: SyntaxNode, ctx: GdToTsContext): TsExpr {
  const left = node.childForFieldName('left');
  const right = node.childForFieldName('right');
  const op = operatorText(node);
  // Only a source error leaves an operand out; the converter reports those.
  if (!left || !right) return primary(node.text);

  if (op === 'is') return emitTypeTest(left, right, ctx);
  // Two words, one operator: `not` goes around the whole test.
  if (op === 'is not') return negate(emitTypeTest(left, right, ctx));
  if (op === 'in' || op === 'not in') {
    const test = emitContentTest(left, right, ctx);
    return op === 'in' ? test : negate(test);
  }

  // GD `as` -> gd.as(). A cast to an enum gives the number, and TypeScript
  // has no value to name an enum's type by.
  if (op === 'as') {
    const type = isEnumTypeName(typeSourceText(right), ctx)
      ? 'int'
      : emitTypeOperand(right, ctx);
    return primary(`gd.as(${emitExpr(left, ctx)}, ${type})`);
  }

  // Check if this is an arithmetic op on operator-overloaded types (Vector2, Color, etc.)
  const mathFn = GD_OPS_BY_OPERATOR.get(op);
  if (mathFn) {
    const leftType = inferExprType(left, ctx);
    // Nothing overloads a comparison with `null`.
    const isNullTest = right.type === SyntaxType.Null;
    if (
      leftType &&
      !isNullTest &&
      (ctx.registry.hasOperators(baseTypeName(leftType)) ||
        // `"%s" % x` formats; TypeScript's `%` takes numbers only.
        (op === '%' && leftType === 'String'))
    ) {
      return primary(
        `gd.ops.${mathFn}(${emitExpr(left, ctx)}, ${emitExpr(right, ctx)})`,
      );
    }
  }

  const ts = TS_BINARY[op];
  if (!ts) {
    reportUnconvertible(node, ctx, `the \`${op}\` operator`);
    return primary(node.text);
  }

  // Both languages read a chain of one operator from the left — except `**`,
  // which is left-associative in GDScript and takes no unary left operand in
  // TypeScript.
  const isPower = op === '**';
  const leftText = emitOperand(
    left,
    ctx,
    isPower ? TS_PREC.unary + 1 : ts.prec,
  );
  const rightText = emitOperand(right, ctx, ts.prec + 1);
  const text = `${leftText} ${ts.op} ${rightText}`;

  // Wrap `or`/`and` in `bool()` when used as a value (assigned, argument, returned)
  // AND the expression is not already boolean (comparisons return bool naturally).
  if (
    (ts.op === '||' || ts.op === '&&') &&
    isGdLogicalValueContext(node) &&
    !isGdBoolExpression(node, ctx)
  ) {
    return primary(`bool(${text})`);
  }
  return { text, prec: ts.prec };
}

/**
 * GD `x in y`. TypeScript's `in` looks for a KEY, so it only says the same
 * thing about a dictionary or an object; an array is asked with `.has()` and
 * a string with `.contains()`. Where the type isn't known here, the
 * `content-test` post-pass asks the checker.
 */
function emitContentTest(
  left: SyntaxNode,
  right: SyntaxNode,
  ctx: GdToTsContext,
): TsExpr {
  const container = inferExprType(right, ctx);
  const method = container
    ? contentTestMethodFor(baseTypeName(container), ctx.registry)
    : null;
  if (method) {
    const receiver = emitOperand(right, ctx, TS_PREC.primary);
    return primary(`${receiver}.${method}(${emitExpr(left, ctx)})`);
  }
  return {
    text:
      `${emitOperand(left, ctx, TS_PREC.relational)} in ` +
      emitOperand(right, ctx, TS_PREC.relational + 1),
    prec: TS_PREC.relational,
  };
}

function negate(expr: TsExpr): TsExpr {
  const text = expr.prec < TS_PREC.unary ? `(${expr.text})` : expr.text;
  return { text: `!${text}`, prec: TS_PREC.unary };
}

/**
 * Check if a GDScript `or`/`and` binary_operator is used as a value: anywhere
 * but a condition, another logical operator, or a statement of its own. As a
 * value it needs `bool()`, since GDScript returns bool but TS `||`/`&&` return
 * operands.
 */
function isGdLogicalValueContext(node: SyntaxNode): boolean {
  let child = node;
  let parent = node.parent;
  while (parent?.type === SyntaxType.ParenthesizedExpression) {
    child = parent;
    parent = parent.parent;
  }
  if (!parent) return false;
  switch (parent.type) {
    case SyntaxType.IfStatement:
    case SyntaxType.ElifClause:
    case SyntaxType.WhileStatement:
    case SyntaxType.PatternGuard:
    case SyntaxType.ExpressionStatement:
      return false;
    case SyntaxType.UnaryOperator:
      return !isNegation(operatorText(parent));
    case SyntaxType.BinaryOperator: {
      const op = TS_BINARY[operatorText(parent)]?.op;
      return op !== '||' && op !== '&&';
    }
    case SyntaxType.ConditionalExpression: {
      // By position: a re-associated operand is not the node it was read from.
      const condition = parent.childForFieldName('condition');
      return condition?.startIndex !== child.startIndex;
    }
    default:
      return true;
  }
}

/**
 * Check if a GDScript expression is inherently boolean — composed entirely of
 * comparisons and logical operators. If so, `bool()` wrapper is unnecessary.
 */
function isGdBoolExpression(raw: SyntaxNode, ctx: GdToTsContext): boolean {
  const node = reassociate(raw);
  if (node.type === SyntaxType.ParenthesizedExpression) {
    const inner = firstSyntaxChild(node);
    return !!inner && isGdBoolExpression(inner, ctx);
  }
  if (node.type === SyntaxType.BinaryOperator) {
    const op = TS_BINARY[operatorText(node)]?.op;
    if (op === '||' || op === '&&') {
      return ['left', 'right'].every((side) => {
        const operand = node.childForFieldName(side);
        return !operand || isGdBoolExpression(operand, ctx);
      });
    }
  }
  return inferExprType(node, ctx) === 'bool';
}

/**
 * GDScript spells logical negation two ways, `not` and `!`, and both bind
 * alike (verified at runtime: `!x == y` is `not (x == y)`).
 */
function isNegation(op: string): boolean {
  return op === 'not' || op === '!';
}

function emitUnaryOp(node: SyntaxNode, ctx: GdToTsContext): TsExpr {
  const op = operatorText(node);
  const operand = firstSyntaxChild(node);
  if (!operand) return primary(node.text);
  const value = emitWithPrec(operand, ctx);
  if (isNegation(op)) {
    // `not X is Y` keeps its parentheses, so it stays apart from `X is not Y`.
    const isTypeTest =
      operand.type === SyntaxType.BinaryOperator &&
      operatorText(operand) === 'is';
    if (isTypeTest) return { text: `!(${value.text})`, prec: TS_PREC.unary };
    return negate(value);
  }
  const helper = GD_OPS_BY_OPERATOR.get(`unary${op}`);
  const type = helper && inferExprType(operand, ctx);
  if (type && ctx.registry.hasOperators(baseTypeName(type))) {
    return primary(`gd.ops.${helper}(${value.text})`);
  }
  // `--x` and `++x` would be other operators; `-b ** c` is no TypeScript.
  const grouped = value.prec < TS_PREC.unary || value.text.startsWith(op);
  return {
    text: `${op}${grouped ? `(${value.text})` : value.text}`,
    prec: TS_PREC.unary,
  };
}
