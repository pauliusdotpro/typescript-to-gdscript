import * as ts from '../../typescript/index.ts';
import { asRead } from './access-rewrite.ts';
import { conflict, effectsOf, isValueType } from './effects.ts';
import { isStep } from './place-names.ts';
import { isRepeatable } from './places.ts';
import { withEmitted } from './operands.ts';
import { binaryOperator, withoutOuterWrappers } from './operator-tokens.ts';
import { atom, infix, type GdExpr } from './precedence.ts';
import { keptCollection } from './typed-collection.ts';
import {
  append,
  capture,
  emitOrdered,
  keep,
  precede,
  precedeBlock,
  type Operand,
} from './prelude.ts';
import { emitAddend } from './text.ts';
import { checkCompoundFraction } from './number-checks.ts';
import {
  compoundRight,
  compoundValue,
  needsWholeValue,
} from './number-operators.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { unsignedShift } from './object-operators.ts';
import { isNotNull, testOf } from './truthiness.ts';

type Step = ts.PrefixUnaryExpression | ts.PostfixUnaryExpression;

/** The expressions a target is made of: `a()` and `i()` in `a()[i()] = v`. */
function targetParts(
  t: TransformerDelegate,
  target: ts.Expression,
  isLast = true,
): Operand[] {
  const node = withoutOuterWrappers(target);
  if (
    !ts.isPropertyAccessExpression(node) &&
    !ts.isElementAccessExpression(node)
  )
    return [];
  const base = withoutOuterWrappers(node.expression);
  // A value type is written back through its owner: a copy in a variable of
  // its own would take the write and be lost.
  const parts: Operand[] = isValueType(t, base)
    ? targetParts(t, base, false)
    : [{ node: node.expression }];
  if (ts.isElementAccessExpression(node)) {
    parts.push({ node: node.argumentExpression, runsLast: isLast });
  }
  return parts.filter((p) => {
    const { reads, writes } = effectsOf(t, p.node);
    return reads.size + writes.size > 0;
  });
}

/** Parts that are read more than once, or around code that may change them. */
function keepParts(
  t: TransformerDelegate,
  parts: Operand[],
  right: ts.Expression | null,
): Operand[] {
  return parts.map((p) => ({
    node: p.node,
    emit: () => {
      const value = t.emitGdExpr(p.node);
      const isStable =
        isRepeatable(t, p.node) &&
        !(right && conflict(effectsOf(t, p.node), effectsOf(t, right)));
      return isStable || value.isKept ? value : keep(t, p.node, value.text);
    },
  }));
}

/**
 * Emit an assignment in front of the expression around it, and return its
 * value when that is wanted.
 */
export function emitAssignment(
  t: TransformerDelegate,
  node: ts.BinaryExpression | Step,
  wantsValue: boolean,
): GdExpr {
  if (isStep(node)) return emitStep(t, node, wantsValue);
  const left = withoutOuterWrappers(node.left);
  if (ts.isArrayLiteralExpression(left) || ts.isObjectLiteralExpression(left)) {
    t.addDiagnostic(node, 'error', DESTRUCTURING_ERROR);
    return atom('null');
  }
  switch (node.operatorToken.kind) {
    case ts.SyntaxKind.EqualsToken:
      return emitStore(t, node, left, wantsValue);
    case ts.SyntaxKind.QuestionQuestionEqualsToken:
    case ts.SyntaxKind.BarBarEqualsToken:
    case ts.SyntaxKind.AmpersandAmpersandEqualsToken:
      return emitStoreIf(t, node, left, wantsValue);
    default:
      return emitUpdate(t, node, left, wantsValue);
  }
}

const DESTRUCTURING_ERROR =
  'Destructuring assignment is not supported in GDScript';

const isLiteralText = (text: string) =>
  /^(-?[\d.]+|"[^"\\]*"|true|false|null)$/.test(text);

/** The target as the value it has before. */
const readTarget = (t: TransformerDelegate, target: ts.Expression) =>
  asRead(target, () => t.emitGdExpr(target));

