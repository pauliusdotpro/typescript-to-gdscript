/**
 * Project-level cache for TS→GD conversion, addon GD→TS, and typings generation.
 * All data lives in a single cache.json manifest — entries are atomic (written
 * together, deleted together). Source maps and diagnostics are stored inline.
 */

import { readFileSync, existsSync } from 'fs';
import {
  hashContent,
  hashFile,
  stripSourceMapContent,
  type CachedDiagnostic,
} from './manifest.ts';
import { ManifestStore } from './store.ts';

export {
  cacheVersion,
  hashContent,
  hashFile,
  isEmptyManifest,
  type CachedDiagnostic,
} from './manifest.ts';
export type { ProjectCacheOptions } from './watch.ts';

export class ProjectCache extends ManifestStore {
  // ── TS→GD ─────────────────────────────────────────────────

  /**
   * Check if a TS→GD conversion is still fresh: both files are as recorded
   * and, when `env` is given, it was made in that type environment. Without
   * `env` the answer says nothing about types from other files.
   */
  isTsToGdFresh(tsPath: string, gdPath: string, env?: string): boolean {
    const key = this.normKey(tsPath);
    const entry = this.data.tsToGd[key];
    if (!entry) return false;
    if (env !== undefined && entry.env !== env) return false;
    try {
      return (
        hashFile(tsPath) === entry.tsHash && hashFile(gdPath) === entry.gdHash
      );
    } catch {
      return false;
    }
  }

  /**
   * Update a TS→GD cache entry (atomic at the entry level). `tsContent` and
   * `gdContent` say what was converted and what came out, when that isn't, or
   * may not be, what the two files hold by now.
   */
  updateTsToGd(
    tsPath: string,
    gdPath: string,
    sourceMap: string,
    diagnostics: CachedDiagnostic[],
    options?: {
      /** In-memory content that was converted. Defaults to reading `tsPath`. */
      tsContent?: string | Buffer;
      /** The output. Defaults to reading `gdPath`. */
      gdContent?: string | Buffer;
      /** `typeEnvironment` key the conversion ran in. */
      env?: string;
    },
  ): void {
    const key = this.normKey(tsPath);
    const previous = this.data.tsToGd[key];

    const tsHash =
      options?.tsContent !== undefined
        ? hashContent(options.tsContent)
        : hashFile(tsPath);

    const gdHash =
      options?.gdContent !== undefined
        ? hashContent(options.gdContent)
        : hashFile(gdPath);

    // The same input gave the same output, so what an earlier entry says
    // about its environment still holds.
    const env =
      options?.env ??
      (previous?.tsHash === tsHash && previous.gdHash === gdHash
        ? previous.env
        : undefined);

    this.markChanged('tsToGd', key);
    delete this.data.knownOutputs?.[key];
    this.data.tsToGd[key] = {
      tsHash,
      gdHash,
      diagnostics,
      sourceMap: stripSourceMapContent(sourceMap),
      ...(env !== undefined ? { env } : {}),
    };
  }

  /** Forget a `.ts` that is gone. */
  removeTsToGd(tsPath: string): void {
    const key = this.normKey(tsPath);
    delete this.data.knownOutputs?.[key];
    if (!this.data.tsToGd[key]) return;
    delete this.data.tsToGd[key];
    this.markChanged('tsToGd', key);
  }

  /** `.ts` path and `gdHash` of each output this or an older version made. */
  knownOutputs(): Array<{ tsPath: string; gdHash: string }> {
    const hashes = { ...this.data.knownOutputs };
    for (const [key, entry] of Object.entries(this.data.tsToGd)) {
      hashes[key] = entry.gdHash;
    }
    return Object.entries(hashes).map(([tsPath, gdHash]) => ({
      tsPath,
      gdHash,
    }));
  }

  /**
   * Whether `content` is what a conversion of `tsPath` gave. The hash covers
   * raw bytes and Git may have changed the line endings since, so both count.
   */
  isKnownOutput(tsPath: string, content: string): boolean {
    const key = this.normKey(tsPath);
    const hash = this.data.tsToGd[key]?.gdHash ?? this.data.knownOutputs?.[key];
    return (
      hash !== undefined &&
      (hash === hashContent(content) ||
        hash === hashContent(content.replace(/\r\n/g, '\n')))
    );
  }

  /** Read the cached source map for a TS file. */
  getSourceMap(tsPath: string): string | undefined {
    const entry = this.data.tsToGd[this.normKey(tsPath)];
    return entry?.sourceMap;
  }

  /**
   * Whether `gdPath` holds the output the entry's source map belongs to,
   * whatever happened to the `.ts` since. Git may have changed the line
   * endings on checkout, which leaves the positions as they are.
   */
  matchesGdOutput(tsPath: string, gdPath: string): boolean {
    const entry = this.data.tsToGd[this.normKey(tsPath)];
    if (!entry || !existsSync(gdPath)) return false;
    const text = readFileSync(gdPath, 'utf-8');
    return [text, text.replace(/\r\n/g, '\n')].some(
      (content) => hashContent(content) === entry.gdHash,
    );
  }

