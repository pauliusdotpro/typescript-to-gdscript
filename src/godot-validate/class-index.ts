/**
 * Godot's list of `class_name`s, `.godot/global_script_class_cache.cfg`.
 *
 * Only the editor (or `--import`) maintains it, and every other Godot run
 * reads it once at startup. Until then a check rejects correct code:
 * `Could not find type "Enemy"` for a class nobody imported yet, `Class
 * "Enemy" hides a global script class` for a script that moved.
 *
 * Two ways to bring it up to date:
 * - The file is missing: Godot has never opened the project. `--import` does
 *   what opening it in the editor would do. No editor can have the project
 *   open, since it writes the file first thing.
 * - The file is there but behind: rewrite its entries. That is safe with the
 *   project open in the editor, which keeps its own list in memory and
 *   writes the whole file again whenever the list changes. A second
 *   `--import` next to a running editor would not be: both write the import
 *   results.
 */

import { existsSync, readFileSync } from 'fs';
import { readdir, readFile, realpath, stat } from 'fs/promises';
import { dirname, join, relative } from 'path';
import { describeFileError, writeFileAtomic } from '../output/write-file.ts';
import type { GodotRawError } from './error-parser.ts';
import { describeFailure, runGodot } from './run-godot.ts';

const IMPORT_TIMEOUT_MS = 10 * 60 * 1000;

export interface ScriptClass {
  name: string;
  /** What follows `extends`: a class name or a quoted path. */
  base: string;
  icon: string;
  isAbstract: boolean;
  isTool: boolean;
  /** `res://` path */
  path: string;
}

type ScriptHeader = Omit<ScriptClass, 'path' | 'name'> & { name?: string };

// ─── Reading scripts ─────────────────────────────────────────

