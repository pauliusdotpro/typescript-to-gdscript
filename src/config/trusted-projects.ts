/**
 * The projects this user has run `tstogd convert` or `watch` in. Both have
 * Godot load the project's scripts, which runs code: a static variable's
 * initialiser, for one. The language server starts by itself when a file is
 * opened, so it does the same only for projects on this list. A repository
 * can't put itself on it, since the list is in the user's own settings.
 */

import { existsSync } from 'fs';
import { homedir } from 'os';
import { dirname, isAbsolute, join } from 'path';
import { pathKey, realPath } from '../utils/path-key.ts';
import { readJsonFile } from '../utils/text-file.ts';
import { writeFileAtomic } from '../output/write-file.ts';

export interface TrustedProject {
  /** The Godot that ran there. */
  godotPath: string;
}

/** Where the list is; `TSTOGD_CONFIG_DIR` moves it. */
export function trustedProjectsFile(): string {
  const { TSTOGD_CONFIG_DIR, APPDATA, XDG_CONFIG_HOME } = process.env;
  const base = process.platform === 'win32' ? APPDATA : XDG_CONFIG_HOME;
  const dir =
    TSTOGD_CONFIG_DIR && isAbsolute(TSTOGD_CONFIG_DIR)
      ? TSTOGD_CONFIG_DIR
      : join(
          base && isAbsolute(base) ? base : join(homedir(), '.config'),
          'tstogd',
        );
  return join(dir, 'trusted-projects.json');
}

const keyOf = (projectDir: string): string => pathKey(realPath(projectDir));

function readList(): Record<string, TrustedProject> {
  try {
    const list = readJsonFile<unknown>(trustedProjectsFile());
    if (typeof list !== 'object' || list === null) return {};
    return Object.fromEntries(
      Object.entries(list as Record<string, unknown>).filter(
        (entry): entry is [string, TrustedProject] =>
          typeof (entry[1] as Partial<TrustedProject> | null)?.godotPath ===
          'string',
      ),
    );
  } catch {
    return {}; // none yet
  }
}

/** The user's own run, of `godotPath` on this project, is what makes it trusted. */
export function trustProject(
  cfg: { configFile?: string; rootDir: string },
  godotPath: string,
): void {
  const list = readList();
  const key = keyOf(cfg.configFile ? dirname(cfg.configFile) : cfg.rootDir);
  if (list[key]?.godotPath === godotPath) return;
  const kept = Object.entries(list).filter(([dir]) => existsSync(dir));
  const next = { ...Object.fromEntries(kept), [key]: { godotPath } };
  try {
    writeFileAtomic(
      trustedProjectsFile(),
      `${JSON.stringify(next, null, 2)}\n`,
    );
  } catch {
    /* no home folder to write to: then the language server goes without Godot */
  }
}

export function findTrustedProject(
  projectDir: string,
): TrustedProject | undefined {
  const list = readList();
  const key = keyOf(projectDir);
  return Object.hasOwn(list, key) ? list[key] : undefined;
}
