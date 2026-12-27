import * as ts from '../../typescript/index.ts';
import { tsTypeNodeToGdType } from '../common/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { binaryOperator, isAssignmentOperator } from './operator-tokens.ts';
import { convertsToText } from './text.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** The types a GDScript constant made of literals can be declared as. */
const CONSTANT_TYPES = new Set(['int', 'float', 'bool', 'String']);

/**
 * True for a `const` that is one in GDScript too, where the value must be
 * known when the script is parsed. Only what is certain counts: number,
 * string and boolean literals, operators on them, and names of other such
 * constants. An array or a dictionary doesn't, although Godot takes one: a
 * constant one is read-only there, while a TypeScript `const` can be filled.
 */
export function isConstantDeclaration(
  t: TransformerDelegate,
  decl: ts.VariableDeclaration,
): boolean {
  if (!ts.isVariableDeclarationList(decl.parent)) return false;
  if (!(decl.parent.flags & ts.NodeFlags.Const)) return false;
  if (!decl.initializer || !isConstantExpression(t, decl.initializer)) {
    return false;
  }
  if (breaksConstant(t, decl)) return false;
  if (!decl.type) return true;
  const type = tsTypeNodeToGdType(
    decl.type,
    t.ctx.checker,
    t.currentClassName,
    t.ctx.registry,
  );
  return type === null || CONSTANT_TYPES.has(type);
}

function isConstantExpression(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  const recurse = (e: ts.Expression) => isConstantExpression(t, e);
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return recurse(node.expression);
  }
  if (
    ts.isNumericLiteral(node) ||
    ts.isStringLiteralLikeNode(node) ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword
  ) {
    return true;
  }
  if (ts.isPrefixUnaryExpression(node)) {
    return (
      node.operator !== ts.SyntaxKind.PlusPlusToken &&
      node.operator !== ts.SyntaxKind.MinusMinusToken &&
      recurse(node.operand)
    );
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    return (
      binaryOperator(op) !== null &&
      !isAssignmentOperator(op) &&
      op !== ts.SyntaxKind.InKeyword &&
      op !== ts.SyntaxKind.InstanceOfKeyword &&
      !convertsToText(t, node) &&
      recurse(node.left) &&
      recurse(node.right)
    );
  }
  if (ts.isConditionalExpression(node)) {
    return (
      recurse(node.condition) &&
      recurse(node.whenTrue) &&
      recurse(node.whenFalse)
    );
  }
  if (ts.isIdentifier(node)) {
    const [decl] = resolvedDeclarations(t.ctx.checker, node);
    return (
      !!decl &&
      ts.isVariableDeclaration(decl) &&
      decl.getSourceFile() === t.ctx.sourceFile &&
      isFunctionLocal(decl) &&
      isConstantDeclaration(t, decl)
    );
  }
  return false;
}

const breaking = new WeakMap<ts.VariableDeclaration, boolean>();

/**
 * True for a constant that Godot would compute an error with while parsing,
 * although the code never does: it folds `5 / n` for a constant `n` of 0, also
 * behind `n !== 0 ?`. A variable is left alone.
 */
function breaksConstant(
  t: TransformerDelegate,
  decl: ts.VariableDeclaration,
): boolean {
  const known = breaking.get(decl);
  if (known !== undefined) return known;
  breaking.set(decl, false);
  const name = decl.name.getText();
  let scope: ts.Node = decl;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  const mentions = (n: ts.Node): boolean =>
    (ts.isIdentifier(n) &&
      (n.text === name
        ? resolvedDeclarations(t.ctx.checker, n).includes(decl)
        : resolvedDeclarations(t.ctx.checker, n).some(
            (d) =>
              d !== decl &&
              ts.isVariableDeclaration(d) &&
              isFunctionLocal(d) &&
              !!d.initializer &&
              !!(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const) &&
              mentions(d.initializer),
          ))) ||
    !!n.forEachChild(mentions);
  const breaks = (n: ts.Node): boolean =>
    (ts.isBinaryExpression(n) &&
      isInvalidOperand(
        n.operatorToken.kind,
        constantNumber(t, n.right),
        constantNumber(t, n.left) !== null,
      ) &&
      mentions(n.right)) ||
    !!n.forEachChild(breaks);
  const result = breaks(scope);
  breaking.set(decl, result);
  return result;
}

/** Operands GDScript refuses: a division by zero, a negative shift. */
function isInvalidOperand(
  operator: ts.SyntaxKind,
  right: number | null,
  isLeftKnown: boolean,
): boolean {
  switch (operator) {
    case ts.SyntaxKind.SlashToken:
    case ts.SyntaxKind.PercentToken:
    case ts.SyntaxKind.SlashEqualsToken:
    case ts.SyntaxKind.PercentEqualsToken:
      return right === 0;
    case ts.SyntaxKind.LessThanLessThanToken:
    case ts.SyntaxKind.GreaterThanGreaterThanToken:
      return isLeftKnown && right !== null && right < 0;
    default:
      return false;
  }
}

/** The number an expression of constants comes to, null for any other. */
function constantNumber(
  t: TransformerDelegate,
  node: ts.Expression,
): number | null {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return constantNumber(t, node.expression);
  }
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node)) {
    const value = constantNumber(t, node.operand);
    if (value === null) return null;
    if (node.operator === ts.SyntaxKind.MinusToken) return -value;
    if (node.operator === ts.SyntaxKind.TildeToken) return ~value;
    return node.operator === ts.SyntaxKind.PlusToken ? value : null;
  }
  if (ts.isBinaryExpression(node)) {
    const left = constantNumber(t, node.left);
    const right = constantNumber(t, node.right);
    if (left === null || right === null) return null;
    switch (node.operatorToken.kind) {
      case ts.SyntaxKind.PlusToken:
        return left + right;
      case ts.SyntaxKind.MinusToken:
        return left - right;
      case ts.SyntaxKind.AsteriskToken:
        return left * right;
      // A quotient of ints below 1 is 0 in GDScript.
      case ts.SyntaxKind.SlashToken:
        return Math.trunc(left / right);
      case ts.SyntaxKind.PercentToken:
        return left % right;
      case ts.SyntaxKind.AmpersandToken:
        return left & right;
      default:
        return null;
    }
  }
  if (!ts.isIdentifier(node)) return null;
  const [d] = resolvedDeclarations(t.ctx.checker, node);
  return d &&
    ts.isVariableDeclaration(d) &&
    isFunctionLocal(d) &&
    !!(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const) &&
    d.initializer &&
    d.end <= node.pos
    ? constantNumber(t, d.initializer)
    : null;
}

/** Declared in a function body, so it goes out as the local it is. */
function isFunctionLocal(decl: ts.Node): boolean {
  for (let n = decl.parent; n; n = n.parent) {
    if (ts.isFunctionLike(n)) return true;
    if (ts.isClassLikeDeclaration(n) || ts.isModuleDeclaration(n)) return false;
  }
  return false;
}
