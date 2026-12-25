import type { Command } from 'commander';
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { resolveConfig } from '../config/index.ts';
import { ProjectCache, isEmptyManifest } from '../cache/index.ts';
import { readJsonFile } from '../utils/text-file.ts';

/**
 * `save()` swallows its own write failures, so reading the manifest back is
 * the only honest confirmation that the clear landed. Returns null when it
 * did, otherwise a description of what was found instead — the three cases
 * point at different causes, so don't collapse them into one message.
 */
function whyNotCleared(cacheFile: string): string | null {
  if (!existsSync(cacheFile)) {
    return 'the manifest file is missing, so the write never landed';
  }
  let data: unknown;
  try {
    data = readJsonFile(cacheFile);
  } catch {
    return 'the manifest is unreadable or not valid JSON';
  }
  if (!isEmptyManifest(data)) return 'the manifest still holds cache entries';
  return null;
}

function cacheDirEntries(cacheDir: string): string[] {
  try {
    return readdirSync(cacheDir);
  } catch {
    return [];
  }
}

/** Temp files a plain clear spares, so the user learns they exist at all. */
function sparedTmpFiles(cacheDir: string): string[] {
  return cacheDirEntries(cacheDir).filter((name) =>
    name.startsWith('cache.json.tmp-'),
  );
}

export function registerClearCacheCommand(program: Command): void {
  program
    .command('clear-cache')
    .description(
      'Clear the conversion cache. Deletes only files the cache itself made',
    )
    .option(
      '--force',
      'also remove any cache.json.tmp-* files. A tmp file is ' +
        'usually another process mid-save: deleting one sends that save down ' +
        'its non-atomic path, which can write the old cache back. Use it to ' +
        'collect temp files left by a crash, with no tstogd running.',
    )
    .action((opts: { force?: boolean }) => {
      const cfg = resolveConfig();
      const { cacheDir } = cfg;
      const force = opts.force === true;

      if (!existsSync(cacheDir)) {
        console.log(`Cache directory does not exist: ${cacheDir}`);
        return;
      }

      try {
        new ProjectCache(cacheDir).clear({ force });
      } catch (err) {
        console.error(
          `Failed to clear cache: ${cacheDir}\n` +
            `${err instanceof Error ? err.message : String(err)}\n` +
            'If "tstogd watch" is running, stop it first.',
        );
        process.exit(1);
      }

      const cacheFile = join(cacheDir, 'cache.json');
      const problem = whyNotCleared(cacheFile);
      if (problem) {
        console.error(
          `Cache was not cleared: ${cacheDir}\n${cacheFile}: ${problem}.\n` +
            'Another process may have the file open, or wrote it again right after. ' +
            'If "tstogd watch" is running, stop it and try again.',
        );
        process.exit(1);
      }

      console.log(`Cache cleared: ${cacheDir}`);

      // Without --force these were spared deliberately. Say so: otherwise
      // a file orphaned by a crash sits there forever and nothing ever
      // mentions it.
      const spared = force ? [] : sparedTmpFiles(cacheDir);
      if (spared.length > 0) {
        console.log(
          `Left in place: ${spared.join(', ')}` +
            `\nThese are saves in progress, or temp files a crashed process never cleaned up.` +
            `\nWith no tstogd running, 'clear-cache --force' removes them.`,
        );
      }
    });
}
