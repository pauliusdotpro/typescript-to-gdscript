/** Script paths in `extends "…"` and `preload("…")`, which may be relative. */
import { dirname, relative, resolve } from 'path';
import type { GdToTsContext } from './context.ts';

/** The path in a quoted string, null when it isn't relative to the script. */
function relativePath(quoted: string): string | null {
  const path = /^(["'])(.+)\1$/.exec(quoted)?.[2];
  return path && !/^\w+:\/\//.test(path) && !path.startsWith('/') ? path : null;
}

/** An `extends` target with a relative path made absolute; others unchanged. */
export function absoluteExtends(target: string, filePath = ''): string {
  const path = relativePath(target);
  if (!path) return target;
  return `"${resolve(dirname(filePath), path).replace(/\\/g, '/')}"`;
}

/**
 * A quoted relative path as the `res://` path it means, which is what the
 * typings know a script or scene by. Unchanged when it is no relative path,
 * leaves the project, or the project folder isn't known.
 */
export function resourcePath(quoted: string, ctx: GdToTsContext): string {
  const path = relativePath(quoted);
  if (!path || !ctx.rootDir) return quoted;
  const absolute = resolve(dirname(ctx.filePath), path);
  const inProject = relative(ctx.rootDir, absolute).replace(/\\/g, '/');
  return inProject.startsWith('../') ? quoted : `"res://${inProject}"`;
}
