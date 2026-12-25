import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const PACKAGE = 'typescript-to-gdscript';

/** A typescript-to-gdscript on disk. */
export interface Installation {
  packageDir: string;
  version: string;
  /** Undefined for a version from before `tstogd lsp`. */
  cli?: string;
}

/** The package in `packageDir`, or undefined when there is none. */
export function readInstallation(packageDir: string): Installation | undefined {
  try {
    const manifest = JSON.parse(
      readFileSync(join(packageDir, 'package.json'), 'utf-8'),
    ) as { name?: string; version?: string };
    if (manifest.name !== PACKAGE) return undefined;
    const cli = join(packageDir, 'dist', 'cli', 'index.js');
    const hasServer = existsSync(join(packageDir, 'dist', 'cli', 'lsp.js'));
    return {
      packageDir,
      version: manifest.version ?? 'unknown',
      ...(hasServer ? { cli } : {}),
    };
  } catch {
    return undefined;
  }
}

/** The one a script in `dir` would import, as Node looks for packages. */
export function findInstallation(dir: string): Installation | undefined {
  for (let at = dir; ; at = dirname(at)) {
    const found = readInstallation(join(at, 'node_modules', PACKAGE));
    if (found || dirname(at) === at) return found;
  }
}

/** A glob for everything in `dir`, whatever characters its name has. */
export function globFor(dir: string): string {
  const escaped = dir.replace(/\\/g, '/').replace(/[[\]{}*?]/g, '[$&]');
  return `${escaped.replace(/\/$/, '')}/**/*`;
}
