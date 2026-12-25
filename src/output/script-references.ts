/**
 * Who refers to a script by its `res://` path. Scenes, resources and
 * project.godot store that path as text, so it has to follow a renamed `.gd`.
 */

import { existsSync, readFileSync } from 'fs';
import { extname, join, relative } from 'path';
import { findProjectFiles } from '../typings/project-files.ts';
import { FOLDS_CASE, pathKey } from '../utils/path-key.ts';

const SCENE_FILES = new Set(['.tscn', '.tres']);
const OTHER_TEXT_FILES = new Set(['.gd', '.ts', '.cfg']);

export interface ReferenceSearch {
  projectRoot: string;
  /** Files whose mentions don't count: generated ones. */
  skip: (path: string) => boolean;
}

export function toResPath(path: string, projectRoot: string): string {
  return 'res://' + relative(projectRoot, path).replace(/\\/g, '/');
}

const keyOf = (resPath: string): string =>
  FOLDS_CASE ? resPath.toLowerCase() : resPath;

/** Old to new `res://` paths. Applied all at once, so two may swap. */
export class RenamedPaths {
  private readonly paths = new Map<string, { from: string; to: string }>();

  constructor(pairs: Iterable<readonly [string, string]> = []) {
    for (const [from, to] of pairs) this.add(from, to);
  }

  add(from: string, to: string): void {
    if (from !== to) this.paths.set(keyOf(from), { from, to });
  }

  get size(): number {
    return this.paths.size;
  }

  /** The new path of what `resPath` named, if it is another one. */
  get(resPath: string): string | undefined {
    const to = this.paths.get(keyOf(resPath))?.to;
    return to === resPath ? undefined : to;
  }

  pairs(): Array<[string, string]> {
    return [...this.paths.values()].map(({ from, to }) => [from, to]);
  }
}

/** The quoted strings of a line that could be a path or a UID. */
function* quotedValues(line: string): Generator<string> {
  // project.godot puts a `*` before the path of an autoload, and a script
  // built into a scene is one string with its quotes escaped.
  for (const match of line.matchAll(
    /["']\*?((?:res|uid):\/\/[^"'\\]+)\\?["']/g,
  )) {
    yield match[1];
  }
}

function projectFiles(search: ReferenceSearch): string[] {
  const { projectRoot } = search;
  // `exclude` patterns don't apply: a scene tstogd ignores still uses scripts.
  const files = findProjectFiles(
    projectRoot,
    projectRoot,
    [],
    new Set([...SCENE_FILES, ...OTHER_TEXT_FILES]),
  );
  const project = join(projectRoot, 'project.godot');
  if (existsSync(project)) files.push(project);
  return files.filter((file) => !file.endsWith('.d.ts') && !search.skip(file));
}

/** Files that name any of `values` (a script's path or uid). */
export function findReferences(
  values: string[],
  search: ReferenceSearch,
): string[] {
  const wanted = new Set(values.map(keyOf));
  return projectFiles(search).filter((file) => {
    try {
      const text = readFileSync(file, 'utf-8');
      for (const value of quotedValues(text)) {
        if (wanted.has(keyOf(value))) return true;
      }
    } catch {
      /* unreadable */
    }
    return false;
  });
}

function isProjectFile(file: string, projectRoot: string): boolean {
  return pathKey(file) === pathKey(join(projectRoot, 'project.godot'));
}

interface ReplacedReferences {
  text: string;
  /** The old paths that were replaced. */
  replaced: string[];
  /** Old paths the text names where only a person can tell what is meant. */
  manual: string[];
}

/** Replace the paths where the format says they are references to a file. */
function replaceReferences(
  text: string,
  renamed: RenamedPaths,
  kind: 'scene' | 'project' | 'other',
): ReplacedReferences {
  let inAutoloads = false;
  const done = new Set<string>();
  const manual = new Set<string>();
  const lines = text.split('\n').map((line) => {
    let pattern: RegExp | undefined;
    if (kind === 'project') {
      if (line.startsWith('[')) inAutoloads = line.startsWith('[autoload]');
      if (inAutoloads) pattern = /(="\*?)(res:\/\/[^"]+)(")/;
    } else if (kind === 'scene' && line.startsWith('[ext_resource ')) {
      pattern = /( path=")(res:\/\/[^"]+)(")/;
    }
    if (pattern) {
      return line.replace(
        pattern,
        (all, before: string, path: string, after: string) => {
          const to = renamed.get(path);
          if (to === undefined) return all;
          done.add(path);
          return before + to + after;
        },
      );
    }
    for (const path of quotedValues(line)) {
      if (renamed.get(path) !== undefined) manual.add(path);
    }
    return line;
  });
  return { text: lines.join('\n'), replaced: [...done], manual: [...manual] };
}

export interface ReferenceChanges {
  /** Files to rewrite, with what is in them now. */
  rewrite: Array<{ file: string; bytes: Buffer }>;
  /** Mentions that need an edit by hand. */
  manual: Array<{ file: string; path: string; to: string }>;
}

/** `file` with the new paths; `bytes` is absent when nothing changes. */
export function withNewReferences(
  file: string,
  bytes: Buffer,
  renamed: RenamedPaths,
  projectRoot: string,
): { bytes?: Buffer; replaced: string[]; manual: string[] } {
  const text = bytes.toString('utf-8');
  const kind = isProjectFile(file, projectRoot)
    ? 'project'
    : SCENE_FILES.has(extname(file).toLowerCase())
      ? 'scene'
      : 'other';
  const { replaced, manual, ...next } = replaceReferences(text, renamed, kind);
  if (next.text === text) return { replaced, manual };
  // Not UTF-8 after all: writing it back would damage it.
  if (!Buffer.from(text, 'utf-8').equals(bytes)) {
    return { replaced: [], manual: [...replaced, ...manual] };
  }
  return { bytes: Buffer.from(next.text, 'utf-8'), replaced, manual };
}

/**
 * What has to change for scripts that move: the `[ext_resource]` lines of
 * scenes and resources, and autoloads. Any other mention is only reported.
 */
export function planReferences(
  renamed: RenamedPaths,
  search: ReferenceSearch,
): ReferenceChanges {
  const changes: ReferenceChanges = { rewrite: [], manual: [] };
  if (renamed.size === 0) return changes;
  for (const file of projectFiles(search)) {
    let bytes: Buffer;
    try {
      bytes = readFileSync(file);
    } catch {
      continue;
    }
    const next = withNewReferences(file, bytes, renamed, search.projectRoot);
    if (next.bytes) changes.rewrite.push({ file, bytes });
    for (const path of next.manual) {
      changes.manual.push({ file, path, to: renamed.get(path)! });
    }
  }
  return changes;
}
