/** Expressions whose value nobody takes: statements in GDScript. */
import * as ts from '../../typescript/index.ts';
import { emitAssignment } from './assignment.ts';
import { effectsOf } from './effects.ts';
import { emitEngineListChange } from './engine-lists.ts';
import { emitDelete } from './object-operators.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { discardOptionalChain, openLink } from './optional-chain.ts';
import { isStep } from './place-names.ts';
import { capture, precede, precedeBlock } from './prelude.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitTest, isNotNull } from './truthiness.ts';

/** `(a, b)`: nothing happens when `a` is left out. */
function isIdle(t: TransformerDelegate, node: ts.Expression): boolean {
  const hasCall = (n: ts.Node): boolean =>
    ts.isCallExpression(n) ||
    ts.isNewExpression(n) ||
    ts.isAwaitExpression(n) ||
    !!n.forEachChild(hasCall);
  return effectsOf(t, node).writes.size === 0 && !hasCall(node);
}

/** An expression whose value nobody takes, as statements of its own. */
export function discard(t: TransformerDelegate, expr: ts.Expression): void {
  const node = withoutOuterWrappers(expr);
  if (emitEngineListChange(t, node)) return;
  if (isStep(node)) return void emitAssignment(t, node, false);
  if (ts.isVoidExpression(node)) return discard(t, node.expression);
  const isNested = !ts.isStatement(expr.parent);
  if (isNested && isIdle(t, node)) return;
  if (ts.isDeleteExpression(node)) {
    const link = openLink(t, withoutOuterWrappers(node.expression));
    if (!link) return emitDelete(t, node);
    return discardOptionalChain(t, node, link, () => discard(t, node));
  }
  if (ts.isConditionalExpression(node)) {
    const test = emitTest(t, node.condition).yes.text;
    precedeBlock(
      t,
      node,
      `if ${test}:`,
      capture(t, () => discard(t, node.whenTrue))[1],
    );
    precedeBlock(
      t,
      node,
      'else:',
      capture(t, () => discard(t, node.whenFalse))[1],
    );
    return;
  }
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    if (isAssignmentOperator(kind)) return void emitAssignment(t, node, false);
    if (kind === ts.SyntaxKind.CommaToken) {
      discard(t, node.left);
      return discard(t, node.right);
    }
    const isOr = kind === ts.SyntaxKind.BarBarToken;
    const isNullish = kind === ts.SyntaxKind.QuestionQuestionToken;
    if (isOr || isNullish || kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      const { yes, no } = isNullish
        ? isNotNull(t.emitGdExpr(node.left))
        : emitTest(t, node.left);
      const test = isOr || isNullish ? no : yes;
      precedeBlock(
        t,
        node,
        `if ${test.text}:`,
        capture(t, () => discard(t, node.right))[1],
      );
      return;
    }
  }
  const link = openLink(t, node);
  if (link) return discardOptionalChain(t, node, link, () => discard(t, node));
  const text = t.emitExpression(node);
  if (text !== '') precede(t, node, text);
}
