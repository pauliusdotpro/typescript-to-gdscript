import type { SourceFile } from 'typescript/ast';
import { createFileSystemLayer } from 'typescript/fs';
import type { Program, RawCompilerOptions } from 'typescript/sync';
import { getTypeScript } from './api.ts';

/**
 * A program over the files on disk, with the `texts` of `path → text` over
 * them. The compiler keeps it until `dispose()` or `closeTypeScript()`.
 */
export function createProgram(
  rootFiles: readonly string[],
  compilerOptions: RawCompilerOptions,
  texts?: Iterable<readonly [path: string, text: string]>,
): Program {
  const api = getTypeScript();
  if (!texts) return api.createProgram(rootFiles, compilerOptions);
  const snapshot = api.createSnapshot({
    createPrograms: [{ rootFiles, compilerOptions }],
    fileSystem: createFileSystemLayer(wellFormed(texts)),
  });
  const [program] = snapshot.operation.createdPrograms;
  // By itself it would leave the snapshot in the compiler: that may hold more
  // than one program.
  const dispose = (): void => snapshot.dispose();
  Object.defineProperties(program, {
    dispose: { value: dispose },
    [globalThis.Symbol.dispose]: { value: dispose },
  });
  return program;
}

/**
 * A text the compiler takes. One from an editor may have half of an emoji,
 * which is no valid request; the replacement character has the same length.
 */
function toWellFormed(text: string): string {
  return (text as string & { toWellFormed(): string }).toWellFormed();
}

export function wellFormed(
  texts: Iterable<readonly [path: string, text: string]>,
): [string, string][] {
  return [...texts].map(([path, text]) => [path, toWellFormed(text)]);
}

/** Parse a text that belongs to no program. Good for its syntax only. */
export function parseSourceFile(fileName: string, text: string): SourceFile {
  const retained = getTypeScript().createSourceFile(
    fileName,
    toWellFormed(text),
  );
  // The compiler can forget it: the nodes are here already.
  retained.dispose();
  return retained.sourceFile;
}

const sources = new WeakMap<Program, readonly SourceFile[]>();

/**
 * The files of a program that hold code. Prefer this to going through all of
 * them: each file is fetched from the compiler, and the engine typings are
 * over a thousand.
 */
export function getCodeFiles(program: Program): readonly SourceFile[] {
  let known = sources.get(program);
  if (!known) {
    known = program
      .getSourceFileNames()
      .filter((name) => !isDeclarationFileName(name))
      .flatMap((name) => program.getSourceFile(name) ?? []);
    sources.set(program, known);
  }
  return known;
}

export function isDeclarationFileName(name: string): boolean {
  return /\.d\.([cm]?ts|[^./\\]+\.ts)$/i.test(name);
}
