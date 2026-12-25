import { extname } from 'path';
import { TSTOGD_MODULES_DIR } from '../external-packages/index.ts';
import { ASSET_EXTENSIONS } from '../typings/project-files.ts';
import { isInside } from '../utils/path-key.ts';

/** File extensions that trigger typings regeneration. */
const RESOURCE_EXTENSIONS = new Set(['.tscn', ...ASSET_EXTENSIONS]);

const WATCHED_EXTENSIONS = new Set(['.ts', ...RESOURCE_EXTENSIONS]);

export const DEBOUNCE_MS = 50;
export const CHECK_DEBOUNCE_MS = 1000;
/** How long a deleted `.ts` may turn out to have been renamed. */
export const RENAME_WINDOW_MS = 1000;
/** First and longest wait before a failed update is tried again. */
export const RETRY_MS = 1000;
export const MAX_RETRY_MS = 30_000;
/** Longest stretch of refreshing dependents before looking for new changes. */
export const REFRESH_SLICE_MS = 40;

/** A script source, not a declaration file. */
export function isSource(path: string): boolean {
  return path.endsWith('.ts') && !path.endsWith('.d.ts');
}

const UNWATCHED_FOLDERS = new Set([
  'node_modules',
  'addons',
  TSTOGD_MODULES_DIR,
  'dist',
]);

/** Folders and files the watcher takes no events from. */
export function isUnwatched(
  path: string,
  isFile: boolean,
  typingsDir: string | undefined,
  gdDir: string,
): boolean {
  const base = path.split(/[/\\]/).pop() ?? '';
  if (base.startsWith('.') || UNWATCHED_FOLDERS.has(base)) return true;
  if (!isFile) return false;
  // Generated declarations are this process's own output; hand-written
  // ones are types the scripts depend on.
  if (path.endsWith('.d.ts')) {
    return typingsDir !== undefined && isInside(path, typingsDir);
  }
  if (base === 'project.godot') return false;
  if (path.endsWith('.gd')) return !isInside(path, gdDir);
  return !WATCHED_EXTENSIONS.has(extname(base));
}
