import { basename, resolve } from 'path';
import { tsConfigHints } from '../config/tsconfig-hints.ts';
import { readTsConfig, tsConfigFiles } from '../parser/typescript/index.ts';
import { pathKey } from '../utils/path-key.ts';
import { tryReadTextFile } from '../utils/text-file.ts';
import type { WatcherOptions } from './types.ts';

/** The config files a running `watch` depends on. */
export class ConfigWatch {
  private readonly options: WatcherOptions;
  private readonly log: (
    file: string,
    message: string,
    severity: string,
  ) => void;
  /** Content by path, since an event alone doesn't mean a change. */
  private readonly contents = new Map<string, string | undefined>();
  private readonly paths = new Map<string, string>();
  /** Whether the hints about tsconfig.json, as it is now, were given. */
  private hasTold = false;

  constructor(
    options: WatcherOptions,
    log: (file: string, message: string, severity: string) => void,
  ) {
    this.options = options;
    this.log = log;
    const { configFile, tsConfigPath } = options;
    if (configFile) this.track(configFile);
    if (tsConfigPath) {
      this.track(tsConfigPath);
      try {
        for (const file of tsConfigFiles(tsConfigPath)) this.track(file);
      } catch {
        /* the first update reports it */
      }
    }
  }

  private track(file: string): void {
    const path = resolve(file);
    // The base configs of packages change with an install, not while working.
    if (/[\\/]node_modules[\\/]/.test(path)) return;
    this.paths.set(pathKey(path), path);
    this.contents.set(pathKey(path), tryReadTextFile(path));
  }

  /** Throws while tsconfig.json can't be used. */
  check(): void {
    const { tsConfigPath } = this.options;
    if (!tsConfigPath) return;
    readTsConfig(tsConfigPath);
    if (this.hasTold) return;
    this.hasTold = true;
    for (const hint of tsConfigHints(tsConfigPath)) {
      this.log(tsConfigPath, hint, 'warning');
    }
  }

  files(): string[] {
    return [...this.paths.values()];
  }

  has(path: string): boolean {
    return this.paths.has(pathKey(path));
  }

  /** Whether everything has to be converted again because `path` changed. */
  noteChange(path: string): boolean {
    const key = pathKey(path);
    const content = tryReadTextFile(path);
    if (content === this.contents.get(key)) return false;
    this.contents.set(key, content);
    const name = basename(path);
    const { configFile } = this.options;
    if (configFile && key === pathKey(configFile)) {
      this.log(
        path,
        `${name} changed. Stop watch and start it again to apply that; until then the old settings count.`,
        'warning',
      );
      return false;
    }
    this.hasTold = false;
    this.log(path, `${name} changed, updating every script`, 'info');
    return true;
  }
}
