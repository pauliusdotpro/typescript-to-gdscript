import { existsSync } from 'fs';
import type * as ts from '../typescript/index.ts';
import type { ProjectCache } from '../cache/index.ts';
import type { GdLayout } from '../config/gd-paths.ts';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import { OutputEmitter, type EmitResult } from '../output/emit-file.ts';
import type { OutputManifest } from '../output/manifest.ts';
import {
  hasSyntaxErrors,
  typeEnvironment,
  type ConversionSettings,
} from '../output/type-environment.ts';
import { createTsProgram } from '../parser/typescript/index.ts';
import type { ProgramSession } from '../parser/typescript/program-session.ts';
import { tryReadTextFile } from '../utils/text-file.ts';
import { REFRESH_SLICE_MS } from './constants.ts';
import type { WatcherOptions } from './types.ts';

export interface WatchConversionDeps {
  options: WatcherOptions;
  settings: ConversionSettings;
  layout: GdLayout;
  cache: ProjectCache;
  manifest: OutputManifest;
  session: ProgramSession;
  getTsFiles(): ReadonlySet<string>;
  onDiagnostics(diagnostics: TransformDiagnostic[]): void;
  onNote(tsPath: string, message: string): void;
  /** A source has changed without `note` having been called for it. */
  onUnnoted(tsPath: string): void;
  /** A `.gd` with new content is on disk. */
  onWritten(tsPath: string, gdPath: string): void;
}

/**
 * Which sources `watch` has converted, and among which types: what still has
 * to be converted follows from that, not from which file was saved.
 */
export class WatchConversion {
  private readonly deps: WatchConversionDeps;
  private readonly emitter: OutputEmitter;
  /** `null` once something changed that it doesn't show. */
  private program: ts.Program | null = null;
  /** `typeEnvironment` of `program`. */
  private environment = '';
  /** The environment each file was last converted in, or found fresh in. */
  private convertedIn = new Map<string, string>();
  /** Files whose `.gd` wasn't written, with the reasons. */
  private blocked = new Map<string, EmitResult>();
  /** The text each source had when its last change was looked at. */
  private noted = new Map<string, string | undefined>();
  /** See `ReconcileResult.held`. */
  private held: ReadonlyMap<string, string | null> = new Map();

  constructor(deps: WatchConversionDeps) {
    this.deps = deps;
    this.emitter = new OutputEmitter({
      settings: deps.settings,
      layout: deps.layout,
      rootDir: deps.options.rootDir,
      cache: deps.cache,
      manifest: deps.manifest,
      tsConfigPath: deps.options.tsConfigPath,
      emitOnError: deps.options.emitOnError,
    });
  }

  getProgram(): ts.Program {
    if (this.program && this.deps.session.isUsable) return this.program;
    const program = createTsProgram({
      rootDir: this.deps.settings.rootDir,
      files: [...this.deps.getTsFiles()],
      tsConfigPath: this.deps.options.tsConfigPath,
      session: this.deps.session,
    });
    this.setProgram(program);
    return program;
  }

  /** `null` when files changed since the program was made. */
  setProgram(program: ts.Program | null): void {
    this.program = program;
    if (program) {
      this.environment = typeEnvironment(program, this.deps.settings);
    }
  }

  /** Whether a source doesn't parse, which makes its types guesses. */
  isBroken(): boolean {
    return hasSyntaxErrors(this.getProgram());
  }

  /**
   * The change of `filePath` is being dealt with, starting with whether it
   * still is the same script. Only the text it has now may be converted.
   */
  note(filePath: string): void {
    this.noted.set(filePath, tryReadTextFile(filePath));
  }

  /**
   * Whether the program has a newer text of `filePath` than was noted: it
   * changed, but the event for that is still to come. After a swap of two
   * files a conversion would give the output of one to the other.
   */
  private isAhead(filePath: string): boolean {
    const text = this.getProgram().getSourceFile(filePath)?.text;
    const noted = this.noted.get(filePath);
    if (text === undefined || text === noted) return false;
    // Nothing changed: TypeScript only reads bytes that are no text otherwise.
    if (noted !== undefined && tryReadTextFile(filePath) === noted) {
      return false;
    }
    this.deps.onUnnoted(filePath);
    return true;
  }

