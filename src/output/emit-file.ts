/**
 * Converts one `.ts` and writes its `.gd`. Every write of generated code goes
 * through here (`convert`, `watch` and its self-heal), so none of them can
 * overwrite a file tstogd doesn't own, write from half-typed source, or let
 * one bad file stop the rest.
 */

import { existsSync, readFileSync } from 'fs';
import { relative } from 'path';
import * as ts from '../typescript/index.ts';
import type { ProjectCache } from '../cache/index.ts';
import { flattenDiagnosticMessage } from '../checker/ts-diagnostics.ts';
import { tsToGdPath, type GdLayout } from '../config/gd-paths.ts';
import { isConversionErrorSeverity } from '../converter/common/index.ts';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import { convertTsToGd } from '../converter/ts-to-gd/index.ts';
import { isInside, pathKey } from '../utils/path-key.ts';
import { readTextFile } from '../utils/text-file.ts';
import { commandPath } from '../utils/command-path.ts';
import {
  hasConflictMarkers,
  hashText,
  toLf,
  type OutputEntry,
  type OutputManifest,
} from './manifest.ts';
import { notInProgram } from './not-in-program.ts';
import { topClassName } from './source-class.ts';
import type { ConversionSettings } from './type-environment.ts';
import {
  describeFileError,
  withFileRetry,
  writeFileAtomic,
} from './write-file.ts';

export type EmitStatus =
  | 'written'
  /** The output was already on disk. */
  | 'unchanged'
  /** The source can't be converted as it is: only an edit changes that. */
  | 'rejected'
  /** The `.gd` can't be written now; worth another try later. */
  | 'refused';

export interface EmitResult {
  status: EmitStatus;
  gdPath: string;
  diagnostics: TransformDiagnostic[];
  /** What the user should know about this write. */
  note?: string;
}

export interface OutputEmitterOptions {
  settings: ConversionSettings;
  layout: GdLayout;
  /** Paths in messages are relative to this. */
  rootDir: string;
  cache: ProjectCache | null;
  manifest: OutputManifest;
  tsConfigPath?: string;
  emitOnError?: boolean;
  /** Overwrite `.gd` files tstogd didn't write, and own them from then on. */
  takeOwnership?: boolean;
}

export class OutputEmitter {
  private readonly options: OutputEmitterOptions;

  constructor(options: OutputEmitterOptions) {
    this.options = options;
  }

  gdPath(tsPath: string): string {
    return tsToGdPath(tsPath, this.options.layout);
  }

  /**
   * Whether the `.gd` on disk is what a conversion in `env` would give, by the
   * cache. An entry with errors isn't: skipping the file would hide them.
   */
  isFresh(tsPath: string, env: string): boolean {
    const { cache, manifest } = this.options;
    const gdPath = this.gdPath(tsPath);
    if (!cache?.isTsToGdFresh(tsPath, gdPath, env)) return false;
    const errors = cache
      .getDiagnostics(tsPath)
      ?.some((d) => isConversionErrorSeverity(d.severity));
    if (errors) return false;
    // The hashes just matched, so this is an output of ours: a project from
    // before the manifest existed gets its entries here.
    const known = manifest.get(gdPath);
    if (!known || pathKey(known.tsPath) !== pathKey(tsPath)) {
      const code = readFileSync(gdPath, 'utf-8');
      manifest.set(gdPath, this.toEntry(tsPath, code));
    }
    return true;
  }

  /**
   * Whether neither the `.ts` nor its `.gd` changed since the last conversion.
   * The output may still be outdated by types from other files.
   */
  isUntouched(tsPath: string): boolean {
    const { manifest } = this.options;
    const gdPath = this.gdPath(tsPath);
    try {
      return (
        manifest.get(gdPath)?.tsHash === hashText(readTextFile(tsPath)) &&
        manifest.isCurrent(gdPath, readFileSync(gdPath, 'utf-8'))
      );
    } catch {
      return false;
    }
  }

