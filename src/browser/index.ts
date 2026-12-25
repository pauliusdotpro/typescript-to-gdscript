import * as ts from '../typescript/index.ts';
import { ProgramSession } from '../parser/typescript/program-session.ts';
import { convertTsToGd } from '../converter/ts-to-gd/index.ts';
import { GodotClassRegistry } from '../typings/godot-registry.ts';
import { collectTsDiagnostics } from '../checker/ts-diagnostics.ts';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import { TYPINGS_ROOT, type TypingsBundle } from './bundle.ts';

export { TYPINGS_ROOT, type TypingsBundle } from './bundle.ts';

/** A diagnostic tagged with where it came from. */
export interface PlaygroundDiagnostic extends TransformDiagnostic {
  source: 'ts' | 'converter';
}

export interface BrowserConvertResult {
  code: string;
  diagnostics: PlaygroundDiagnostic[];
}

export interface BrowserConverter {
  convert(source: string, fileName?: string): BrowserConvertResult;
}

export const DEFAULT_FILE = '/src/main.ts';

/** The compiler options `tstogd init` writes into a project's tsconfig.json. */
export const COMPILER_OPTIONS: ts.RawCompilerOptions = {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  noLib: true,
  strict: true,
  noEmit: true,
  types: [],
};

/**
 * TS→GD conversion of a single file with no filesystem: the typings live
 * in memory, and each call only adds its file to the program over them. The
 * file can import those of earlier calls.
 *
 * Runs on the compiler `getTypeScript` gives: `useWasmTypeScript` first, where
 * there are no processes.
 */
export function createBrowserConverter(
  bundle: TypingsBundle,
): BrowserConverter {
  const typingsIndex = `${TYPINGS_ROOT}/index.d.ts`;
  if (!(typingsIndex in bundle.typings)) {
    throw new Error(`Typings bundle has no ${typingsIndex}`);
  }
  const registry = GodotClassRegistry.fromJson(bundle.registryJson);
  const session = new ProgramSession(new Map(Object.entries(bundle.typings)));
  const files = new Map<string, string>();

  function convertIn(program: ts.Program, file: string): BrowserConvertResult {
    const rootDir = file.slice(0, file.lastIndexOf('/')) || '/';
    const tsDiagnostics = collectTsDiagnostics(program, rootDir, file);
    const result = convertTsToGd({
      filePath: file,
      rootDir,
      program,
      registry,
    });
    const tag =
      (source: PlaygroundDiagnostic['source']) =>
      (d: TransformDiagnostic): PlaygroundDiagnostic => ({
        ...d,
        file,
        source,
      });
    return {
      code: result.code,
      diagnostics: [
        ...tsDiagnostics.map(tag('ts')),
        ...result.diagnostics.map(tag('converter')),
      ],
    };
  }

  return {
    convert(source, fileName = DEFAULT_FILE) {
      if (!fileName.startsWith('/')) {
        throw new Error(
          `fileName must be an absolute virtual path: ${fileName}`,
        );
      }
      files.set(fileName, source);
      if (!session.latest) {
        session.createProgram([typingsIndex], COMPILER_OPTIONS);
      }
      try {
        return session.withTexts(
          files,
          (program) => convertIn(program, fileName),
          [fileName],
        );
      } catch (error) {
        // The compiler may have crashed, and then every later call would fail
        // as well. The next one starts another.
        session.dispose();
        ts.closeTypeScript();
        throw error;
      }
    },
  };
}
