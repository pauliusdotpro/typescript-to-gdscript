/**
 * How paths are spelled on disk. Windows and macOS find `Player.gd` under any
 * case, so a rename that only changes case goes unnoticed there. An exported
 * game does not: its file system is case-sensitive on every platform.
 */

import { existsSync, readdirSync, renameSync } from 'fs';
import { join, relative } from 'path';
import { FOLDS_CASE, isInside } from '../utils/path-key.ts';
import { withFileRetry } from './write-file.ts';

function entryOnDisk(dir: string, name: string): string | undefined {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return undefined;
  }
  if (names.includes(name)) return name;
  const lower = name.toLowerCase();
  return names.find((entry) => entry.toLowerCase() === lower);
}

/** Looks up the case of paths on disk, reading each folder once. */
export class DiskCase {
  private readonly folders = new Map<string, Map<string, string>>();

  /**
   * `path` with everything below `base` as it is on disk. Parts that don't
   * exist, and `base` itself, stay as they are given.
   */
  spell(path: string, base: string): string {
    if (!FOLDS_CASE || !isInside(path, base)) return path;
    let spelled = base;
    for (const part of relative(base, path).split(/[\\/]/)) {
      spelled = join(
        spelled,
        this.names(spelled).get(part.toLowerCase()) ?? part,
      );
    }
    return spelled;
  }

  private names(dir: string): Map<string, string> {
    let names = this.folders.get(dir);
    if (!names) {
      names = new Map();
      try {
        for (const name of readdirSync(dir))
          names.set(name.toLowerCase(), name);
      } catch {
        /* doesn't exist */
      }
      this.folders.set(dir, names);
    }
    return names;
  }
}

/** A folder whose name on disk differs in case from the one it should have. */
export interface FolderCase {
  from: string;
  to: string;
}

/** The folders between `base` and `dir` that have to be renamed for `dir`. */
export function wrongCaseFolders(dir: string, base: string): FolderCase[] {
  if (!FOLDS_CASE || !isInside(dir, base)) return [];
  const wrong: FolderCase[] = [];
  let parent = base;
  for (const part of relative(base, dir).split(/[\\/]/)) {
    const found = entryOnDisk(parent, part);
    if (found === undefined) break;
    if (found !== part) {
      wrong.push({ from: join(parent, found), to: join(parent, part) });
    }
    parent = join(parent, part);
  }
  return wrong;
}

/** Give `path` and the folders above it, up to `base`, the case it has in `path`. */
export function applyCase(path: string, base: string): void {
  if (!FOLDS_CASE || !existsSync(path)) return;
  const folders = wrongCaseFolders(path, base);
  for (const { from, to } of folders) {
    withFileRetry(() => renameSync(from, to));
  }
}

/** Whether two paths are one file spelled in two ways. */
export function differsOnlyInCase(a: string, b: string): boolean {
  return FOLDS_CASE && a !== b && a.toLowerCase() === b.toLowerCase();
}
