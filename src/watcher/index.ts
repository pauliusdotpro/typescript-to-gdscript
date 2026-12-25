import { watch, type FSWatcher } from 'chokidar';
import { existsSync } from 'fs';
import { resolve, relative, join } from 'path';
import { tmpdir } from 'os';
import { createHash } from 'crypto';
import { ProgramSession } from '../parser/typescript/program-session.ts';
import { shouldIgnore } from '../config/index.ts';
import type { GdLayout } from '../config/gd-paths.ts';
import { ProjectCache } from '../cache/index.ts';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import type { EmitResult } from '../output/emit-file.ts';
import { OutputManifest } from '../output/manifest.ts';
import { adoptKnownOutputs } from '../output/adopt.ts';
import type { ConversionSettings } from '../output/type-environment.ts';
import { describeFileError } from '../output/write-file.ts';
import { TypeScriptStopped } from '../typescript/index.ts';
import { isInside } from '../utils/path-key.ts';
import { onCaseChange } from './case-changes.ts';
import { CheckRunner } from './check.ts';
import { WatchConversion } from './conversion.ts';
import { GodotQueue } from './godot-queue.ts';
import { normPath } from './heal.ts';
import { describeScan, logDiagnostics, logMessage } from './log.ts';
import { ConfigWatch } from './config-watch.ts';
import { OutputGuard } from './output-guard.ts';
import { SourceTracker } from './sources.ts';
import { TypingsUpdater } from './typings.ts';
import type { WatcherOptions } from './types.ts';
import { UpdateQueue, type Batch } from './update-queue.ts';
import {
  CHECK_DEBOUNCE_MS,
  isSource,
  isUnwatched,
  RENAME_WINDOW_MS,
} from './constants.ts';

export type { WatcherOptions } from './types.ts';

export class Watcher {
  private options: WatcherOptions;
  private fsWatcher: FSWatcher | null = null;
  private cache: ProjectCache;
  private sources: SourceTracker;
  private configs: ConfigWatch;
  private tsDir: string;
  private layout: GdLayout;
  private initialScanDone = false;
  /** No update got through yet, so everything still has to be looked at. */
  private isFirstUpdate = true;

  // ── Conversion state ──────────────────────────────────────
  private session = new ProgramSession();
  private conversion: WatchConversion;
  private manifest: OutputManifest;
  private typings: TypingsUpdater;
  private godotQueue: GodotQueue | null = null;
  private outputGuard: OutputGuard;

  // ── Conversion queue ──────────────────────────────────────
  private queue: UpdateQueue;
  /** Counts up to cancel a refresh of dependents that is under way. */
  private refreshId = 0;
  private refreshing: Promise<void> | null = null;

  // ── Debounced full-project check + self-heal ──────────────
  private checkDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private checkRunner: CheckRunner;

  // ── Initial scan counters ─────────────────────────────────
  private initial = { converted: 0, skipped: 0, errors: 0 };

  private cacheDir: string;

