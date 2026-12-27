import ts from 'typescript-6';

/**
 * How the adapted script writes types that the test leaves out:
 *
 * - `none`: not at all.
 * - `missing`: `any`, only where TypeScript asks for a type.
 * - `any`: everywhere.
 * - `inferred`: `number`, `string` and so on, where TypeScript knows it.
 */
export type Typing = 'none' | 'missing' | 'any' | 'inferred';

/** The type to write, or nothing where it stays out. */
export function typeFor(
  checker: ts.TypeChecker,
  name: ts.Node,
  typing: Typing,
  initializer?: ts.Expression,
): string | undefined {
  if (typing === 'none') return undefined;
  if (typing === 'any') return 'any';
  if (typing === 'inferred') {
    const inferred = simpleType(checker, checker.getTypeAtLocation(name));
    if (inferred) return inferred;
  }
  return saysNothing(initializer) ? 'any' : undefined;
}

/** What the variable starts with gives it no type, or a useless one. */
function saysNothing(node: ts.Expression | undefined): boolean {
  return (
    !node ||
    node.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isIdentifier(node) && node.text === 'undefined') ||
    ts.isVoidExpression(node) ||
    (ts.isArrayLiteralExpression(node) && node.elements.length === 0) ||
    (ts.isObjectLiteralExpression(node) && node.properties.length === 0)
  );
}

function simpleType(
  checker: ts.TypeChecker,
  type: ts.Type,
): string | undefined {
  const wide = checker.getBaseTypeOfLiteralType(type);
  if (wide.flags & ts.TypeFlags.Number) return 'number';
  if (wide.flags & ts.TypeFlags.String) return 'string';
  if (wide.flags & (ts.TypeFlags.Boolean | ts.TypeFlags.BooleanLiteral))
    return 'boolean';
  if (checker.isArrayType(wide)) {
    const element = simpleType(
      checker,
      checker.getTypeArguments(wide as ts.TypeReference)[0]!,
    );
    return element && `${element}[]`;
  }
  return undefined;
}
