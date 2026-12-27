/**
 * `export default <expression>` in a module: a value without a name, computed
 * once where the statement stands. It becomes a variable `_default` of the
 * script. `export default f` of a function, a class or a constant needs none,
 * the name itself is exported; of a `let` it is a copy.
 */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { resolveImportedFile } from './imports.ts';

export const DEFAULT_NAME = '_default';

type Default = ts.ExportAssignment;

/** The statement of a file that gives a default value of its own. */
export function defaultValue(
  checker: ts.TypeChecker,
  file: ts.SourceFile,
): Default | undefined {
  const stmt = file.statements.find(ts.isExportAssignment);
  if (!stmt || stmt.isExportEquals || file.isDeclarationFile) return undefined;
  if (!ts.isIdentifier(stmt.expression)) return stmt;
  const [d] = resolvedDeclarations(checker, stmt.expression);
  const isCopied =
    !!d &&
    ts.isVariableDeclaration(d) &&
    !isAmbient(d) &&
    !(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const);
  return isCopied ? stmt : undefined;
}

/** The default value that a name imported from another file stands for. */
export function importedDefault(
  checker: ts.TypeChecker,
  node: ts.Node,
): Default | undefined {
  if (ts.isPropertyAccessExpression(node)) {
    if (node.name.text !== 'default') return undefined;
    const file = resolvedDeclarations(checker, node.expression).find(
      (d): d is ts.SourceFile & ts.Declaration => ts.isSourceFile(d),
    );
    return file && exportedDefault(checker, file, 'default');
  }
  const [d] = ts.getDeclarations(checker.getSymbolAtLocation(node));
  if (!d) return undefined;
  if (ts.isImportSpecifier(d)) {
    const { moduleSpecifier } = d.parent.parent.parent as ts.ImportDeclaration;
    const file = resolveImportedFile(moduleSpecifier, checker);
    return (
      file && exportedDefault(checker, file, (d.propertyName ?? d.name).text)
    );
  }
  if (ts.isImportClause(d)) {
    const { moduleSpecifier } = d.parent as ts.ImportDeclaration;
    const file = resolveImportedFile(moduleSpecifier, checker);
    return file && exportedDefault(checker, file, 'default');
  }
  return undefined;
}

/** Follows `export { default as x } from './m'` through files in between. */
function exportedDefault(
  checker: ts.TypeChecker,
  file: ts.SourceFile,
  name: string,
  depth = 0,
): Default | undefined {
  if (depth > 20) return undefined;
  if (name === 'default') {
    const own = defaultValue(checker, file);
    if (own) return own;
  }
  for (const stmt of file.statements) {
    if (!ts.isExportDeclaration(stmt) || !stmt.moduleSpecifier) continue;
    const { exportClause } = stmt;
    if (exportClause && ts.isNamespaceExport(exportClause)) continue;
    const from = exportClause
      ? exportClause.elements.find((e) => e.name.text === name)
      : undefined;
    if (exportClause ? !from : name === 'default') continue;
    const next = resolveImportedFile(stmt.moduleSpecifier, checker);
    const found =
      next &&
      exportedDefault(
        checker,
        next,
        from ? (from.propertyName ?? from.name).text : name,
        depth + 1,
      );
    if (found) return found;
  }
  return undefined;
}
