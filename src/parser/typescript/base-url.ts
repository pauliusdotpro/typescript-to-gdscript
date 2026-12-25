import { isAbsolute } from 'path';
import type { RawCompilerOptions } from '../../typescript/index.ts';

type Paths = Record<string, string[]>;

function mapTargets(paths: Paths, map: (target: string) => string): Paths {
  return Object.fromEntries(
    Object.entries(paths).map(([name, targets]) => [name, targets.map(map)]),
  );
}

/**
 * The `paths` that mean the same as `baseUrl`, with targets relative to that
 * folder. Its own rule comes last there, as it did in TypeScript: a name that
 * fits an entry of `paths` was never looked up in the folder itself.
 */
function pathsOf({ paths }: RawCompilerOptions): Paths {
  return {
    ...(paths as Paths | undefined),
    ...(!paths?.['*'] && { '*': ['*'] }),
  };
}

/**
 * TypeScript 7 has no `baseUrl` any more and ignores it, so the modules it
 * finds would have no types. Projects keep it for their editor or for lack of
 * need to change, so it still counts here.
 */
export function withoutBaseUrl(
  options: RawCompilerOptions,
): RawCompilerOptions {
  const { baseUrl, ...rest } = options;
  if (typeof baseUrl !== 'string') return options;
  const resolve = (target: string): string =>
    isAbsolute(target) ? target : `${baseUrl}/${target}`;
  return { ...rest, paths: mapTargets(pathsOf(options), resolve) };
}

/** What to write into the config in `configDir` instead of its `baseUrl`. */
export function baseUrlReplacement(
  options: RawCompilerOptions,
  relativeTo: (path: string) => string,
): string | undefined {
  const { paths } = withoutBaseUrl(options);
  if (typeof options.baseUrl !== 'string' || !paths) return undefined;
  const written = mapTargets(paths as Paths, (target) => {
    const path = relativeTo(target);
    return path.startsWith('.') || isAbsolute(path) ? path : `./${path}`;
  });
  return `"paths": ${JSON.stringify(written).replace(/([:,])/g, '$1 ')}`;
}
