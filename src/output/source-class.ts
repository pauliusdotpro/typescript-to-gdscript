import * as ts from '../typescript/index.ts';

/** The class a script file declares, by syntax alone. */
export function topClassName(
  tsPath: string,
  text: string,
  parsed?: ts.SourceFile,
): string | undefined {
  const file = parsed ?? ts.parseSourceFile(tsPath, text);
  let first: string | undefined;
  for (const statement of file.statements) {
    if (!ts.isClassDeclaration(statement) || !statement.name) continue;
    const exported = statement.modifiers?.some(
      (m) => m.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (exported) return statement.name.text;
    first ??= statement.name.text;
  }
  return first;
}