  /** Keep only these sources from being converted, for the reason given. */
  hold(held: ReadonlyMap<string, string | null>): void {
    for (const file of this.held.keys()) {
      if (!held.has(file)) this.blocked.delete(file);
    }
    for (const [file, reason] of held) {
      if (reason === null || this.held.get(file) === reason) continue;
      const diagnostics: TransformDiagnostic[] = [
        { message: reason, severity: 'error', file, line: 1, column: 1 },
      ];
      const gdPath = this.emitter.gdPath(file);
      this.blocked.set(file, { status: 'refused', gdPath, diagnostics });
      this.deps.onDiagnostics(diagnostics);
    }
    this.held = held;
  }

  heldFiles(): Iterable<string> {
    return this.held.keys();
  }

  forget(filePath: string): void {
    this.blocked.delete(filePath);
    this.convertedIn.delete(filePath);
    this.noted.delete(filePath);
  }

  blockedDiagnostics(): Map<string, TransformDiagnostic[]> {
    return new Map(
      [...this.blocked].map(([file, result]) => [file, result.diagnostics]),
    );
  }

  /** Try again to write what was locked or not ours; it may be over by now. */
  retryRefused(onWritten: (result: EmitResult, file: string) => void): void {
    for (const [file, { status }] of [...this.blocked]) {
      if (status !== 'refused') continue;
      const result = this.convert(file, true);
      if (result.status === 'written') onWritten(result, file);
    }
  }

  /** Convert a saved file. `null` when its output is current already. */
  convertChanged(filePath: string): EmitResult | null {
    if (this.isAhead(filePath)) return null;
    const isFresh = this.emitter.isFresh(filePath, this.environment);
    if (isFresh) this.convertedIn.set(filePath, this.environment);
    // Among guessed types, what didn't change itself keeps its output.
    if (isFresh || (this.isBroken() && this.emitter.isUntouched(filePath))) {
      this.blocked.delete(filePath);
      return null;
    }
    return this.convert(filePath);
  }

  /** `isQuiet`: only a changed outcome is worth a message. */
  convert(filePath: string, isQuiet = false): EmitResult {
    // Gone already: the event for that is still on its way.
    if (
      this.held.has(filePath) ||
      !existsSync(filePath) ||
      this.isAhead(filePath)
    ) {
      return (
        this.blocked.get(filePath) ?? {
          status: 'rejected',
          gdPath: this.emitter.gdPath(filePath),
          diagnostics: [],
        }
      );
    }
    const wasBlocked = this.blocked.has(filePath);
    const result = this.emitter.emitWithRestart(filePath, () => ({
      program: this.getProgram(),
      environment: this.environment,
    }));
    this.convertedIn.set(filePath, this.environment);
    const isBlocked =
      result.status === 'rejected' || result.status === 'refused';
    if (isBlocked) this.blocked.set(filePath, result);
    else this.blocked.delete(filePath);

    if (!isQuiet || result.status === 'written' || isBlocked !== wasBlocked) {
      this.deps.onDiagnostics(result.diagnostics);
    }
    if (result.note) this.deps.onNote(filePath, result.note);
    if (result.status === 'written') {
      this.deps.onWritten(filePath, result.gdPath);
    }
    return result;
  }

  /**
   * Reconvert the files that didn't change themselves but were converted
   * among other types. In slices, so a save meanwhile isn't kept waiting: it
   * ends this run and starts one over the files still outdated then.
   * Returns how many it converted.
   */
  async refreshOutdated(
    isCancelled: () => boolean,
    onUpdated: (result: EmitResult, filePath: string) => void,
  ): Promise<number> {
    const outdated = [...this.deps.getTsFiles()].filter(
      (file) => this.convertedIn.get(file) !== this.environment,
    );
    let converted = 0;
    let sliceStart = performance.now();
    for (const file of outdated) {
      if (performance.now() - sliceStart > REFRESH_SLICE_MS) {
        await new Promise((done) => setImmediate(done));
        sliceStart = performance.now();
        // `program` is gone when a change waits for its flush.
        if (isCancelled() || !this.program) break;
      }
      const result = this.convert(file, true);
      converted++;
      if (result.status === 'written') onUpdated(result, file);
    }
    return converted;
  }
}