/** The class a script declares: everything before its first member. */
export function parseScriptHeader(source: string): ScriptHeader {
  const end = source.search(
    /^(?:@abstract\s+)?(?:static[ \t]|func[ \t]|var[ \t]|const[ \t]|signal[ \t]|enum\b|class[ \t]|@(?:export|onready))/m,
  );
  const header = end === -1 ? source : source.slice(0, end);
  const quoted = `"[^"\\n]*"|'[^'\\n]*'`;
  return {
    name: header.match(/^(?:@.*[ \t])?class_name[ \t]+(\w+)/m)?.[1],
    base:
      header.match(
        new RegExp(
          `^(?:[^#\\n]*[ \\t])?extends[ \\t]+((?:${quoted}|\\w+)(?:\\.\\w+)*)`,
          'm',
        ),
      )?.[1] ?? 'RefCounted',
    icon: header.match(/^@icon\([ \t]*["']([^"'\n]*)["'][ \t]*\)/m)?.[1] ?? '',
    isAbstract: /^(?:[^#\n]*[ \t])?@abstract\b/m.test(header),
    isTool: /^@tool\b/m.test(header),
  };
}

/** Headers by absolute path, reread when the file changes. */
const headers = new Map<
  string,
  { mtimeMs: number; size: number; header: ScriptHeader }
>();

async function readHeader(file: string): Promise<ScriptHeader> {
  const { mtimeMs, size } = await stat(file);
  const known = headers.get(file);
  if (known && known.mtimeMs === mtimeMs && known.size === size)
    return known.header;
  const header = parseScriptHeader(await readFile(file, 'utf-8'));
  headers.set(file, { mtimeMs, size, header });
  return header;
}

/**
 * Every `.gd` Godot scans: not in hidden folders, nor below a `.gdignore`.
 * Links are followed (shared packages are linked into the project).
 */
async function findScripts(
  dir: string,
  seen = new Set<string>(),
): Promise<string[]> {
  const real = await realpath(dir);
  if (seen.has(real)) return [];
  seen.add(real);
  const entries = await readdir(dir, { withFileTypes: true });
  if (entries.some((e) => e.name === '.gdignore')) return [];
  const found: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = join(dir, entry.name);
    try {
      const isDir = entry.isSymbolicLink()
        ? (await stat(path)).isDirectory()
        : entry.isDirectory();
      if (isDir) found.push(...(await findScripts(path, seen)));
      else if (entry.name.endsWith('.gd')) found.push(path);
    } catch {
      // Unreadable, or gone since the listing: Godot doesn't see it either.
    }
  }
  return found;
}

/** Every named class of the project. The first script by path wins a name. */
async function scanClasses(projectRoot: string): Promise<ScriptClass[]> {
  const classes = new Map<string, ScriptClass>();
  for (const file of (await findScripts(projectRoot)).sort()) {
    const { name, ...rest } = await readHeader(file);
    if (name === undefined || classes.has(name)) continue;
    const path = `res://${relative(projectRoot, file).replace(/\\/g, '/')}`;
    classes.set(name, {
      ...rest,
      name,
      path,
      base: await namedBase(rest.base, dirname(file), projectRoot),
    });
  }
  return [...classes.values()];
}

/** Godot stores a base class by name, so a path is followed to one. */
async function namedBase(
  base: string,
  dir: string,
  projectRoot: string,
  depth = 0,
): Promise<string> {
  const path = base.match(/^["'](.*?)["']/)?.[1];
  if (path === undefined) return base;
  const file = path.startsWith('res://')
    ? join(projectRoot, path.slice(6))
    : join(dir, path);
  try {
    const header = await readHeader(file);
    if (header.name !== undefined) return header.name;
    if (depth < 50)
      return await namedBase(
        header.base,
        dirname(file),
        projectRoot,
        depth + 1,
      );
  } catch {
    // Not a readable script: the check itself reports the `extends`.
  }
  return 'RefCounted';
}

// ─── The index file ──────────────────────────────────────────

function indexPath(projectRoot: string): string {
  let hidden = true;
  try {
    hidden =
      !/^config\/use_hidden_project_data_directory[ \t]*=[ \t]*false/m.test(
        readFileSync(join(projectRoot, 'project.godot'), 'utf-8'),
      );
  } catch {
    // No project.godot: the callers have already reported that.
  }
  return join(
    projectRoot,
    hidden ? '.godot' : 'godot',
    'global_script_class_cache.cfg',
  );
}

interface IndexEntry {
  name: string;
  path: string;
  language: string;
  /** As Godot wrote it, so that an untouched entry stays byte for byte. */
  text: string;
}

/** `undefined` when the file isn't what Godot 4 writes. */
export function parseIndex(text: string): IndexEntry[] | undefined {
  const list = text.match(
    /^list=(?:Array\[Dictionary\]\()?\[([\s\S]*)\]\)?\s*$/,
  )?.[1];
  if (list === undefined) return undefined;
  const entries: IndexEntry[] = [];
  const rest = list.replace(
    /\{(?:"(?:[^"\\]|\\.)*"|[^"{}])*\}/g,
    (block: string) => {
      const value = (key: string): string | undefined =>
        block.match(new RegExp(`"${key}": &?"((?:[^"\\\\]|\\\\.)*)"`))?.[1];
      const [name, path, language] = ['class', 'path', 'language'].map(value);
      if (name === undefined || path === undefined || language === undefined)
        return block;
      entries.push({ name, path, language, text: block });
      return '';
    },
  );
  return /^[\s,]*$/.test(rest) ? entries : undefined;
}

