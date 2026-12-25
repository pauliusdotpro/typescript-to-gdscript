/**
 * The cache manifest (`cache.json`): its shape, and the hashes it holds.
 */

import { readFileSync, readdirSync, rmSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';
import type { DiagnosticSeverity } from '../converter/common/index.ts';
import { getBuildId } from '../utils/build-id.ts';
import { getPackageVersion } from '../utils/package-version.ts';

/**
 * What the entries are valid for. The package version alone isn't enough: two
 * builds of the same one can convert differently.
 */
export function cacheVersion(): string {
  return `${getPackageVersion()}+${getBuildId()}`;
}

// ─── Types ──────────────────────────────────────────────────

export interface CachedDiagnostic {
  message: string;
  severity: DiagnosticSeverity;
  file: string;
  line: number;
  column: number;
}

export interface TsToGdEntry {
  tsHash: string;
  gdHash: string;
  diagnostics: CachedDiagnostic[];
  /** Source map JSON (without sourcesContent to save space). */
  sourceMap: string;
  /**
   * `typeEnvironment` key the output was made in. Absent when the writer
   * didn't say; such an entry never counts as fresh for a
   * caller that asks for an environment.
   */
  env?: string;
}

interface AddonEntry {
  gdHash: string;
  /**
   * Hash of the emitted `<name>.d.ts`. The converted `.ts` it used to
   * track never reaches the typings tree any more — it lives and dies in
   * a temp dir — so the declaration is what freshness is measured against.
   *
   * `null` for both hashes records that no declaration was written for the
   * script (an error in its own code blocks it) and that the `.gd.d.ts` was
   * withheld with it. Fresh then means both files are still absent.
   */
  declHash: string | null;
  dtsHash: string | null;
  /**
   * Warnings the run reported for this addon script, replayed on a cache
   * hit. A third-party addon's warning never goes away, and it must not
   * vanish from the output just because the result was cached. Optional:
   * absent means none.
   */
  diagnostics?: CachedDiagnostic[];
}

interface TypingsEntry {
  sourceHash: string;
  dtsHash: string;
}

export interface CacheManifest {
  version: string;
  /** Which instance saved the file; see `isOwnWrite`. */
  writer?: string;
  /**
   * `.ts` path to `gdHash`, kept from the entries of another package version.
   * They prove which `.gd` files that version wrote (`src/output/`).
   */
  knownOutputs?: Record<string, string>;
  tsToGd: Record<string, TsToGdEntry>;
  addons: Record<string, AddonEntry>;
  typings: Record<string, TypingsEntry>;
}

/** A manifest with every section empty, stamped with the current version. */
export function emptyManifest(): CacheManifest {
  return { version: cacheVersion(), tsToGd: {}, addons: {}, typings: {} };
}

/**
 * True when a parsed manifest holds no entries in any section. The section
 * list is derived from `emptyManifest()` rather than spelled out, so a new
 * section is covered the moment it is added there. `clear-cache` calls this
 * on the manifest it reads back to confirm its work landed.
 */
export function isEmptyManifest(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const manifest = data as Record<string, unknown>;
  return Object.keys(emptyManifest())
    .filter((key) => key !== 'version')
    .every((key) => Object.keys((manifest[key] as object) ?? {}).length === 0);
}

const SECTIONS = ['tsToGd', 'addons', 'typings'] as const;
export type Section = (typeof SECTIONS)[number];

/** Whether a parsed `cache.json` is one this cache (any version) wrote. */
export function isCacheManifest(data: unknown): data is CacheManifest {
  const manifest = data as Partial<CacheManifest> | null;
  return (
    typeof manifest === 'object' &&
    manifest !== null &&
    typeof manifest.version === 'string' &&
    SECTIONS.some(
      (name) =>
        typeof manifest[name] === 'object' && !Array.isArray(manifest[name]),
    )
  );
}

/** The `.gd` copies versions up to 0.2.1 kept in `gd-output/`. */
export const OLD_COPY_NAME = /^[0-9a-f]{16}-.*\.gd$/;

// ─── Utilities ──────────────────────────────────────────────

/** Delete the regular files directly in `dir` whose name `matches`. */
export function removeFiles(
  dir: string,
  matches: (name: string) => boolean,
): void {
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !matches(entry.name)) continue;
      rmSync(join(dir, entry.name), { force: true });
    }
  } catch {
    /* no such folder, or a file in use: best-effort */
  }
}

/** MD5 hash of file content, hex-encoded, truncated to 16 chars. */
export function hashFile(filePath: string): string {
  const content = readFileSync(filePath);
  return createHash('md5').update(content).digest('hex').slice(0, 16);
}

/** MD5 hash of a string/Buffer, hex-encoded, truncated to 16 chars. */
export function hashContent(content: string | Buffer): string {
  return createHash('md5').update(content).digest('hex').slice(0, 16);
}

/** Strip `sourcesContent` from a source map JSON string to save cache space. */
export function stripSourceMapContent(sourceMapJson: string): string {
  try {
    const parsed = JSON.parse(sourceMapJson);
    delete parsed.sourcesContent;
    delete parsed._tsHash;
    delete parsed._gdHash;
    return JSON.stringify(parsed);
  } catch {
    return sourceMapJson;
  }
}