  emit(tsPath: string, program: ts.Program, env: string): EmitResult {
    const gdPath = this.gdPath(tsPath);
    const { emitOnError = false, cache, layout } = this.options;
    if (!isInside(gdPath, layout.gdDir)) {
      return this.blocked('rejected', gdPath, [
        this.diagnostic(
          tsPath,
          `The file is outside "tsDir" (${layout.tsDir}), so its .gd has no place in the output folder.`,
        ),
      ]);
    }

    const sourceFile = program.getSourceFile(tsPath);
    if (!sourceFile) {
      return this.blocked('rejected', gdPath, [
        existsSync(tsPath)
          ? notInProgram(tsPath, this.options.tsConfigPath)
          : this.diagnostic(tsPath, 'The file does not exist.'),
      ]);
    }
    const problem = emitOnError
      ? undefined
      : this.syntaxError(program, sourceFile, gdPath);
    if (problem) return this.blocked('rejected', gdPath, [problem]);
    if (sourceFile.statements.length === 0) {
      return this.blocked('rejected', gdPath, [
        this.diagnostic(
          tsPath,
          `The file is empty, so nothing was converted${this.keptNote(gdPath)}.`,
          'warning',
        ),
      ]);
    }

    let result: ReturnType<typeof convertTsToGd>;
    try {
      result = convertTsToGd({
        ...this.options.settings,
        filePath: tsPath,
        sourceMap: true,
        program,
      });
    } catch (err) {
      if (err instanceof ts.TypeScriptStopped) throw err;
      return this.crashed(tsPath, err);
    }

    const { diagnostics } = result;
    if (
      !emitOnError &&
      diagnostics.some((d) => isConversionErrorSeverity(d.severity))
    ) {
      return this.blocked('rejected', gdPath, diagnostics);
    }

    const entry = this.toEntry(tsPath, result.code, sourceFile);
    let onDisk: string | null;
    let unchanged: boolean;
    let note: string | undefined;
    try {
      onDisk = existsSync(gdPath)
        ? withFileRetry(() => readFileSync(gdPath, 'utf-8'))
        : null;
      unchanged = onDisk !== null && toLf(onDisk) === toLf(result.code);
      if (!unchanged) {
        const refusal =
          onDisk === null ? undefined : this.refusal(tsPath, gdPath, onDisk);
        if (refusal) {
          return this.blocked('refused', gdPath, [refusal, ...diagnostics]);
        }
        if (onDisk !== null && hasConflictMarkers(onDisk)) {
          note = `${this.show(gdPath)} had merge conflict markers and was generated again`;
        }
        this.options.manifest.announce(gdPath, entry);
        writeFileAtomic(gdPath, result.code);
      }
    } catch (err) {
      return this.blocked('refused', gdPath, [
        this.diagnostic(
          tsPath,
          `Couldn't write ${this.show(gdPath)}: ${describeFileError(err)}.`,
        ),
        ...diagnostics,
      ]);
    }

    this.options.manifest.set(gdPath, entry);
    if (cache && result.sourceMap) {
      cache.updateTsToGd(tsPath, gdPath, result.sourceMap, diagnostics, {
        tsContent: convertedBytes(sourceFile),
        // Hash the bytes on disk: a CRLF `.gd` would never look fresh
        // against the LF output.
        gdContent: unchanged ? onDisk! : result.code,
        env,
      });
    }
    const status = unchanged ? 'unchanged' : 'written';
    return { status, gdPath, diagnostics, note };
  }

  /**
   * `emit` with a program that `getProgram` makes anew when the compiler has
   * stopped. A file that stops the compiler twice is the reason for it, and
   * must not keep the others from being converted.
   */
  emitWithRestart(
    tsPath: string,
    getProgram: () => { program: ts.Program; environment: string },
  ): EmitResult {
    for (let isRetry = false; ; isRetry = true) {
      const { program, environment } = getProgram();
      try {
        return this.emit(tsPath, program, environment);
      } catch (err) {
        if (!(err instanceof ts.TypeScriptStopped)) throw err;
        if (isRetry) return this.crashed(tsPath, err);
      }
    }
  }

  private crashed(tsPath: string, err: unknown): EmitResult {
    const reason = internalError(tsPath, err);
    return this.blocked('rejected', this.gdPath(tsPath), [reason]);
  }

