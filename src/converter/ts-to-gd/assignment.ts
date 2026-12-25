import * as ts from '../../typescript/index.ts';
import {
  binaryOperator,
  isAssignmentOperator,
  unsupportedOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const VALUE_ERROR =
  'An assignment used as a value has no GDScript equivalent: it is a ' +
  'statement there. Move it to a statement of its own; an arrow function ' +
  'takes one in a block body, `() => { x = 1; }`.';

/** The reason GDScript has no such assignment, or null when it does. */
function unsupportedAssignment(node: ts.BinaryExpression): string | null {
  const kind = node.operatorToken.kind;
  if (
    kind === ts.SyntaxKind.EqualsToken &&
    (ts.isArrayLiteralExpression(node.left) ||
      ts.isObjectLiteralExpression(node.left))
  ) {
    return 'Destructuring assignment is not supported in GDScript';
  }
  if (kind === ts.SyntaxKind.QuestionQuestionEqualsToken) {
    return 'Nullish coalescing assignment (`??=`) is not supported in GDScript';
  }
  return binaryOperator(kind) === null ? unsupportedOperator(kind) : null;
}

/**
 * An expression whose value is discarded: a statement, the initializer or the
 * step of a `for`. The one place an assignment can go in GDScript, without
 * the parentheses TypeScript may have around it.
 */
export function emitDiscarded(
  t: TransformerDelegate,
  expr: ts.Expression,
): string {
  const node = withoutOuterWrappers(expr);
  if (
    !ts.isBinaryExpression(node) ||
    !isAssignmentOperator(node.operatorToken.kind)
  ) {
    return t.emitExpression(node);
  }
  const problem = unsupportedAssignment(node);
  if (problem) {
    t.addDiagnostic(node, 'error', problem);
    return 'null';
  }
  const op = binaryOperator(node.operatorToken.kind)!;
  return `${t.emitExpression(withoutOuterWrappers(node.left))} ${op} ${t.emitExpression(node.right)}`;
}

/** An assignment in the middle of an expression: reported, `null` in its place. */
export function reportAssignmentAsValue(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): string {
  t.addDiagnostic(node, 'error', unsupportedAssignment(node) ?? VALUE_ERROR);
  return 'null';
}
