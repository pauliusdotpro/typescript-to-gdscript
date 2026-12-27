/** The operands of an expression, in the order TypeScript evaluates them. */
import * as ts from '../../typescript/index.ts';
import { isCallableMemberCall } from './callable-call.ts';
import { isReadWithGet } from './access-rewrite.ts';
import { effectsOf } from './effects.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { emitOrdered, type Operand } from './prelude.ts';
import type { GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** These run their right side conditionally or are no value in GDScript. */
export function isControlOperator(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.BarBarToken ||
    kind === ts.SyntaxKind.AmpersandAmpersandToken ||
    kind === ts.SyntaxKind.QuestionQuestionToken ||
    kind === ts.SyntaxKind.CommaToken ||
    isAssignmentOperator(kind)
  );
}

function operandsOf(t: TransformerDelegate, node: ts.Expression): Operand[] {
  if (ts.isBinaryExpression(node)) {
    if (isControlOperator(node.operatorToken.kind)) return [];
    return [{ node: node.left }, { node: node.right }];
  }
  if (ts.isElementAccessExpression(node)) {
    return [
      { node: node.expression, runsLast: isReadWithGet(t, node) },
      { node: node.argumentExpression },
    ];
  }
  if (ts.isNewExpression(node)) {
    const args = (node.arguments ?? []).map((a) => ({ node: a }));
    return [{ node: node.expression, runsLast: true }, ...args];
  }
  if (ts.isCallExpression(node)) {
    const args = node.arguments.map((a) => ({ node: a }));
    const callee = node.expression;
    const text = withoutOuterWrappers(callee).getText();
    if (text === 'gd.dict') return pairsOf(node.arguments[0]);
    if (text.startsWith('gd.')) {
      return /^gd\.(ops\.\w+|as|is|orNull|typeof)$/.test(text) ? args : [];
    }
    if (ts.isPropertyAccessExpression(callee) && !t.emitted.has(callee)) {
      const isOwnValue =
        callee.expression.kind === ts.SyntaxKind.ThisKeyword &&
        isCallableMemberCall(t, callee);
      // GDScript runs the arguments first, and then what is in front of the dot.
      return [
        { node: isOwnValue ? callee : callee.expression, runsLast: true },
        ...args,
      ];
    }
    return [{ node: callee, runsLast: true }, ...args];
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((e) => ({ node: e }));
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.flatMap((p) =>
      ts.isPropertyAssignment(p)
        ? [
            ...(ts.isComputedPropertyName(p.name)
              ? [{ node: p.name.expression }]
              : []),
            { node: p.initializer },
          ]
        : ts.isShorthandPropertyAssignment(p)
          ? [{ node: p.name as ts.Identifier }]
          : [],
    );
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.map((s) => ({
      node: s.expression,
      isEager: true,
    }));
  }
  return [];
}

/** The keys and values of `gd.dict([[k, v], …])`. */
function pairsOf(list: ts.Expression | undefined): Operand[] {
  if (!list || !ts.isArrayLiteralExpression(list)) return [];
  return list.elements.flatMap((pair) =>
    ts.isArrayLiteralExpression(pair)
      ? pair.elements.map((node) => ({ node }))
      : [],
  );
}

/** Emit the operands in order, then `emit` the whole, which finds them done. */
export function withOperands(
  t: TransformerDelegate,
  node: ts.Expression,
  emit: () => GdExpr,
): GdExpr {
  // What neither reads nor writes can stay where it is.
  const operands = operandsOf(t, node).filter((o) => {
    const { reads, writes } = effectsOf(t, o.node);
    return reads.size + writes.size > 0;
  });
  return operands.length > 1 ? withEmitted(t, operands, emit) : emit();
}

export function withEmitted<T>(
  t: TransformerDelegate,
  operands: readonly Operand[],
  emit: () => T,
): T {
  const values = emitOrdered(t, operands);
  const before = operands.map((o) => t.emitted.get(o.node));
  operands.forEach((o, i) => t.emitted.set(o.node, values[i]!));
  try {
    return emit();
  } finally {
    operands.forEach((o, i) => {
      if (before[i]) t.emitted.set(o.node, before[i]);
      else t.emitted.delete(o.node);
    });
  }
}
