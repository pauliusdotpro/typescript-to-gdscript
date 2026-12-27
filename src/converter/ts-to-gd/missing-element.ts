/**
 * `list[i] ?? 0`: a read that asks whether there is an element. TypeScript gives
 * `undefined` for an index outside of the list. Godot takes -1 for the last
 * element and stops at one past the end, so such a read goes through a function
 * that looks at the index first. Every other read stays `list[i]`.
 */
import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { isNumberType } from '../common/number-type.ts';
import { isAssignmentTarget, isChainedAccess } from './access-rewrite.ts';
import { isArrayLikeType } from './diagnostics.ts';
import { effectiveNode } from './effective-parent.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { typeContainsUndefined } from './parameters.ts';
import type { TransformerDelegate } from './transformer-types.ts';

const EQUALITY = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

/** How a value is looked at: for being there, for being null, for being true. */
type Question = 'there' | 'null' | 'true';

function questionAbout(expr: ts.Expression): Question | null {
  const node = effectiveNode(expr);
  const { parent } = node;
  if (
    (ts.isPropertyAccessExpression(parent) ||
      ts.isElementAccessExpression(parent) ||
      ts.isCallExpression(parent)) &&
    parent.expression === node
  ) {
    return parent.questionDotToken ? 'there' : null;
  }
  if (ts.isBinaryExpression(parent)) {
    const op = parent.operatorToken.kind;
    if (EQUALITY.has(op)) {
      const other = parent.left === node ? parent.right : parent.left;
      return isNothing(withoutOuterWrappers(other)) ? 'null' : null;
    }
    if (op === ts.SyntaxKind.QuestionQuestionToken) {
      return parent.left === node ? 'there' : null;
    }
    if (op === ts.SyntaxKind.BarBarToken && parent.left === node) {
      return isTested(parent) ? 'true' : 'there';
    }
    return op === ts.SyntaxKind.AmpersandAmpersandToken &&
      (parent.left === node || isTested(parent))
      ? 'true'
      : null;
  }
  return isTested(node as ts.Expression) ? 'true' : null;
}

const isNothing = (node: ts.Expression): boolean =>
  node.kind === ts.SyntaxKind.NullKeyword ||
  (ts.isIdentifier(node) && node.text === 'undefined');

/** Only counts for whether it is true. */
function isTested(expr: ts.Expression): boolean {
  const node = effectiveNode(expr);
  const { parent } = node;
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent)) {
    return parent.expression === node;
  }
  if (ts.isConditionalExpression(parent) || ts.isForStatement(parent)) {
    return parent.condition === node;
  }
  if (ts.isPrefixUnaryExpression(parent)) {
    return parent.operator === ts.SyntaxKind.ExclamationToken;
  }
  return (
    ts.isBinaryExpression(parent) &&
    (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      parent.operatorToken.kind === ts.SyntaxKind.BarBarToken) &&
    isTested(parent)
  );
}

/** The questions about `const first = list[0]`, wherever it is used. */
function questionsAbout(
  t: TransformerDelegate,
  node: ts.ElementAccessExpression,
): Set<Question> {
  const found = new Set<Question>();
  const add = (question: Question | null) => question && found.add(question);
  add(questionAbout(node));
  const { parent } = effectiveNode(node);
  if (
    !ts.isVariableDeclaration(parent) ||
    parent.type ||
    !ts.isVariableDeclarationList(parent.parent) ||
    !(parent.parent.flags & ts.NodeFlags.Const)
  ) {
    return found;
  }
  const name = parent.name.getText();
  const visit = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && n.text === name && n !== parent.name) {
      if (resolvedDeclarations(t.ctx.checker, n).includes(parent)) {
        add(questionAbout(n));
      }
    }
    n.forEachChild(visit);
  };
  const scope = ts.findAncestor(
    parent,
    (n) => ts.isBlock(n) || ts.isCaseOrDefaultClause(n),
  );
  if (scope) visit(scope);
  return found;
}

/** `list[i - 1]`, `list[0]`: more likely to be outside than an `i`. */
function isComputed(index: ts.Expression): boolean {
  const node = withoutOuterWrappers(index);
  return ts.isBinaryExpression(node) || ts.isNumericLiteral(node);
}

const answers = new WeakMap<ts.TypeChecker, WeakMap<ts.Node, boolean>>();

/** True for a read that has to give `null` when there is no such element. */
export function mayBeMissing(
  t: TransformerDelegate,
  node: ts.ElementAccessExpression,
): boolean {
  if (isAssignmentTarget(node) || isChainedAccess(node)) return false;
  let known = answers.get(t.ctx.checker);
  if (!known) answers.set(t.ctx.checker, (known = new WeakMap()));
  let answer = known.get(node);
  if (answer !== undefined) return answer;
  answer = isListRead(t, node) && isAsked(t, node);
  known.set(node, answer);
  return answer;
}

function isListRead(
  t: TransformerDelegate,
  { expression, argumentExpression }: ts.ElementAccessExpression,
): boolean {
  const { checker } = t.ctx;
  const type = checker.getNonNullableType(
    checker.getTypeAtLocation(expression),
  );
  const key = checker.getTypeAtLocation(argumentExpression);
  const keys = key.isUnionType() ? key.getTypes() : [key];
  if (!keys.every(isNumberType)) return false;
  // A tuple has what it says.
  if (checker.isTupleType(type)) {
    return !ts.isNumericLiteral(withoutOuterWrappers(argumentExpression));
  }
  return (
    !!(type.flags & ts.TypeFlags.StringLike) ||
    isArrayLikeType(type, checker) ||
    /^Packed\w+Array$/.test(type.getSymbol()?.name ?? '')
  );
}

function isAsked(
  t: TransformerDelegate,
  node: ts.ElementAccessExpression,
): boolean {
  const type = t.ctx.checker.getTypeAtLocation(node);
  // `noUncheckedIndexedAccess`, and no `!` behind it.
  if (typeContainsUndefined(type) && !ts.isNonNullExpression(node.parent)) {
    return true;
  }
  const questions = questionsAbout(t, node);
  if (questions.has('there')) return true;
  if (questions.size === 0) return false;
  // A number is never `null`, so this only asks for the element. An object may
  // be, and `if (flags[i])` asks for its value: those are ordinary reads.
  const isPrimitive =
    isNumberType(type) ||
    !!(type.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.BooleanLike));
  return (
    (questions.has('null') && isPrimitive) ||
    isComputed(node.argumentExpression)
  );
}

/** The function that gives the element or `null`. */
export function elementFunction(t: TransformerDelegate, node: ts.Node): string {
  return t.generated.use(t, node, 'element', '_item_at', (name) => [
    '# The element, or `null` outside of the list, where `list[-1]` is the last one.',
    `static func ${name}(list, i):`,
    '\treturn list[i] if i >= 0 and i < len(list) and i == int(i) else null',
  ]);
}
