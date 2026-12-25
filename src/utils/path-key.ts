import { realpathSync } from 'fs';
import { basename, dirname, resolve } from 'path';

/** Browsers have no `process`; the playground's paths are POSIX ones. */
const platform = (globalThis.process as NodeJS.Process | undefined)?.platform;

/**
 * Whether paths that differ only in case name the same file. True for the
 * default file systems of Windows and macOS.
 */
export const FOLDS_CASE = platform === 'win32' || platform === 'darwin';

/**
 * Comparison key for a filesystem path: absolute, forward slashes, and
 * lower-cased where paths are case-insensitive.
 */
export function pathKey(file: string): string {
  const normalized = resolve(file).replace(/\\/g, '/');
  return FOLDS_CASE ? normalized.toLowerCase() : normalized;
}

/**
 * `pathKey` of a directory with a trailing slash, so a `startsWith` test
 * means "inside" rather than "shares a prefix" — `/a/addons-extra` must
 * not count as being inside `/a/addons`.
 */
function dirKey(dir: string): string {
  return pathKey(dir).replace(/\/$/, '') + '/';
}

/** Whether `file` lies strictly inside `dir`. */
export function isInside(file: string, dir: string): boolean {
  return pathKey(file).startsWith(dirKey(dir));
}

/** `path` with links resolved, as far as it exists. */
export function realPath(path: string): string {
  const full = resolve(path);
  try {
    return realpathSync.native(full);
  } catch {
    const parent = dirname(full);
    return parent === full ? full : resolve(realPath(parent), basename(full));
  }
}

/** `isInside` after links and junctions: whether changing `file` changes `dir`. */
export function isReallyInside(file: string, dir: string): boolean {
  return isInside(realPath(file), realPath(dir));
}
