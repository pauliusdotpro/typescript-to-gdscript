import { existsSync } from 'fs';
import { homedir } from 'os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'path';
import { loadConfig, type ResolvedConfig } from '../config/index.ts';
import { findTrustedProject } from '../config/trusted-projects.ts';
import {
  isInside,
  isReallyInside,
  pathKey,
  realPath,
} from '../utils/path-key.ts';

export interface EditorGodot {
  /** `undefined`: no Godot runs for this project. */
  path?: string;
  /** What the user should know about the choice. */
  notice?: string;
}

/**
 * The Godot the language server runs, if any. Opening a file in the editor is enough
 * to start it, so a repository must neither bring the program along nor have
 * its code run by the user's own Godot (loading a script can run some):
 *
 * - Only for a project the user has run `tstogd convert` or `watch` in.
 * - A `godotPath` of `tstogd.json` only counts when the user has chosen that
 *   program elsewhere: by `GODOT_PATH`, by `PATH`, or by running the CLI with
 *   it. That last one says nothing about a file `git pull` can replace, so it
 *   doesn't count for one in the repository or on a network share.
 *
 * The CLI has no such rules, since running it is the user's decision.
 */
export function editorGodot(
  projectDir: string,
  cfg: Pick<ResolvedConfig, 'rootDir'>,
): EditorGodot {
  const loaded = loadConfig(projectDir);
  const configDir = loaded?.configDir ?? projectDir;
  const trusted = findTrustedProject(configDir);
  if (!trusted) {
    return {
      notice:
        'Godot errors are off in the editor until you run "tstogd convert" or "tstogd watch" in this project. ' +
        "Godot runs code of the scripts it checks, so it isn't started for a project you only opened.",
    };
  }
  const own = process.env.GODOT_PATH || 'godot';
  if (!loaded?.config.godotPath) return { path: own };

  const path = resolve(configDir, loaded.config.godotPath);
  if ([process.env.GODOT_PATH, onPath('godot')].some((p) => isSame(p, path))) {
    return { path };
  }
  const isForeign =
    isNetworkPath(path) ||
    [repositoryOf(configDir), configDir, cfg.rootDir, projectDir].some(
      (dir) => isInside(path, dir) || isReallyInside(path, dir),
    );
  if (!isForeign && isSame(trusted.godotPath, path)) return { path };
  return {
    path: own,
    notice:
      `Not running "${path}" from tstogd.json: ` +
      (isForeign
        ? 'it comes with the project. Set the GODOT_PATH environment variable to it to allow that.'
        : 'run "tstogd convert" once to confirm it.') +
      ` Using "${own}"`,
  };
}

function isSame(a: string | undefined, b: string): boolean {
  return a !== undefined && pathKey(realPath(a)) === pathKey(realPath(b));
}

/** Also a drive letter that stands for one. */
function isNetworkPath(path: string): boolean {
  return [path, realPath(path)].some((p) => /^[\\/]{2}/.test(p));
}

/** The outermost repository around `dir`: it may be a submodule of another. */
function repositoryOf(dir: string): string {
  let root = dir;
  const home = homedir();
  for (let at = resolve(dir); ; at = dirname(at)) {
    // A home folder kept in Git is still the user's own.
    if (pathKey(at) === pathKey(home) || dirname(at) === at) return root;
    if (existsSync(join(at, '.git'))) root = at;
  }
}

function onPath(name: string): string | undefined {
  const names = process.platform === 'win32' ? [`${name}.exe`] : [name];
  return (process.env.PATH ?? '')
    .split(delimiter)
    .filter((dir) => isAbsolute(dir))
    .flatMap((dir) => names.map((file) => join(dir, file)))
    .find((file) => existsSync(file));
}
