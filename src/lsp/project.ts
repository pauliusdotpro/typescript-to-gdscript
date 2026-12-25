import { resolve } from 'path';
import { LiveCheck, type LiveCheckResult } from '../checker/live-check.ts';
import type { TsNoise } from '../checker/ts-diagnostics.ts';
import { findTsFiles } from '../cli/helpers.ts';
import {
  resolveConfig,
  shouldIgnore,
  type ResolvedConfig,
} from '../config/index.ts';
import { findTrustedProject } from '../config/trusted-projects.ts';
import { resolveExternalPackages } from '../external-packages/index.ts';
import { isDeclarationFileName } from '../typescript/index.ts';
import { isInside } from '../utils/path-key.ts';

export interface LspOptions {
  /** Report TypeScript's own errors as well. */
  typescriptErrors?: boolean;
  /** Whether to run Godot, instead of `disableGodotLint` in tstogd.json. */
  godot?: boolean;
}

/** The project of one tstogd.json, as the editor has it. Writes nothing. */
export class LspProject {
  /** The folder of the tstogd.json. */
  readonly configDir: string;
  private readonly options: LspOptions;
  private config: ResolvedConfig | undefined;
  private live: LiveCheck | undefined;
  private loadedKey = '';

  constructor(configDir: string, options: LspOptions) {
    this.configDir = configDir;
    this.options = options;
  }

  /**
   * Take over what changed on disk: settings, packages, scripts, typings.
   * Throws when the settings are broken; no script is in scope then.
   */
  reload(): void {
    try {
      const config = resolveConfig({
        configDir: this.configDir,
        // A repository may not name folders to write to by itself.
        overrides: findTrustedProject(this.configDir)
          ? {}
          : { allowOutsideProject: false },
      });
      const { rootDir, tsDir, gdDir, gdSubdir, lib, tsconfig } = config;
      const tsConfigPath = tsconfig && resolve(rootDir, tsconfig);
      const settings = {
        rootDir: tsDir,
        tsDir,
        gdDir,
        gdSubdir,
        projectRoot: rootDir,
        lib,
        externalPackages: resolveExternalPackages({
          rootDir,
          projectRoot: rootDir,
          externalPackages: config.externalPackages,
        }),
      };
      this.config = config;
      const key = JSON.stringify([settings, tsConfigPath, config.ignore]);
      if (key === this.loadedKey && this.live) {
        this.live.refresh();
        return;
      }
      this.live?.dispose();
      this.loadedKey = key;
      this.live = new LiveCheck({
        settings,
        tsConfigPath,
        files: () => findTsFiles(tsDir, rootDir, config.ignore),
      });
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  get rootDir(): string {
    return this.config?.rootDir ?? this.configDir;
  }

  get runsGodot(): boolean {
    return this.options.godot ?? !this.config?.disableGodotLint;
  }

  /** Whether `convert` would convert this file. */
  isInScope(path: string): boolean {
    const { config } = this;
    return (
      config !== undefined &&
      path.endsWith('.ts') &&
      !isDeclarationFileName(path) &&
      isInside(path, config.tsDir) &&
      !shouldIgnore(path, config.rootDir, config.ignore)
    );
  }

  /** Whether the text of an open buffer matters to the scripts in here. */
  uses(path: string): boolean {
    return this.isInScope(path) || this.live?.includes(path) === true;
  }

  /** Throws when there is no program to check, as with a broken tsconfig.json. */
  check(path: string, texts: ReadonlyMap<string, string>): LiveCheckResult {
    // Without a tsconfig.json nothing loads the types of Godot, and every use
    // of one would be an error.
    const typescript =
      this.options.typescriptErrors === true && !!this.config?.tsconfig;
    return this.live!.check(path, texts, { typescript });
  }

  noise(path: string, texts: ReadonlyMap<string, string>): TsNoise[] {
    return this.live!.noise(path, texts);
  }

  /** Free the memory of the program. `reload` starts over. */
  dispose(): void {
    this.live?.dispose();
    this.live = undefined;
    this.config = undefined;
    this.loadedKey = '';
  }
}
