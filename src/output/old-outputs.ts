/**
 * Output folders this project had before `gdDir` changed. Each keeps its own
 * manifest, which tells the generated files in it from the user's.
 */

import { rmdirSync, rmSync } from 'fs';
import { basename, dirname } from 'path';
import type { GdLayout } from '../config/gd-paths.ts';
import { findProjectFiles } from '../typings/project-files.ts';
import { isInside, pathKey, realPath } from '../utils/path-key.ts';
import {
  OLD_OUTPUT_MANIFEST,
  OUTPUT_MANIFEST,
  OutputManifest,
} from './manifest.ts';

/** The manifests of other folders with outputs of this project's sources. */
export function findOldManifests(
  projectRoot: string,
  layout: GdLayout,
): OutputManifest[] {
  // `gdDir` may be a link to a folder that is in the project as well.
  const current = pathKey(realPath(layout.gdDir));
  const names = [OUTPUT_MANIFEST, OLD_OUTPUT_MANIFEST];
  const dirs = new Set(
    // The first has no extension.
    findProjectFiles(projectRoot, projectRoot, [], new Set(['', '.json']))
      .filter((file) => names.includes(basename(file)))
      .map((file) => dirname(file)),
  );
  return [...dirs]
    .filter((dir) => pathKey(realPath(dir)) !== current)
    .flatMap((dir) => {
      try {
        const manifest = new OutputManifest(dir);
        // Another project below this one, or a package, has other sources.
        const isOurs = manifest
          .entries()
          .some(({ entry }) => isInside(entry.tsPath, layout.tsDir));
        return isOurs ? [manifest] : [];
      } catch {
        return []; // written by a newer version
      }
    });
}

/** Save an old folder's manifest, or drop it and the folders left empty. */
export function saveOldManifest(
  manifest: OutputManifest,
  moved: readonly string[],
): void {
  manifest.save();
  if (manifest.entries().length > 0) return;
  rmSync(manifest.path, { force: true });
  const root = dirname(manifest.path);
  for (const file of moved) {
    let dir = dirname(file);
    try {
      for (; isInside(dir, root); dir = dirname(dir)) rmdirSync(dir);
    } catch {
      /* not empty, or gone already */
    }
  }
  try {
    rmdirSync(root);
  } catch {
    /* not empty */
  }
}