  constructor(options: WatcherOptions) {
    this.options = options;
    this.tsDir = options.tsDir ?? options.rootDir;
    const gdDir = options.gdDir ?? options.outputDir ?? this.tsDir;
    const projectRoot = options.projectRoot ?? options.rootDir;
    this.layout = { tsDir: this.tsDir, gdDir, gdSubdir: options.gdSubdir };
    const settings: ConversionSettings = {
      rootDir: this.tsDir,
      ...this.layout,
      projectRoot,
      lib: options.lib,
      externalPackages: options.externalPackages,
    };
    this.cacheDir =
      options.cacheDir ??
      join(
        tmpdir(),
        `tstogd-cache-${createHash('sha256').update(resolve(options.rootDir)).digest('hex').slice(0, 16)}`,
      );
    // `watch: true` keeps the manifest in sync with writes from a `convert`
    // beside this process. Without it, both sides hold independent in-memory
    // snapshots and their views of the cache drift.
    this.cache = new ProjectCache(this.cacheDir, { watch: true });
    this.manifest = new OutputManifest(gdDir);
    this.queue = new UpdateQueue(
      (batch) => this.processBatch(batch),
      (reason) =>
        this.log(
          options.rootDir,
          `Update failed, trying again until it works: ${reason}`,
          'error',
        ),
    );
    this.sources = new SourceTracker({
      options,
      layout: this.layout,
      cache: this.cache,
      manifest: this.manifest,
    });
    this.conversion = new WatchConversion({
      options,
      settings,
      layout: this.layout,
      cache: this.cache,
      manifest: this.manifest,
      session: this.session,
      getTsFiles: () => this.sources.files,
      onDiagnostics: (diagnostics) => this.logDiagnostics(diagnostics),
      onUnnoted: (file) => {
        this.queue.add('ts', file);
        this.queue.schedule();
      },
      onNote: (file, message) => this.log(file, message, 'info'),
      onWritten: (tsPath, gdPath) =>
        this.godotQueue?.add(gdPath, tsPath, this.cache.getSourceMap(tsPath)),
    });
    const log = (file: string, message: string, severity: string): void =>
      this.log(file, message, severity);
    this.configs = new ConfigWatch(options, log);
    this.outputGuard = new OutputGuard({
      manifest: this.manifest,
      isConverted: (tsPath) => this.sources.files.has(tsPath),
      convert: (tsPath) => this.conversion.convert(tsPath, true),
      onChecked: () => {
        this.saveState();
        this.scheduleCheck();
      },
      onError: (reason) =>
        log(gdDir, `Checking the output failed: ${reason}`, 'warning'),
    });
    this.typings = new TypingsUpdater({
      options,
      layout: this.layout,
      cache: this.cache,
      session: this.session,
      log,
      debugLog: (message) => this.debugLog(message),
    });
    // The project check covers every script in one Godot run. Only without
    // it do the written files get a check of their own.
    if (options.godotPath && options.noCheck) {
      this.godotQueue = new GodotQueue({
        projectRoot,
        gdDir,
        godotPath: options.godotPath,
        report: (diagnostics) => this.logDiagnostics(diagnostics),
        onError: (err) =>
          log(
            projectRoot,
            `Godot validation failed: ${err.message}`,
            'warning',
          ),
      });
    }

    this.checkRunner = new CheckRunner({
      ...this.layout,
      projectRoot,
      lib: options.lib,
      externalPackages: options.externalPackages,
      tsConfigPath: options.tsConfigPath,
      godotPath: options.godotPath,
      debug: options.debug,
      cache: this.cache,
      getTsFiles: () => this.sources.files,
      getBlocked: () => this.conversion.blockedDiagnostics(),
      getProgram: () => this.conversion.getProgram(),
      canHeal: () => !this.conversion.isBroken(),
      emit: (file) => this.conversion.convert(resolve(file), true),
      requestRecheck: () => this.scheduleCheck(),
      log,
      debugLog: (message) => this.debugLog(message),
    });
  }

  start(): void {
    // Chokidar v4 does not support glob patterns — watch directories and filter via ignored.
    const watchedDirs =
      this.tsDir === this.options.rootDir
        ? [this.options.rootDir]
        : [this.tsDir, this.options.rootDir];
    const { gdDir } = this.layout;
    const { typingsDir } = this.options;

    this.fsWatcher = watch(watchedDirs, {
      ignored: (path, stats) =>
        !this.configs.has(path) &&
        isUnwatched(path, stats?.isFile() ?? false, typingsDir, gdDir),
      persistent: true,
      ignoreInitial: false,
    });
    this.fsWatcher.add(
      this.configs
        .files()
        .filter((file) => !watchedDirs.some((dir) => isInside(file, dir))),
    );

    this.fsWatcher
      .on('add', (path) => this.handleFile(resolve(path)))
      .on('change', (path) => this.handleFile(resolve(path)))
      .on('unlink', (path) => this.handleRemove(resolve(path)))
      // Without a listener an unreadable folder would end the process.
      .on('error', (err) =>
        this.log(
          this.options.rootDir,
          `File watching: ${err instanceof Error ? err.message : String(err)}`,
          'warning',
        ),
      )
      .on('ready', () => this.finishInitialScan());
    onCaseChange(this.fsWatcher, this.tsDir, this.sources.files, (file) =>
      this.handleFile(file),
    );
  }

