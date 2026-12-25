/** Small helpers around generated files that are gone or not listed yet. */

import { existsSync, lstatSync, readFileSync, rmSync } from 'fs';
import type { ProjectCache } from '../cache/index.ts';
import { tsToGdPath, type GdLayout } from '../config/gd-paths.ts';
import { GENERATED_HEADER } from '../typings/addon-output.ts';
import { isInside } from '../utils/path-key.ts';
import { readTextFile } from '../utils/text-file.ts';
import { hashText, type OutputManifest } from './manifest.ts';
import { topClassName } from './source-class.ts';

/** Whether `path` is certainly gone, not merely unreadable at the moment. */
export function isGone(path: string): boolean {
  try {
    lstatSync(path);
    return false;
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    return code === 'ENOENT' || code === 'ENOTDIR';
  }
}

/** Delete a typings file, if it is one tstogd generated. */
export function removeGeneratedTypings(path: string, typingsDir: string): void {
  if (!isInside(path, typingsDir)) return;
  try {
    if (readTextFile(path).startsWith(GENERATED_HEADER)) rmSync(path);
  } catch {
    /* absent */
  }
}

/**
 * Record the outputs an earlier version left behind: a `.gd` that is exactly
 * what the cache says a conversion gave is one of ours. Without this, a
 * project from before the manifest would have to claim its files one by one.
 */
export function adoptKnownOutputs(
  manifest: OutputManifest,
  cache: ProjectCache,
  layout: GdLayout,
): void {
  for (const { tsPath } of cache.knownOutputs()) {
    if (!isInside(tsPath, layout.tsDir)) continue;
    const gdPath = tsToGdPath(tsPath, layout);
    if (manifest.get(gdPath) || !existsSync(gdPath)) continue;
    try {
      const code = readFileSync(gdPath, 'utf-8');
      if (code.trim() === '' || !cache.isKnownOutput(tsPath, code)) continue;
      // What the file held then. The source may be another script by now.
      const isSame = cache.isTsToGdFresh(tsPath, gdPath);
      const source = isSame ? readTextFile(tsPath) : undefined;
      manifest.set(gdPath, {
        tsPath,
        className:
          source === undefined
            ? /^class_name\s+(\w+)/m.exec(code)?.[1]
            : topClassName(tsPath, source),
        tsHash: source === undefined ? '' : hashText(source),
        gdHash: hashText(code),
      });
    } catch {
      /* unreadable: converting it will tell */
    }
  }
}
