/**
 * Refuses folder settings that would make tstogd write into, or clean up, a
 * folder it was not given: a typo in `tstogd.json` must not cost anyone files.
 */

import { relative } from 'path';
import { DiskCase } from '../output/path-case.ts';
import { isInside, pathKey } from '../utils/path-key.ts';

export interface DirectoryCheck {
  rootDir: string;
  tsDir: string;
  gdDir: string;
  typingsDir: string;
  cacheDir: string;
  /** Not set by the user; the default may lie in the OS temp folder. */
  cacheDirIsDefault: boolean;
  /** Commands that only read `gdDir` may take it from anywhere. */
  writesGd: boolean;
  /**
   * More folders that count as the project: where `tstogd.json` and
   * `project.godot` are. A repo can keep its TypeScript in a sibling of the
   * Godot project, and writing to either is what the user set up.
   */
  projectRoots: string[];
  allowOutsideProject: boolean;
}

function isSame(a: string, b: string): boolean {
  return pathKey(a) === pathKey(b);
}

/**
 * Whether a folder below `dir` lies where neither tstogd nor Godot looks for
 * project files, so the cache can live there although `dir` is a source folder.
 */
function isHiddenBelow(path: string, dir: string): boolean {
  return relative(dir, path)
    .split(/[\\/]/)
    .some((segment) => segment === 'node_modules' || segment.startsWith('.'));
}

export function checkDirectories(check: DirectoryCheck): void {
  const { rootDir, cacheDir } = check;

  if (isSame(cacheDir, rootDir) || isInside(rootDir, cacheDir)) {
    throw new Error(
      `"cacheDir" (${cacheDir}) contains the project. Set it to a folder of its own, or leave it out.`,
    );
  }
  for (const name of ['tsDir', 'gdDir', 'typingsDir'] as const) {
    const dir = check[name];
    const overlaps =
      isSame(cacheDir, dir) ||
      isInside(dir, cacheDir) ||
      (isInside(cacheDir, dir) && !isHiddenBelow(cacheDir, dir));
    if (overlaps) {
      throw new Error(
        `"cacheDir" (${cacheDir}) overlaps "${name}" (${dir}). Set it to a folder of its own, or leave it out.`,
      );
    }
  }

  if (check.writesGd) {
    const onDisk = new DiskCase().spell(check.gdDir, rootDir);
    if (onDisk !== check.gdDir) {
      const name = (dir: string): string =>
        relative(rootDir, dir).replace(/\\/g, '/');
      throw new Error(
        `The output folder is "${name(check.gdDir)}" in the settings, but "${name(onDisk)}" on disk. ` +
          'Use the same upper and lower case in both: an exported game tells them apart.',
      );
    }
  }

  if (check.allowOutsideProject) return;
  const roots = [rootDir, ...check.projectRoots];
  for (const name of ['gdDir', 'typingsDir', 'cacheDir'] as const) {
    if (name === 'cacheDir' && check.cacheDirIsDefault) continue;
    if (name === 'gdDir' && !check.writesGd) continue;
    const dir = check[name];
    if (roots.some((root) => isSame(dir, root) || isInside(dir, root))) {
      continue;
    }
    throw new Error(
      `"${name}" is outside the project: ${dir}. If that is intended, set "allowOutsideProject": true in tstogd.json ` +
        'or pass --allow-outside-project.',
    );
  }
}
