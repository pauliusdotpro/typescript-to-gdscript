import { existsSync } from 'fs';
import type { ProjectCache } from '../cache/index.ts';
import type { GdLayout } from '../config/gd-paths.ts';
import type { OutputManifest } from '../output/manifest.ts';
import { reconcileOutputs, type ReconcileResult } from '../output/reconcile.ts';
import { pathKey } from '../utils/path-key.ts';
import { RENAME_WINDOW_MS } from './constants.ts';
import type { WatcherOptions } from './types.ts';

export interface SourceTrackerDeps {
  options: WatcherOptions;
  layout: GdLayout;
  cache: ProjectCache;
  manifest: OutputManifest;
}

/** The scripts `watch` converts, and what happened to them lately. */
export class SourceTracker {
  private readonly deps: SourceTrackerDeps;
  /** By `pathKey`: a rename that only changes case is no second file. */
  private readonly paths = new Map<string, string>();
  readonly files = new Set<string>();
  /** When each was last changed or removed, and when it first appeared. */
  private readonly changedAt = new Map<string, number>();
  private readonly addedAt = new Map<string, number>();
  /** A removal, or something left for later, is still to be dealt with. */
  private isWaiting = false;
  /** A file came or went, so another one may be gone. */
  private mayMissFiles = false;

  constructor(deps: SourceTrackerDeps) {
    this.deps = deps;
  }

  /**
   * The file is there. Returns the path it had before, if only the case of
   * that changed: Windows reports the new one and says nothing of the old.
   */
  add(file: string, isInitial: boolean): string | undefined {
    const key = pathKey(file);
    const known = this.paths.get(key);
    if (!isInitial) {
      this.changedAt.set(key, Date.now());
      if (known === undefined) this.addedAt.set(key, Date.now());
    }
    if (known === file) return undefined;
    if (known !== undefined) this.files.delete(known);
    this.mayMissFiles = true;
    this.paths.set(key, file);
    this.files.add(file);
    return known;
  }

  remove(file: string): void {
    const key = pathKey(file);
    const known = this.paths.get(key);
    if (known !== undefined) this.files.delete(known);
    this.paths.delete(key);
    this.addedAt.delete(key);
    this.changedAt.set(key, Date.now());
    this.isWaiting = true;
    this.mayMissFiles = true;
  }

  /** Forget the files whose removal wasn't reported yet, and return them. */
  removeMissing(): string[] {
    if (!this.mayMissFiles) return [];
    this.mayMissFiles = false;
    const missing = [...this.files].filter((file) => !existsSync(file));
    for (const file of missing) this.remove(file);
    return missing;
  }

  /**
   * Make the outputs follow their scripts; see `reconcileOutputs`. `changed`
   * are the sources that changed, `undefined` for a start from scratch.
   */
  reconcile(changed?: ReadonlySet<string>): ReconcileResult | undefined {
    if (changed?.size === 0 && !this.isWaiting) return undefined;
    const { options, layout, cache, manifest } = this.deps;
    const isWithin = (times: Map<string, number>, file: string): boolean =>
      Date.now() - (times.get(pathKey(file)) ?? 0) < RENAME_WINDOW_MS;
    const result = reconcileOutputs({
      manifest,
      cache,
      layout,
      rootDir: options.rootDir,
      projectRoot: options.projectRoot ?? options.rootDir,
      typingsDir: options.typingsDir,
      sources: [...this.files],
      changed,
      isNew: (file) => isWithin(this.addedAt, file),
      isRecent: (file) => isWithin(this.changedAt, file),
      isConfiguredLayout: options.isConfiguredLayout && changed === undefined,
    });
    this.isWaiting = result.waiting;
    // Taken: it can't be the new place of yet another script.
    for (const file of result.moved) this.addedAt.delete(pathKey(file));
    for (const times of [this.changedAt, this.addedAt]) {
      for (const [key, time] of times) {
        if (Date.now() - time >= RENAME_WINDOW_MS) times.delete(key);
      }
    }
    return result;
  }
}