  private finishInitialScan(): void {
    // Before marking the scan as done, so the counters are tracked correctly.
    this.queue.start();
    this.initialScanDone = true;
    // Clean stale cache entries now that all files have been scanned
    this.cache.cleanStale(new Set([...this.sources.files].map(normPath)));
    this.saveState();
    console.log(
      this.isFirstUpdate
        ? 'Initial scan failed. Watching for changes...'
        : `Initial scan complete: ${describeScan(this.initial)}. Watching for changes...`,
    );
  }

  async stop(): Promise<void> {
    this.queue.stop();
    this.outputGuard.stop();
    this.refreshId++;
    await this.refreshing;
    if (this.checkDebounceTimer) clearTimeout(this.checkDebounceTimer);
    // Ends an in-flight check, and waits while it writes files.
    await this.checkRunner.dispose();
    await this.godotQueue?.stop();
    await this.fsWatcher?.close();
    this.session.dispose();
    this.saveState();
    await this.cache.close();
    console.log('Watcher stopped.');
  }

  // ── Event handlers ────────────────────────────────────────

  private handleFile(filePath: string): void {
    if (this.configs.has(filePath)) return this.handleConfig(filePath);
    if (this.isIgnored(filePath)) return;
    if (filePath.endsWith('.gd')) {
      // The initial scan compares every output itself.
      if (this.initialScanDone) this.outputGuard.noteChange(filePath);
      return;
    }
    if (this.isSource(filePath)) {
      const before = this.sources.add(filePath, !this.initialScanDone);
      if (before !== undefined) this.noteRemoved(before);
      this.queue.add('ts', filePath);
    } else if (!filePath.endsWith('.ts')) {
      this.queue.add('other', filePath);
    }
    this.conversion.setProgram(null);
    this.queue.schedule();
  }

  private handleRemove(filePath: string): void {
    if (this.configs.has(filePath)) return this.handleConfig(filePath);
    if (this.isIgnored(filePath) || filePath.endsWith('.gd')) return;
    // Written anew meanwhile, or there under a name in another case. Either
    // comes with an event of its own.
    if (existsSync(filePath)) return;
    if (this.isSource(filePath)) this.sources.remove(filePath);
    this.noteRemoved(filePath);
    this.conversion.setProgram(null);
    this.queue.schedule();
  }

  private noteRemoved(filePath: string): void {
    this.queue.remove(filePath);
    this.conversion.forget(filePath);
  }

  /** The program is made from tsconfig.json, so a change can affect it all. */
  private handleConfig(filePath: string): void {
    if (!this.initialScanDone || !this.configs.noteChange(filePath)) return;
    this.conversion.setProgram(null);
    this.queue.schedule();
  }

  /**
   * A script to convert. Any other `.ts` — a declaration file, or one outside
   * `tsDir`, which has no place in `gdDir` — only counts for its types.
   */
  private isSource(filePath: string): boolean {
    return isSource(filePath) && isInside(filePath, this.tsDir);
  }

  private isIgnored(filePath: string): boolean {
    const { rootDir, ignore = [] } = this.options;
    return shouldIgnore(filePath, rootDir, ignore);
  }

  // ── Updates ───────────────────────────────────────────────

  private processBatch(batch: Batch): void {
    // Everything below depends on these two.
    this.configs.check();
    this.manifest.refresh();
    if (this.isFirstUpdate) {
      adoptKnownOutputs(this.manifest, this.cache, this.layout);
    }
    this.followSources(batch);

    // The typings of all changed files first: conversion reads types from them,
    // and a program built earlier (by a check) holds the old declarations.
    this.conversion.setProgram(
      this.typings.update(
        [...batch.ts, ...batch.other],
        [...batch.removed],
        [...this.sources.files],
      ),
    );

    if (this.sources.files.size > 0) {
      for (const file of batch.ts) this.convertChanged(file);
      this.conversion.retryRefused((result, file) =>
        this.logConverted(result, file),
      );
      // With a half-typed file in the program the others keep their output
      // until it parses again.
      if (!this.conversion.isBroken()) this.refreshDependents();
    }
    this.saveState();
    this.isFirstUpdate = false;
    // Even when nothing needed a conversion (warm-cache initial scan) the
    // user wants to see the project-wide error state.
    if (!this.refreshing) this.scheduleCheck();
  }