function formatEntry(c: ScriptClass): string {
  const str = (s: string): string =>
    `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return `{
"base": &${str(c.base)},
"class": &${str(c.name)},
"icon": ${str(c.icon)},
"is_abstract": ${c.isAbstract},
"is_tool": ${c.isTool},
"language": &"GDScript",
"path": ${str(c.path)}
}`;
}

// ─── Finding out what is behind ──────────────────────────────

export interface IndexState {
  file: string;
  /** Godot has never opened this project. */
  missing: boolean;
  /** Classes the index lacks, or has at the wrong path. */
  outdated: Set<string>;
  /** What the index should contain; `undefined` when it can't be read. */
  entries?: string[];
}

/** Compare Godot's class list with the scripts on disk. */
export async function readIndexState(projectRoot: string): Promise<IndexState> {
  const file = indexPath(projectRoot);
  const classes = await scanClasses(projectRoot);
  if (!existsSync(file)) {
    return {
      file,
      missing: true,
      outdated: new Set(classes.map((c) => c.name)),
    };
  }
  const indexed = parseIndex(await readFile(file, 'utf-8'));
  if (!indexed)
    return {
      file,
      missing: false,
      outdated: new Set(classes.map((c) => c.name)),
    };

  const outdated = new Set<string>();
  const kept = new Map<string, string>();
  for (const entry of indexed) {
    if (entry.language === 'GDScript') {
      const script = join(projectRoot, entry.path.replace(/^res:\/\//, ''));
      const name = await readHeader(script).then(
        (h) => h.name,
        () => undefined,
      );
      if (name !== entry.name) {
        outdated.add(entry.name);
        continue;
      }
    }
    kept.set(entry.name, entry.text);
  }
  for (const c of classes) {
    if (kept.has(c.name)) continue;
    outdated.add(c.name);
    kept.set(c.name, formatEntry(c));
  }
  return { file, missing: false, outdated, entries: [...kept.values()] };
}

/**
 * Whether `errors` may come from the index being behind rather than from the
 * code: they name an outdated class, or, in a project Godot never opened, an
 * asset that exists but isn't imported.
 */
export function blamesIndex(
  errors: readonly GodotRawError[],
  state: IndexState,
  projectRoot: string,
): boolean {
  return errors.some(({ message }) => {
    if ((message.match(/\w+/g) ?? []).some((word) => state.outdated.has(word)))
      return true;
    if (!state.missing) return false;
    if (message.includes('uid://')) return true;
    const asset = message.match(/res:\/\/([^"]+)/)?.[1];
    return (
      asset !== undefined &&
      !asset.endsWith('.gd') &&
      existsSync(join(projectRoot, asset))
    );
  });
}

// ─── Bringing it up to date ──────────────────────────────────

/** Running imports, and failed ones: a second attempt would not do better. */
const imports = new Map<string, Promise<string | undefined>>();

/**
 * Update the index for `state`. Returns why that failed, or `undefined`.
 * `notice` tells the user what happens to their project folder.
 */
export async function updateIndex(
  state: IndexState,
  options: {
    projectRoot: string;
    godotPath: string;
    signal?: AbortSignal;
    notice: (message: string) => void;
  },
): Promise<string | undefined> {
  if (!state.missing && state.entries) {
    options.notice(
      `Added to Godot's class list: ${[...state.outdated].sort().join(', ')}`,
    );
    return writeIndex(state.file, state.entries);
  }
  let running = imports.get(options.projectRoot);
  if (!running) {
    running = importProject(state.file, options);
    imports.set(options.projectRoot, running);
    const forget = (): boolean => imports.delete(options.projectRoot);
    // Only a failed import is remembered; an aborted one may run again.
    running.then((problem) => problem === undefined && forget(), forget);
  }
  return running;
}

function writeIndex(file: string, entries: string[]): string | undefined {
  try {
    writeFileAtomic(file, `list=[${entries.join(', ')}]\n`);
    return undefined;
  } catch (err) {
    return `Could not update Godot's class list: ${describeFileError(err)}`;
  }
}

async function importProject(
  indexFile: string,
  { projectRoot, godotPath, signal, notice }: Parameters<typeof updateIndex>[1],
): Promise<string | undefined> {
  notice(
    `Godot has not imported this project yet. Running "godot --import" once, ` +
      `as the editor does when it first opens the project (${projectRoot})`,
  );
  const run = await runGodot(godotPath, ['--path', projectRoot, '--import'], {
    timeoutMs: IMPORT_TIMEOUT_MS,
    signal,
  });
  // Godot exits with 0 even when single assets fail; what the check needs is
  // the class list.
  return run.failure || !existsSync(indexFile)
    ? describeFailure('while importing the project', run)
    : undefined;
}
