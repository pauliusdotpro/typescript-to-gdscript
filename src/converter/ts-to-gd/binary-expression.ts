import * as ts from '../../typescript/index.ts';
import { reportAssignmentAsValue } from './assignment.ts';
import { classifyInRhsType, isArrayLikeType } from './diagnostics.ts';
import { emitDictionaryKey, isDictionaryType } from './dictionary-keys.ts';
import { emitTypeOperand } from './gd-cast.ts';
import {
  binaryOperator,
  isAssignmentOperator,
  unsupportedOperator,
} from './operator-tokens.ts';
import { atom, infix, type GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Check if a logical expression (`||`/`&&`) is in a boolean context where
 * GDScript `or`/`and` returning `bool` is correct. Contexts:
 * - if/while condition
 * - the condition of a ternary
 * - negation (`!expr`)
 * - nested in another `||`/`&&` that is itself in bool context
 * - wrapped in `bool()` call
 * - used as a standalone expression statement (not assigned)
 */
function isLogicalBoolContext(node: ts.BinaryExpression): boolean {
  let current: ts.Node = node;
  let parent = current.parent;

  // Walk up through parenthesized expressions
  while (parent && ts.isParenthesizedExpression(parent)) {
    current = parent;
    parent = parent.parent;
  }

  if (!parent) return true;

  // if/while/for condition
  if (ts.isIfStatement(parent) && parent.expression === current) return true;
  if (ts.isWhileStatement(parent) && parent.expression === current) return true;
  if (ts.isForStatement(parent) && parent.condition === current) return true;
  if (ts.isConditionalExpression(parent) && parent.condition === current)
    return true;

  // Negation: !expr
  if (
    ts.isPrefixUnaryExpression(parent) &&
    parent.operator === ts.SyntaxKind.ExclamationToken
  )
    return true;

  // Nested logical: part of another || or &&
  if (
    ts.isBinaryExpression(parent) &&
    (parent.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
  )
    return true;

  // Wrapped in bool() call — walk up through ternary/parens to find it
  if (isInsideBoolCall(current)) return true;

  // Expression statement (standalone, not assigned)
  if (ts.isExpressionStatement(parent)) return true;

  return false;
}

/** Walk up ancestors to check if this node is inside a `bool()` call. */
function isInsideBoolCall(node: ts.Node): boolean {
  let current = node.parent;
  while (current) {
    // Skip transparent wrappers
    if (
      ts.isParenthesizedExpression(current) ||
      ts.isConditionalExpression(current)
    ) {
      current = current.parent;
      continue;
    }
    // Found bool() call
    if (
      ts.isCallExpression(current) &&
      ts.isIdentifier(current.expression) &&
      current.expression.text === 'bool'
    )
      return true;
    // Anything else breaks the chain
    break;
  }
  return false;
}

export function emitBinaryExpression(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): GdExpr | string {
  if (isAssignmentOperator(node.operatorToken.kind)) {
    return reportAssignmentAsValue(t, node);
  }
  // Nullish coalescing (??) -> not supported
  if (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
    t.addDiagnostic(
      node,
      'error',
      'Nullish coalescing (`??`) is not supported in GDScript',
    );
  }
  // `x in y` -- GDScript only supports `in` on Dictionary and String.
  if (node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
    checkInOperatorRhs(t, node);
  }
  // Error when `||`/`&&` is used as a non-boolean value.
  // GDScript `or`/`and` return `bool`, not the operand like JS/TS.
  // User can wrap in `bool()` to acknowledge the bool return and suppress this error.
  if (
    node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
    node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    if (!isLogicalBoolContext(node)) {
      const resultType = t.ctx.checker.getTypeAtLocation(node);
      const isBoolResult = !!(resultType.flags & ts.TypeFlags.BooleanLike);
      if (!isBoolResult) {
        const op =
          node.operatorToken.kind === ts.SyntaxKind.BarBarToken ? '||' : '&&';
        t.addDiagnostic(
          node,
          'type-error',
          `\`${op}\` used as a non-boolean value. GDScript \`or\`/\`and\` return \`bool\`, ` +
            `not the operand. Wrap in \`bool()\` to accept bool result, or use a ternary ` +
            `(\`a ? a : b\`) for value coalescing.`,
        );
      }
    }
  }
  const kind = node.operatorToken.kind;
  const op = binaryOperator(kind);
  if (op === null) {
    // `??` is reported above, with its own message.
    if (kind !== ts.SyntaxKind.QuestionQuestionToken) {
      t.addDiagnostic(node, 'error', unsupportedOperator(kind));
    }
    // Reported; `null` keeps `--emit-on-error` output parseable, where the
    // operator itself would fail the whole file in Godot. The operands are
    // still visited for what they have to report.
    t.emitter.discardBlocks(t.emitExpression(node.left));
    t.emitter.discardBlocks(t.emitExpression(node.right));
    return 'null';
  }
  if (kind === ts.SyntaxKind.InKeyword) {
    const type = t.ctx.checker.getTypeAtLocation(node.right);
    const key = isDictionaryType(t, type)
      ? emitDictionaryKey(t, node.left, type)
      : t.emitGdExpr(node.left);
    return infix(op, key, t.emitGdExpr(node.right));
  }
  const right =
    kind === ts.SyntaxKind.InstanceOfKeyword
      ? atom(emitTypeOperand(t, node.right))
      : t.emitGdExpr(node.right);
  return infix(op, t.emitGdExpr(node.left), right);
}

/**
 * Report the right-hand side of a `x in y` expression when GDScript can't
 * take it. Only a dictionary (an object-like type) keeps its meaning: `in`
 * checks for a key on both sides. On an array GDScript checks for an element
 * where TypeScript checks for an index or property — the same line would mean
 * something else, so that is an `error`. `Packed*Array` and value types like
 * `Vector2` / `Color` don't support `in` in GDScript at all.
 */
function checkInOperatorRhs(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): void {
  const rhs = node.right;
  const checker = t.ctx.checker;
  const type = checker.getTypeAtLocation(rhs);

  // Collapse union types to their non-null constituents
  const baseTypes = type.isUnionType()
    ? type
        .getTypes()
        .filter(
          (u) =>
            !(u.flags & ts.TypeFlags.Null) &&
            !(u.flags & ts.TypeFlags.Undefined),
        )
    : [type];

  for (const bt of baseTypes) {
    if (isArrayLikeType(bt, checker)) {
      t.addDiagnostic(
        node,
        'error',
        '`in` on an array checks for an index or property in TypeScript, ' +
          'but for an element in GDScript. Use `.has(value)` to check for an element.',
      );
      return;
    }
    const banned = classifyInRhsType(bt, checker, t.ctx.diagInfo);
    if (banned) {
      t.addDiagnostic(
        node,
        'type-error',
        `The \`in\` operator cannot be used with ${banned} in GDScript. ` +
          `Only a dictionary supports \`in\`.`,
      );
      return;
    }
  }
}