  /**
   * Move or remove the `.gd` of sources that were renamed or deleted, and add
   * to `batch` what that affects.
   */
  private followSources(batch: Batch): void {
    // A rename arrives as a new file first, and the old one 0.1 s later.
    for (const file of this.sources.removeMissing()) {
      batch.ts.delete(file);
      batch.removed.add(file);
      this.conversion.forget(file);
    }
    for (const file of this.conversion.heldFiles()) {
      if (this.sources.files.has(file)) batch.ts.add(file);
    }
    for (const file of batch.ts) this.conversion.note(file);
    const result = this.sources.reconcile(
      this.isFirstUpdate ? undefined : batch.ts,
    );
    if (!result) return;
    for (const { file, message, severity } of result.messages) {
      this.log(file, message, severity);
    }
    for (const file of result.moved) {
      if (!batch.ts.has(file)) this.conversion.note(file);
      batch.ts.add(file);
    }
    this.conversion.hold(result.held);
    for (const file of result.held.keys()) batch.ts.delete(file);
    if (result.waiting) this.queue.scheduleLater(RENAME_WINDOW_MS);
  }

  // ── Conversion ────────────────────────────────────────────

  private convertChanged(filePath: string): void {
    const result = this.conversion.convertChanged(filePath);
    if (!result) {
      if (!this.initialScanDone) this.initial.skipped++;
      this.log(filePath, 'Unchanged (cached)', 'debug');
      return;
    }
    // This file's diagnostics may legitimately change this cycle (it was
    // edited) — exclude it from the heal pass's suspect detection.
    this.checkRunner.noteConverted(filePath);
    const isWritten =
      result.status === 'written' || result.status === 'unchanged';
    if (!this.initialScanDone) {
      if (isWritten) this.initial.converted++;
      else this.initial.errors++;
    }
    if (isWritten) this.logConverted(result, filePath);
  }

  private logConverted({ gdPath }: EmitResult, filePath: string): void {
    this.log(filePath, `Converted -> ${this.show(gdPath)}`, 'info');
  }

  /** Bring every output up to date with the current types, then check. */
  private refreshDependents(): void {
    const id = ++this.refreshId;
    this.refreshing = this.conversion
      .refreshOutdated(
        () => id !== this.refreshId,
        ({ gdPath }, file) =>
          this.log(
            file,
            `Updated -> ${this.show(gdPath)} (types it uses changed)`,
            'info',
          ),
      )
      .then((converted) => {
        if (converted > 0) this.saveState();
      })
      .catch((err: Error) => {
        this.log(
          this.options.rootDir,
          `Update failed: ${err.message}`,
          'error',
        );
        // The next update takes up what is still outdated.
        if (err instanceof TypeScriptStopped) this.queue.schedule();
      })
      .finally(() => {
        if (id !== this.refreshId) return;
        this.refreshing = null;
        this.scheduleCheck();
      });
  }

  private saveState(): void {
    for (const [path, state] of [
      [this.manifest.path, this.manifest],
      [this.cacheDir, this.cache],
    ] as const) {
      try {
        state.save();
      } catch (err) {
        this.log(
          path,
          `Couldn't save it: ${describeFileError(err)}`,
          'warning',
        );
      }
    }
  }

  // ── Check ─────────────────────────────────────────────────

  private scheduleCheck(): void {
    if (this.options.noCheck) return;
    if (this.checkDebounceTimer) clearTimeout(this.checkDebounceTimer);
    this.debugLog(
      `Scheduling diagnostic check (${CHECK_DEBOUNCE_MS}ms debounce)`,
    );
    this.checkDebounceTimer = setTimeout(
      () => this.runCheck(),
      CHECK_DEBOUNCE_MS,
    );
  }

  private runCheck(): void {
    this.checkDebounceTimer = null;
    // Outdated output is being replaced; the refresh schedules a check itself.
    if (this.refreshing) return;
    this.checkRunner.run();
  }

  // ── Logging ───────────────────────────────────────────────

  private show(path: string): string {
    return relative(this.options.rootDir, path) || path;
  }

  private debugLog(message: string): void {
    if (this.options.debug) {
      console.log(message);
    }
  }

  private logDiagnostics(diagnostics: TransformDiagnostic[]): void {
    logDiagnostics(this.options, diagnostics);
  }

  private log(file: string, message: string, severity: string): void {
    logMessage(this.options, file, message, severity);
  }
}
