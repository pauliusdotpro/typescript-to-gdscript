import * as ts from '../../../src/typescript/index.ts';
import type { Random } from './random.ts';

const { SyntaxKind } = ts;

/**
 * The same program, written less tidily: without the parentheses and braces it
 * doesn't need, and with comments and line breaks in odd places.
 */
export function rearrange(text: string, random: Random): string {
  const file = ts.parseSourceFile('/layout.ts', text);
  const cuts: { at: number; length: number; put: string }[] = [];
  const dropped = new Set<ts.Node>();
  const cut = (at: number, length: number, put = '') =>
    cuts.push({ at, length, put });

  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) || ts.isEnumDeclaration(node)) return;
    if (
      ts.isParenthesizedExpression(node) &&
      random.chance(0.6) &&
      isUnneeded(node, dropped)
    ) {
      dropped.add(node);
      // A space, so that `-(-x)` or `return(x)` can't grow together.
      cut(node.getStart(file), 1, ' ');
      cut(node.getEnd() - 1, 1);
    }
    if (ts.isBinaryExpression(node) && random.chance(0.05)) {
      const put = random.pick([
        '/* c */ ',
        '\n',
        '// c # d\n',
        '\n/* two\nlines */\n',
      ]);
      cut(node.right.getStart(file), 0, put);
    }
    if (ts.isBlock(node) && random.chance(0.4) && isLoneStatement(node)) {
      cut(node.getStart(file), 1);
      cut(node.getEnd() - 1, 1);
    } else if (
      ts.isStatement(node) &&
      !ts.isBlock(node) &&
      random.chance(0.03)
    ) {
      // Not where an `if` has no braces: that comment would be its own line.
      if (
        node.parent &&
        ts.isBlock(node.parent) &&
        node.parent.statements.length > 1
      ) {
        cut(
          node.getStart(file),
          0,
          random.pick([
            '// what "this" does\n',
            '/* a */ ',
            ';',
            '/** doc */\n',
          ]),
        );
      }
    }
    node.forEachChild((child) => {
      visit(child);
      return undefined;
    });
  };
  visit(file);
  let result = text;
  // From the end, so that the places before stay where they are.
  for (const { at, length, put } of cuts
    .map((c, i) => ({ ...c, i }))
    .sort((a, b) => b.at - a.at || b.i - a.i)) {
    result = result.slice(0, at) + put + result.slice(at + length);
  }
  return result;
}

function isLoneStatement(block: ts.Block): boolean {
  const { parent, statements } = block;
  const [only] = statements;
  if (statements.length !== 1 || !only || !parent) return false;
  // A `/*super*/` would end up outside.
  if (block.getText().includes('/*')) return false;
  if (!ts.isExpressionStatement(only) && !ts.isReturnStatement(only))
    return false;
  return (
    ts.isIfStatement(parent) ||
    ts.isForStatement(parent) ||
    ts.isForOfStatement(parent) ||
    ts.isWhileStatement(parent)
  );
}

const BINARY = new Map<ts.SyntaxKind, number>([
  [SyntaxKind.AsteriskAsteriskToken, 14],
  [SyntaxKind.AsteriskToken, 13],
  [SyntaxKind.SlashToken, 13],
  [SyntaxKind.PercentToken, 13],
  [SyntaxKind.PlusToken, 12],
  [SyntaxKind.MinusToken, 12],
  [SyntaxKind.LessThanLessThanToken, 11],
  [SyntaxKind.GreaterThanGreaterThanToken, 11],
  [SyntaxKind.LessThanToken, 10],
  [SyntaxKind.GreaterThanToken, 10],
  [SyntaxKind.LessThanEqualsToken, 10],
  [SyntaxKind.GreaterThanEqualsToken, 10],
  [SyntaxKind.InstanceOfKeyword, 10],
  [SyntaxKind.InKeyword, 10],
  [SyntaxKind.EqualsEqualsToken, 9],
  [SyntaxKind.EqualsEqualsEqualsToken, 9],
  [SyntaxKind.ExclamationEqualsToken, 9],
  [SyntaxKind.ExclamationEqualsEqualsToken, 9],
  [SyntaxKind.AmpersandToken, 8],
  [SyntaxKind.CaretToken, 7],
  [SyntaxKind.BarToken, 6],
  [SyntaxKind.AmpersandAmpersandToken, 5],
  [SyntaxKind.BarBarToken, 4],
]);

/** How tightly it holds together, or null if it keeps its parentheses. */
function strength(node: ts.Expression): number | null {
  if (ts.isBinaryExpression(node))
    return BINARY.get(node.operatorToken.kind) ?? null;
  if (ts.isConditionalExpression(node)) return 2;
  if (ts.isPrefixUnaryExpression(node) || ts.isAwaitExpression(node)) return 16;
  if (
    ts.isIdentifier(node) ||
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node) ||
    ts.isCallExpression(node) ||
    ts.isParenthesizedExpression(node)
  ) {
    return 20;
  }
  return null;
}

function isUnneeded(
  node: ts.ParenthesizedExpression,
  dropped: ReadonlySet<ts.Node>,
): boolean {
  const own = strength(node.expression);
  if (own === null) return false;
  let child: ts.Node = node;
  let parent = node.parent;
  while (dropped.has(parent)) {
    child = parent;
    parent = parent.parent;
  }
  if (ts.isBinaryExpression(parent)) {
    const { kind } = parent.operatorToken;
    // `a ?? b || c` is an error.
    if (
      kind === SyntaxKind.QuestionQuestionToken ||
      kind === SyntaxKind.CommaToken
    ) {
      return own === 20;
    }
    const around = BINARY.get(kind);
    // An assignment.
    if (around === undefined) return parent.right === child;
    if (parent.operatorToken.kind === SyntaxKind.AsteriskAsteriskToken)
      return own === 20;
    return parent.left === child ? own >= around : own > around;
  }
  if (ts.isPrefixUnaryExpression(parent) || ts.isAwaitExpression(parent))
    return own === 20;
  if (ts.isConditionalExpression(parent))
    return parent.condition === child ? own > 2 : true;
  if (
    ts.isPropertyAccessExpression(parent) ||
    ts.isNonNullExpression(parent) ||
    ts.isElementAccessExpression(parent)
  ) {
    return own === 20;
  }
  // `f(a < b, c > (d))` would be a type argument.
  if (
    ts.isCallExpression(parent) ||
    ts.isNewExpression(parent) ||
    ts.isArrayLiteralExpression(parent)
  ) {
    return (
      own !== 10 &&
      (!ts.isCallExpression(parent) ||
        parent.expression !== child ||
        own === 20)
    );
  }
  return (
    ts.isVariableDeclaration(parent) ||
    ts.isReturnStatement(parent) ||
    ts.isTemplateSpan(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isIfStatement(parent) ||
    ts.isWhileStatement(parent) ||
    ts.isArrowFunction(parent) ||
    ts.isParenthesizedExpression(parent)
  );
}
