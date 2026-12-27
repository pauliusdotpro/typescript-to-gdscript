import * as ts from '../../typescript/index.ts';

/** Everything but locals: code of the project may run. */
export const ANYTHING = '*';
/** With it, what the project never assigns: code in GDScript, a wait. */
export const FOREIGN = '?';
/** What is in an object, an array, the engine. */
export const WORLD = 'world';
/** Random numbers, the console: what no field shows. */
export const ENGINE = 'engine';

/** `++` or `--`, on either side. */
export function isStep(
  node: ts.Node,
): node is ts.PrefixUnaryExpression | ts.PostfixUnaryExpression {
  return (
    (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
    (node.operator === ts.SyntaxKind.PlusPlusToken ||
      node.operator === ts.SyntaxKind.MinusMinusToken)
  );
}
