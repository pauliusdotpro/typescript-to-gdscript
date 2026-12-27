import * as ts from '../../typescript/index.ts';
import { emitAssignment } from './assignment.ts';
import { discard } from './discard.ts';
import { classifyInRhsType, isArrayLikeType } from './diagnostics.ts';
import { emitDictionaryKey, isDictionaryType } from './dictionary-keys.ts';
import { comparesContent, emitEquality, isEquality } from './equality.ts';
import { emitTypeOperand } from './gd-cast.ts';
import {
  binaryOperator,
  isAssignmentOperator,
  unsupportedOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { typeContainsUndefined } from './parameters.ts';
import { emitNumberOperation } from './number-operators.ts';
import { atom, infix, type GdExpr } from './precedence.ts';
import { tryEmitTypeofTest, unsignedShift } from './object-operators.ts';
import { emitAddend } from './text.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { knownType } from './truthiness.ts';
import {
  emitLogicalTest,
  emitLogicalValue,
  emitNullish,
} from './value-operators.ts';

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

const RELATIONAL = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
]);

const ORDER_ERROR =
  'TypeScript compares the text of two arrays here, and Godot one element ' +
  'after the other. Compare the elements that count, or write ' +
  '`gd.ops.lt(a, b)` for what Godot does.';

/** What every object of JavaScript has, by inheritance. */
const INHERITED = new Set([
  'constructor',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  'toString',
  'valueOf',
]);

export function emitBinaryExpression(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): GdExpr | string {
  if (isAssignmentOperator(node.operatorToken.kind)) {
    return emitAssignment(t, node, true);
  }
  if (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
    return emitNullish(t, node);
  }
  if (node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
    discard(t, node.left);
    return t.emitGdExpr(node.right);
  }
  if (
    node.operatorToken.kind ===
    ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken
  ) {
    return unsignedShift(
      t,
      node,
      t.emitGdExpr(node.left),
      t.emitGdExpr(node.right),
    );
  }
  const typeTest = tryEmitTypeofTest(t, node);
  if (typeTest) return typeTest;
  // `x in y` -- GDScript only supports `in` on Dictionary and String.
  if (node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
    checkInOperatorRhs(t, node);
  }
  // As a condition they never get here (`emitCondition`).
  if (
    node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
    node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    const type = t.ctx.checker.getTypeAtLocation(node);
    return isInsideBoolCall(node) || !!(type.flags & ts.TypeFlags.BooleanLike)
      ? emitLogicalTest(t, node)
      : emitLogicalValue(t, node);
  }
  const kind = node.operatorToken.kind;
  const op = binaryOperator(kind);
  if (op === null) {
    t.addDiagnostic(node, 'error', unsupportedOperator(kind));
    // `null` keeps `--emit-on-error` output parseable.
    return 'null';
  }
  if (RELATIONAL.has(kind) && comparesContent(t, node)) {
    t.addDiagnostic(node, 'type-error', ORDER_ERROR);
  }
  if (kind === ts.SyntaxKind.InKeyword) {
    const type = t.ctx.checker.getTypeAtLocation(node.right);
    const key = isDictionaryType(t, type)
      ? emitDictionaryKey(t, node.left, type, node.right)
      : t.emitGdExpr(node.left);
    return infix(op, key, t.emitGdExpr(node.right));
  }
  if (isEquality(kind)) {
    checkComparedWithNull(t, node);
    return emitEquality(
      t,
      { node: node.left, gd: t.emitGdExpr(node.left) },
      { node: node.right, gd: t.emitGdExpr(node.right) },
      {
        isNegated: op === '!=',
        isLoose:
          kind === ts.SyntaxKind.EqualsEqualsToken ||
          kind === ts.SyntaxKind.ExclamationEqualsToken,
      },
    );
  }
  if (kind === ts.SyntaxKind.PlusToken) {
    const left = emitAddend(t, node.left, node.right);
    return infix(op, left, emitAddend(t, node.right, node.left));
  }
  const operation = emitNumberOperation(t, node);
  if (operation) return operation;
  const left = t.emitGdExpr(node.left);
  const right =
    kind === ts.SyntaxKind.InstanceOfKeyword
      ? atom(emitTypeOperand(t, node.right))
      : t.emitGdExpr(node.right);
  return infix(op, left, right);
}

/**
 * `x === null` where `x` may be `undefined`: false in TypeScript for a property
 * nobody set, and true in GDScript, which has `null` for both. `==` says the
 * same in both languages.
 */
function checkComparedWithNull(
  t: TransformerDelegate,
  node: ts.BinaryExpression,
): void {
  const { kind } = node.operatorToken;
  const isNot = kind === ts.SyntaxKind.ExclamationEqualsEqualsToken;
  if (!isNot && kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return;
  const sides = [node.left, node.right].map(withoutOuterWrappers);
  const isNull = (n: ts.Node) => n.kind === ts.SyntaxKind.NullKeyword;
  const value = sides.find((side) => !isNull(side));
  if (!value || !sides.some(isNull)) return;
  if (!typeContainsUndefined(t.ctx.checker.getTypeAtLocation(value))) return;
  t.addDiagnostic(
    node,
    'error',
    `This value may be \`undefined\`, which is \`null\` in GDScript, so ` +
      `\`${isNot ? '!==' : '==='} null\` gives another result there. Write ` +
      `\`${isNot ? '!=' : '=='} null\`.`,
  );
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
  const type = knownType(checker, rhs);
  const key = withoutOuterWrappers(node.left);
  if (
    ts.isStringLiteralLikeNode(key) &&
    INHERITED.has(key.text) &&
    isDictionaryType(t, type) &&
    !type.getProperty(key.text)
  ) {
    t.addDiagnostic(
      node,
      'error',
      `Every object has \`${key.text}\` in JavaScript, so this is always ` +
        'true there, while a Dictionary only has its own keys. Use ' +
        `\`has('${key.text}')\`.`,
    );
  }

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