  /** Read cached diagnostics for a TS file. */
  getDiagnostics(tsPath: string): CachedDiagnostic[] | undefined {
    return this.data.tsToGd[this.normKey(tsPath)]?.diagnostics;
  }

  // ── Addons (GD→TS) ────────────────────────────────────────

  /** Check if an addon file conversion is fresh (gd, declaration, .gd.d.ts hashes match). */
  isAddonFresh(gdPath: string, declPath: string, dtsPath: string): boolean {
    const key = this.normKey(gdPath);
    const entry = this.data.addons[key];
    if (!entry) return false;
    const matches = (path: string, hash: string | null): boolean =>
      hash === null
        ? !existsSync(path)
        : existsSync(path) && hashFile(path) === hash;
    try {
      return (
        hashFile(gdPath) === entry.gdHash &&
        matches(declPath, entry.declHash) &&
        matches(dtsPath, entry.dtsHash)
      );
    } catch {
      return false;
    }
  }

  /**
   * Whether the cache holds addon entries for `.gd` files outside
   * `current` — i.e. an addon was removed or excluded since the last run.
   * Addon freshness is all-or-nothing because one addon's types can depend
   * on another's, and a removal changes that resolution exactly as an
   * addition does; per-file hashes of the survivors can't see it.
   */
  hasAddonEntriesOutside(current: Iterable<string>): boolean {
    const keys = new Set([...current].map((p) => this.normKey(p)));
    return Object.keys(this.data.addons).some((key) => !keys.has(key));
  }

  /** Update addon cache entry after full pipeline (convert + ts-helpers + declaration emit). */
  updateAddon(
    gdPath: string,
    declPath: string | null,
    dtsPath: string | null,
    diagnostics: CachedDiagnostic[] = [],
  ): void {
    const key = this.normKey(gdPath);
    this.markChanged('addons', key);
    this.data.addons[key] = {
      gdHash: hashFile(gdPath),
      declHash: declPath === null ? null : hashFile(declPath),
      dtsHash: dtsPath === null ? null : hashFile(dtsPath),
      ...(diagnostics.length > 0 ? { diagnostics } : {}),
    };
  }

  /** Warnings recorded for an addon script by the run that produced its cached output. */
  getAddonDiagnostics(gdPath: string): CachedDiagnostic[] {
    return this.data.addons[this.normKey(gdPath)]?.diagnostics ?? [];
  }

  // ── Typings ────────────────────────────────────────────────

  /** Check if typings for a source file are fresh. */
  isTypingsFresh(sourcePath: string, dtsPath: string): boolean {
    const key = this.normKey(sourcePath);
    const entry = this.data.typings[key];
    if (!entry) return false;
    try {
      return (
        hashFile(sourcePath) === entry.sourceHash &&
        existsSync(dtsPath) &&
        hashFile(dtsPath) === entry.dtsHash
      );
    } catch {
      return false;
    }
  }

  /** Update typings cache entry. */
  updateTypings(sourcePath: string, dtsPath: string): void {
    const key = this.normKey(sourcePath);
    this.markChanged('typings', key);
    this.data.typings[key] = {
      sourceHash: hashFile(sourcePath),
      dtsHash: hashFile(dtsPath),
    };
  }

  /** Invalidate typings entry when source changes (removes dtsHash). */
  invalidateTypings(sourcePath: string): void {
    const key = this.normKey(sourcePath);
    this.markChanged('typings', key);
    delete this.data.typings[key];
  }

  // ── Stale cleanup ─────────────────────────────────────────

  /**
   * Remove cache entries for files that no longer exist in the project.
   * Pass undefined to skip a section (e.g. convert only knows about TS files).
   */
  cleanStale(
    currentTsFiles?: Set<string>,
    currentAddonFiles?: Set<string>,
    currentTypingSources?: Set<string>,
  ): void {
    if (currentTsFiles) {
      for (const key of Object.keys(this.data.knownOutputs ?? {})) {
        if (!currentTsFiles.has(key)) delete this.data.knownOutputs![key];
      }
      for (const key of Object.keys(this.data.tsToGd)) {
        if (!currentTsFiles.has(key)) {
          this.markChanged('tsToGd', key);
          delete this.data.tsToGd[key];
        }
      }
    }
    if (currentAddonFiles) {
      for (const key of Object.keys(this.data.addons)) {
        if (!currentAddonFiles.has(key)) {
          this.markChanged('addons', key);
          delete this.data.addons[key];
        }
      }
    }
    if (currentTypingSources) {
      for (const key of Object.keys(this.data.typings)) {
        if (!currentTypingSources.has(key)) {
          this.markChanged('typings', key);
          delete this.data.typings[key];
        }
      }
    }
  }
}
