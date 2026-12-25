import * as ts from '../typescript/index.ts';

/**
 * True for an error about a member that is not there. Every type has the
 * dictionary methods of the typings' global `Object`, so TypeScript compares a
 * missing `size` of `{ id: 'x' }` as if it were that method, and refuses the
 * literal for `{ id: string; size?: int }`. There is no way to declare the
 * methods that avoids it (`{}` for `{ toString?: number }` fails the same way
 * with TypeScript's own library).
 *
 * TypeScript stops at the first member that doesn't fit, so the value is
 * compared again without the methods: a second, real mistake keeps the error.
 */
export function isObjectMemberNoise(
  program: ts.Program,
  d: ts.Diagnostic,
): boolean {
  if (d.code !== 2322 && d.code !== 2345) return false;
  if (!d.fileName) return false;
  // How the typings spell the receiver of those methods, and of nothing else.
  const text = ts.flattenDiagnosticMessage(d, '\n');
  if (!text.includes('_NotGodotObject')) return false;
  const file = program.getSourceFile(d.fileName);
  const value = file && valueAt(file, d.pos, d.end);
  if (!value) return false;
  const checker = ts.getTypeChecker(program);
  const target = checker.getContextualType(value);
  return !!target && fits(checker, checker.getTypeAtLocation(value), target);
}

/** The value an error is about, which it reports at the name it goes to. */
function valueAt(
  file: ts.SourceFile,
  start: number,
  end: number,
): ts.Expression | undefined {
  let found: ts.Node | undefined;
  const visit = (node: ts.Node): void => {
    if (node.getStart(file) > start || node.end < end) return;
    found = node;
    node.forEachChild(visit);
  };
  visit(file);
  for (let n = found; n; n = n.parent) {
    if (n.getStart(file) !== start && !ts.isReturnStatement(n))
      return undefined;
    if (ts.isReturnStatement(n)) return n.expression;
    if (
      ts.isVariableDeclaration(n) ||
      ts.isPropertyDeclaration(n) ||
      ts.isParameterDeclaration(n) ||
      ts.isPropertyAssignment(n)
    ) {
      return n.initializer;
    }
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      return n.right;
    }
    if (ts.isExpression(n) && n.end === end && !isTarget(n)) return n;
  }
  return undefined;
}

/** `x` in `x = value`, and in `{ x: value }`. */
function isTarget(node: ts.Node): boolean {
  const { parent } = node;
  return (
    (ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      parent.left === node) ||
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    ((ts.isPropertyAssignment(parent) ||
      ts.isVariableDeclaration(parent) ||
      ts.isParameterDeclaration(parent) ||
      ts.isPropertyDeclaration(parent)) &&
      parent.name === node)
  );
}

function fits(
  checker: ts.TypeChecker,
  source: ts.Type,
  target: ts.Type,
  depth = 0,
): boolean {
  if (checker.isTypeAssignableTo(source, target)) return true;
  if (target.isUnionType()) {
    return target.getTypes().some((t) => fits(checker, source, t, depth));
  }
  if (source.isUnionType()) {
    return source.getTypes().every((s) => fits(checker, s, target, depth));
  }
  if (!(source.flags & ts.TypeFlags.Object) || depth > 5) return false;
  if (!(target.flags & ts.TypeFlags.Object)) return false;
  if (ts.getCallSignatures(target).length > 0) {
    return false;
  }
  if (checker.getIndexInfosOfType(target).length > 0) return false;
  const own = new Map(
    checker.getPropertiesOfType(source).map((p) => [p.name, p]),
  );
  const wanted = checker.getPropertiesOfType(target);
  return (
    wanted.length > 0 &&
    wanted.every((p) => {
      const given = own.get(p.name);
      if (!given) return !!(p.flags & ts.SymbolFlags.Optional);
      return fits(
        checker,
        checker.getTypeOfSymbol(given),
        checker.getTypeOfSymbol(p),
        depth + 1,
      );
    })
  );
}