  /** Why a conversion of `tsPath` would not overwrite the `.gd` that is there. */
  explainRefusal(tsPath: string): TransformDiagnostic | undefined {
    const gdPath = this.gdPath(tsPath);
    if (!existsSync(gdPath)) return undefined;
    return this.refusal(tsPath, gdPath, readFileSync(gdPath, 'utf-8'));
  }

  private toEntry(
    tsPath: string,
    code: string,
    sourceFile?: ts.SourceFile,
  ): OutputEntry {
    const source = sourceFile?.text ?? readTextFile(tsPath);
    return {
      tsPath,
      className: topClassName(tsPath, source, sourceFile),
      tsHash: hashText(source),
      gdHash: hashText(code),
    };
  }

  /** Why the existing `.gd` must not be overwritten, if so. */
  private refusal(
    tsPath: string,
    gdPath: string,
    onDisk: string,
  ): TransformDiagnostic | undefined {
    const { cache, manifest, takeOwnership } = this.options;
    if (takeOwnership || onDisk.trim() === '') return undefined;
    // Another tstogd may have written it just now, having said so first.
    if (!manifest.wrote(gdPath, onDisk)) manifest.refresh();
    if (
      manifest.wrote(gdPath, onDisk) ||
      // Git merged two of our outputs; its history has them both.
      (manifest.get(gdPath) && hasConflictMarkers(onDisk)) ||
      cache?.isKnownOutput(tsPath, onDisk)
    ) {
      return undefined;
    }
    const gd = this.show(gdPath);
    const command = `tstogd convert --take-ownership ${commandPath(tsPath)}`;
    return this.diagnostic(
      tsPath,
      manifest.get(gdPath)
        ? `${gd} was edited after tstogd generated it, so it was not overwritten. ` +
            `Move the change into the .ts file, then regenerate it with: ${command}`
        : `${gd} exists and was not generated by tstogd, so it was not overwritten. ` +
            `Rename one of the two files, or replace the .gd with: ${command}` +
            (manifest.exists()
              ? ''
              : ' (That is the right choice if an older tstogd version generated it.)'),
    );
  }

  private syntaxError(
    program: ts.Program,
    sourceFile: ts.SourceFile,
    gdPath: string,
  ): TransformDiagnostic | undefined {
    const [first] = program.getSyntacticDiagnostics(sourceFile.fileName);
    if (!first) return undefined;
    const at = sourceFile.getLineAndCharacterOfPosition(first.pos);
    return {
      ...this.diagnostic(
        sourceFile.fileName,
        `Syntax error, so nothing was converted${this.keptNote(gdPath)}. ` +
          `TS${first.code}: ${flattenDiagnosticMessage(first)}`,
      ),
      line: at.line + 1,
      column: at.character + 1,
    };
  }

  private keptNote(gdPath: string): string {
    return existsSync(gdPath)
      ? `; ${this.show(gdPath)} keeps its last good version`
      : '';
  }

  private blocked(
    status: 'rejected' | 'refused',
    gdPath: string,
    diagnostics: TransformDiagnostic[],
  ): EmitResult {
    return { status, gdPath, diagnostics };
  }

  private diagnostic(
    file: string,
    message: string,
    severity: TransformDiagnostic['severity'] = 'error',
  ): TransformDiagnostic {
    return { message, severity, file, line: 1, column: 1 };
  }

  private show(path: string): string {
    return relative(this.options.rootDir, path).replace(/\\/g, '/');
  }
}

/**
 * What the cache should hash as the converted source: the file's bytes, unless
 * it was saved again since the program read it. Then the program's text, so
 * the entry doesn't pass for a conversion of the newer version.
 */
function convertedBytes(sourceFile: ts.SourceFile): string | Buffer {
  try {
    const bytes = readFileSync(sourceFile.fileName);
    if (readTextFile(sourceFile.fileName) === sourceFile.text) return bytes;
  } catch {
    /* deleted meanwhile */
  }
  return sourceFile.text;
}

export function internalError(
  tsPath: string,
  err: unknown,
): TransformDiagnostic {
  const reason = err instanceof Error ? err.message : String(err);
  return {
    message:
      `The converter crashed on this file: ${reason.replace(/\.$/, '')}. ` +
      'This is a bug in tstogd; the other files are not affected.',
    severity: 'error',
    file: tsPath,
    line: 1,
    column: 1,
  };
}