/** `a = b`. */
function emitStore(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
  left: ts.Expression,
  wantsValue: boolean,
): GdExpr {
  const { right } = node;
  // The value of the whole. Reading any other target again could run a getter.
  const readsBack = isRepeatable(t, left);
  const emitRight = () => {
    const value = t.emitGdExpr(right);
    return !wantsValue || readsBack || isLiteralText(value.text) || value.isKept
      ? value
      : keep(t, right, value.text);
  };
  const parts = targetParts(t, left);
  const values = emitOrdered(t, [...parts, { node: right, emit: emitRight }]);
  const value = values.pop()!;
  return withDone(t, parts, values, () => {
    const target = t.emitExpression(left);
    precede(t, node, `${target} = ${value.text}`);
    return wantsValue && !readsBack ? value : atom(target);
  });
}

/** `a ??= b`, `a ||= b`, `a &&= b`, where `b` may not run. */
function emitStoreIf(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
  left: ts.Expression,
  wantsValue: boolean,
): GdExpr {
  const { right, operatorToken } = node;
  return withEmitted(t, keepParts(t, targetParts(t, left), right), () => {
    const old = readTarget(t, left);
    const keepsValue = wantsValue && !isRepeatable(t, left);
    const result = keepsValue ? keep(t, left, old.text) : old;
    const test =
      operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken
        ? isNotNull(result).no
        : operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken
          ? testOf(t, left, result).no
          : testOf(t, left, result).yes;
    const [, body] = capture(t, () => {
      const value = t.emitGdExpr(right);
      if (keepsValue) {
        const text = keptCollection(t, right, value.text);
        precede(t, node, `${result.text} = ${text}`);
      }
      const from = keepsValue ? result : value;
      precede(t, node, `${t.emitExpression(left)} = ${from.text}`);
    });
    precedeBlock(t, node, `if ${test.text}:`, body);
    return result;
  });
}

/** `a += b` and the like. */
function emitUpdate(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
  left: ts.Expression,
  wantsValue: boolean,
): GdExpr {
  const { right } = node;
  const op = binaryOperator(node.operatorToken.kind);
  const keepsValue = wantsValue && !isRepeatable(t, left);
  const [value, first] = capture(t, () =>
    node.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken
      ? emitAddend(t, right, left)
      : compoundRight(t, node, t.emitGdExpr(right)),
  );
  checkCompoundFraction(t, node);
  // GDScript reads the target after it ran the right side.
  const changes = conflict(effectsOf(t, left), effectsOf(t, right));
  const isWhole = needsWholeValue(t, node);
  if (op !== null && !changes && !keepsValue && !isWhole) {
    append(t, first);
    const target = t.emitExpression(left);
    precede(t, node, `${target} ${op} ${value.text}`);
    return atom(target);
  }
  return withEmitted(t, keepParts(t, targetParts(t, left), right), () => {
    let old = readTarget(t, left);
    if (changes) old = keep(t, left, old.text);
    append(t, first);
    let result =
      op === null
        ? unsignedShift(t, node, old, value)
        : isWhole
          ? compoundValue(t, node, old, value)
          : infix(op.slice(0, -1), old, value);
    if (keepsValue) result = keep(t, left, result.text);
    const target = t.emitExpression(left);
    precede(t, node, `${target} = ${result.text}`);
    return keepsValue ? result : atom(target);
  });
}

function withDone<T>(
  t: TransformerDelegate,
  parts: readonly Operand[],
  values: readonly GdExpr[],
  emit: () => T,
): T {
  parts.forEach((p, i) => t.emitted.set(p.node, values[i]!));
  try {
    return emit();
  } finally {
    parts.forEach((p) => t.emitted.delete(p.node));
  }
}

function emitStep(
  t: TransformerDelegate,
  node: Step,
  wantsValue: boolean,
): GdExpr {
  const target = withoutOuterWrappers(node.operand);
  const sign = node.operator === ts.SyntaxKind.PlusPlusToken ? '+' : '-';
  const parts = targetParts(t, target);
  const write = () => t.emitExpression(target);
  if (!wantsValue) {
    precede(t, node, `${write()} ${sign}= 1`);
    return atom('null');
  }
  return withEmitted(t, keepParts(t, parts, null), () => {
    const read = () => asRead(target, () => t.emitGdExpr(target));
    if (ts.isPostfixUnaryExpression(node)) {
      const old = keep(t, target, read().text);
      precede(t, node, `${write()} = ${old.text} ${sign} 1`);
      return old;
    }
    if (isRepeatable(t, target)) {
      precede(t, node, `${write()} ${sign}= 1`);
      return atom(write());
    }
    const next = keep(t, target, `${read().text} ${sign} 1`);
    precede(t, node, `${write()} = ${next.text}`);
    return next;
  });
}
