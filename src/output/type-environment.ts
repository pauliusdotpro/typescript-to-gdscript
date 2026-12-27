/**
 * What a conversion depends on besides its own file. Emitted code follows
 * types, and those arrive through imports, through the generated typings of
 * scenes, scripts and autoloads, and through globals — the typings alone link
 * every script to every other. So the key covers the whole program rather
 * than guessing which files matter to which.
 *
 * What makes it useful anyway is what it leaves out: function bodies that no
 * type can depend on. Most edits change only those, and leave every other
 * file's output valid.
 */

import { createHash, type Hash } from 'crypto';
import * as ts from '../typescript/index.ts';
import type { ConvertOptions } from '../converter/ts-to-gd/index.ts';
import { programFacts } from '../converter/ts-to-gd/program-facts.ts';

/** The conversion settings that end up in the output. */
export type ConversionSettings = Pick<
  ConvertOptions,
  | 'rootDir'
  | 'tsDir'
  | 'gdDir'
  | 'gdSubdir'
  | 'projectRoot'
  | 'lib'
  | 'externalPackages'
>;

/**
 * A body whose function states its return type: nothing outside sees into it.
 * A constructor's stays visible, since TypeScript reads the types of
 * undeclared fields from its assignments.
 */
function hiddenBody(node: ts.Node): ts.Node | undefined {
  if (
    (ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isGetAccessorDeclaration(node)) &&
    node.type
  ) {
    return node.body;
  }
  return ts.isSetAccessorDeclaration(node) ? node.body : undefined;
}

/** The text of `sourceFile` without its hidden bodies. */
function visibleText(sourceFile: ts.SourceFile): string {
  const parts: string[] = [];
  let from = 0;
  const visit = (node: ts.Node): void => {
    const body = hiddenBody(node);
    if (body) {
      // Parameters may hold functions of their own; they come before the
      // body, so the text up to here has them in full.
      parts.push(sourceFile.text.slice(from, body.pos));
      from = body.end;
      return;
    }
    node.forEachChild(visit);
  };
  try {
    sourceFile.forEachChild(visit);
  } catch {
    // Nested too deep for the stack: then every edit counts.
    return sourceFile.text;
  }
  parts.push(sourceFile.text.slice(from));
  return parts.join('{}');
}

const shapeHashes = new WeakMap<ts.SourceFile, string>();

/** Hash of what other files can see of `sourceFile`. */
export function shapeHash(sourceFile: ts.SourceFile): string {
  const known = shapeHashes.get(sourceFile);
  if (known) return known;

  const hash = createHash('sha256');
  if (sourceFile.isDeclarationFile) {
    hash.update(sourceFile.text);
  } else {
    hash.update(visibleText(sourceFile));
  }
  const result = hash.digest('hex');
  shapeHashes.set(sourceFile, result);
  return result;
}

/** Whether a source in the program doesn't parse, so its types are guesses. */
export function hasSyntaxErrors(program: ts.Program): boolean {
  const files = ts.getCodeFiles(program).map((file) => file.fileName);
  return files.length > 0 && program.getSyntacticDiagnostics(files).length > 0;
}

function field(hash: Hash, value: string): void {
  hash.update(value).update('\0');
}

/**
 * Key of everything outside a file that its output can depend on. A cached
 * conversion holds only while this stays the same.
 */
export function typeEnvironment(
  program: ts.Program,
  settings: ConversionSettings,
): string {
  const hash = createHash('sha256');
  field(
    hash,
    JSON.stringify([
      settings.rootDir,
      settings.tsDir,
      settings.gdDir,
      settings.gdSubdir,
      settings.projectRoot,
      settings.lib ?? false,
      settings.externalPackages ?? [],
    ]),
  );
  field(hash, ts.version);
  field(hash, JSON.stringify(program.getCompilerOptions()));
  const files = program
    .getSourceFileNames()
    .flatMap((name) => program.getSourceFile(name) ?? [])
    .map((file) => `${file.fileName}\0${shapeHash(file)}`)
    .sort();
  for (const file of files) field(hash, file);
  // These follow the bodies that `shapeHash` leaves out.
  for (const fact of programFacts(program)) field(hash, fact);
  return hash.digest('hex').slice(0, 16);
}
