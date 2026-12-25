import { isAbsolute, relative } from 'path';

/**
 * `path` as an argument of a command the user can paste into the terminal
 * tstogd runs in: relative to its folder, and quoted when it has to be.
 */
export function commandPath(path: string, cwd = process.cwd()): string {
  const rel = relative(cwd, path);
  const shown = (rel === '' || isAbsolute(rel) ? path : rel).replace(
    /\\/g,
    '/',
  );
  if (/^[\p{L}\p{N}_./:+-]+$/u.test(shown)) return shown;
  // Double quotes work in every shell, but some expand `$` in them.
  return /[$`"!]/.test(shown)
    ? `'${shown.replace(/'/g, `'\\''`)}'`
    : `"${shown}"`;
}
