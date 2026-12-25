import type { FSWatcher } from 'chokidar';
import { extname, resolve } from 'path';
import { DiskCase } from '../output/path-case.ts';
import { FOLDS_CASE, isInside } from '../utils/path-key.ts';
import { DEBOUNCE_MS } from './constants.ts';

/**
 * Report the scripts in `files` that have another case on disk now. chokidar
 * tells of a new name, but not of one the file had before, so `a.ts` renamed to
 * `A.ts` and back would stay `A.ts` here.
 */
export function onCaseChange(
  watcher: FSWatcher,
  tsDir: string,
  files: ReadonlySet<string>,
  report: (file: string) => void,
): void {
  if (!FOLDS_CASE) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = (): void => {
    if (watcher.closed) return;
    const diskCase = new DiskCase();
    for (const file of [...files]) {
      const spelled = diskCase.spell(file, tsDir);
      if (spelled !== file) report(spelled);
    }
  };
  watcher.on('raw', (event, path, details) => {
    if (!path) return;
    const { watchedPath = '' } = (details ?? {}) as { watchedPath?: string };
    // A folder has no extension, as a rule.
    const isRelevant =
      event === 'rename' &&
      ['', '.ts'].includes(extname(path)) &&
      isInside(resolve(watchedPath, path), tsDir);
    if (!isRelevant) return;
    clearTimeout(timer);
    timer = setTimeout(check, DEBOUNCE_MS);
    timer.unref();
  });
}
