import * as fs from 'node:fs';
import * as os from 'node:os';
import * as url from 'node:url';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

const here = dirname(url.fileURLToPath(import.meta.url));
const repoSrc = resolve(here, '..', '..', 'src');
/** Resolves bare ids from `site/`, where the shim packages are installed. */
const siteImporter = resolve(here, '..', 'package.json');

/** Replaced by a package, resolved through Vite so dev serves its optimized ESM build. */
const PACKAGE_SHIMS: Record<string, string> = { path: 'path-browserify' };

/** Replaced by a module whose functions throw. */
const STUBBED: Record<string, object> = { fs, os, url };
const STUB_PREFIX = '\0tstogd-stub:';

/**
 * The playground never touches the disk; if a converter code path starts to,
 * it fails there with a clear message instead of misbehaving.
 */
function stubOf(name: string): string {
  const lines = Object.entries(STUBBED[name])
    .filter(([key]) => key !== 'default')
    .map(([key, value]) =>
      typeof value === 'function'
        ? `export const ${key} = () => unavailable(${JSON.stringify(key)});`
        : `export const ${key} = ${JSON.stringify(value)};`,
    );
  return [
    'function unavailable(key) {',
    `  throw new Error(\`${name}.\${key} is not available in the browser\`);`,
    '}',
    ...lines,
  ].join('\n');
}

/**
 * Redirect Node built-ins imported by the converter (`../src`) to browser
 * shims. Only files under the repo's `src/` are affected and never in SSR,
 * so Astro's own server-side code keeps the real modules.
 */
export function browserShims(): Plugin {
  return {
    name: 'tstogd-browser-shims',
    enforce: 'pre',
    resolveId(id, importer, options) {
      if (options?.ssr || !importer) return null;
      const importerPath = resolve(importer.split('?')[0]);
      const rel = relative(repoSrc, importerPath);
      if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
      const name = id.replace(/^node:/, '');
      const pkg = PACKAGE_SHIMS[name];
      if (pkg) {
        return this.resolve(pkg, siteImporter, { ...options, skipSelf: true });
      }
      return name in STUBBED ? STUB_PREFIX + name : null;
    },
    load(id) {
      if (!id.startsWith(STUB_PREFIX)) return null;
      return stubOf(id.slice(STUB_PREFIX.length));
    },
  };
}
