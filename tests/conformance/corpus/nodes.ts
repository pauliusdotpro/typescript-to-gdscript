import ts from 'typescript-6';

const K = ts.SyntaxKind;

export function namesIn(name: ts.BindingName): ts.Identifier[] {
  if (ts.isIdentifier(name)) return [name];
  return name.elements.flatMap((e) =>
    ts.isBindingElement(e) ? namesIn(e.name) : [],
  );
}

export function isAssigned(node: ts.Expression): boolean {
  const { parent } = node;
  if (ts.isBinaryExpression(parent) && parent.left === node) {
    return (
      parent.operatorToken.kind >= K.FirstAssignment &&
      parent.operatorToken.kind <= K.LastAssignment
    );
  }
  const steps =
    ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent);
  return (
    (steps &&
      (parent.operator === K.PlusPlusToken ||
        parent.operator === K.MinusMinusToken)) ||
    ts.isDeleteExpression(parent)
  );
}

export function isConstant(node: ts.Node): boolean {
  return (
    ts.isNumericLiteral(node) ||
    ts.isStringLiteral(node) ||
    ts.isObjectLiteralExpression(node) ||
    ts.isArrayLiteralExpression(node) ||
    ts.isArrowFunction(node) ||
    node.kind === K.NullKeyword ||
    node.kind === K.TrueKeyword ||
    node.kind === K.FalseKeyword
  );
}

/** Where TypeScript complains that the outcome is always the same, or that types don't fit. */
export function isJudgedByTypes(node: ts.Node): boolean {
  const { parent } = node;
  if (ts.isBinaryExpression(parent)) {
    const { kind } = parent.operatorToken;
    return kind < K.FirstAssignment || kind > K.LastAssignment;
  }
  if (ts.isPrefixUnaryExpression(parent)) return true;
  if (
    ts.isIfStatement(parent) ||
    ts.isWhileStatement(parent) ||
    ts.isDoStatement(parent)
  )
    return parent.expression === node;
  return (
    (ts.isForStatement(parent) || ts.isConditionalExpression(parent)) &&
    parent.condition === node
  );
}

export const lastName = (
  node: ts.PropertyAccessExpression | ts.QualifiedName,
): ts.Node => (ts.isQualifiedName(node) ? node.right : node.name);

export const isExpression = (node: ts.Identifier): boolean =>
  !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) &&
  !('name' in node.parent && node.parent.name === node);

export const withoutExport = (text: string): string =>
  text.replace(/^export\s+(default\s+)?/, '');

export function isTest262Error(node: ts.Expression): boolean {
  return (
    (ts.isNewExpression(node) || ts.isCallExpression(node)) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'Test262Error'
  );
}
