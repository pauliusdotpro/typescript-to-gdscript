import { existsSync } from 'fs';
import { join } from 'path';
import { TypeScriptStopped, type Program } from '../typescript/index.ts';
import type { ProjectCache } from '../cache/index.ts';
import type { GdLayout } from '../config/gd-paths.ts';
import { removeGeneratedTypings } from '../output/adopt.ts';
import type { ProgramSession } from '../parser/typescript/program-session.ts';
import { generateAddonTypings } from '../typings/addons.ts';
import {
  absPathToResPath,
  sceneResPathToOutputFile,
  scriptResPathToOutputFile,
  tsScriptResPath,
} from '../typings/scene-utils.ts';
import { generateFileTypings, generateTypings } from '../typings/scenes.ts';
import { readTextFile } from '../utils/text-file.ts';
import { isSource } from './constants.ts';
import type { WatcherOptions } from './types.ts';

export interface TypingsUpdaterDeps {
  options: WatcherOptions;
  layout: GdLayout;
  cache: ProjectCache;
  session: ProgramSession;
  log(file: string, message: string, severity: string): void;
  debugLog(message: string): void;
}

/** Keeps the generated typings in step with the files `watch` sees change. */
export class TypingsUpdater {
  private readonly deps: TypingsUpdaterDeps;
  private generated = false;

  constructor(deps: TypingsUpdaterDeps) {
    this.deps = deps;
  }

  /**
   * Regenerate the typings of `changed` files and delete those of `removed`
   * ones. Never throws: a file that can't be read now (Godot may be halfway
   * through saving it) is reported and must not stop the conversion.
   *
   * Returns the program that shows the project as it is now, if generating
   * the typings needed one and they came out the same — as after most edits.
   */
  update(
    changed: string[],
    removed: string[],
    allTsFiles: string[],
  ): Program | null {
    const { typingsDir } = this.deps.options;
    if (!typingsDir) return null;

    if (!this.generated) {
      this.attempt(typingsDir, () => {
        this.generateAll(typingsDir, allTsFiles);
        this.generated = true;
      });
      return null;
    }

    for (const file of removed) this.remove(file, typingsDir);
    // A removed asset only has a line in the bundled resource typings, which
    // are written from what is on disk.
    const files = [
      ...changed.filter((file) => existsSync(file)),
      ...removed.filter((file) => !/\.(ts|tscn)$/.test(file)),
    ];
    if (files.length === 0) return null;
    const isSourceOnly = removed.length === 0 && files.every(isSource);
    const before = isSourceOnly ? this.read(files, typingsDir) : '';
    try {
      this.generateFor(files, allTsFiles, typingsDir);
      if (isSourceOnly && this.read(files, typingsDir) === before) {
        return this.deps.session.latest;
      }
    } catch (err) {
      if (err instanceof TypeScriptStopped) throw err;
      // One of them is broken: the others still get theirs.
      for (const file of files) {
        this.attempt(file, () =>
          this.generateFor([file], allTsFiles, typingsDir),
        );
      }
    }
    return null;
  }

  /** The typings of these scripts as they are on disk. */
  private read(tsFiles: string[], typingsDir: string): string {
    return tsFiles
      .map((file) => {
        const path = this.scriptTypings(file, typingsDir);
        return existsSync(path) ? readTextFile(path) : '';
      })
      .join('\0');
  }

  private scriptTypings(tsFile: string, typingsDir: string): string {
    const { options, layout } = this.deps;
    const resPath = tsScriptResPath(tsFile, { ...options, ...layout });
    return join(typingsDir, scriptResPathToOutputFile(resPath));
  }

  private remove(file: string, typingsDir: string): void {
    const { options, cache } = this.deps;
    if (isSource(file)) {
      removeGeneratedTypings(this.scriptTypings(file, typingsDir), typingsDir);
    } else if (file.endsWith('.tscn')) {
      const resPath = absPathToResPath(file, options.rootDir);
      const typings = join(typingsDir, sceneResPathToOutputFile(resPath));
      removeGeneratedTypings(typings, typingsDir);
    }
    cache.invalidateTypings(file);
  }

  private attempt(file: string, action: () => void): void {
    try {
      action();
    } catch (err) {
      if (err instanceof TypeScriptStopped) throw err;
      const reason = err instanceof Error ? err.message : String(err);
      this.deps.log(file, `Typings generation failed: ${reason}`, 'error');
    }
  }

  private generateFor(
    files: string[],
    allTsFiles: string[],
    typingsDir: string,
  ): void {
    const { options, layout, cache, session } = this.deps;
    generateFileTypings(files, allTsFiles, {
      rootDir: options.rootDir,
      ...layout,
      outputDir: typingsDir,
      tsConfigPath: options.tsConfigPath,
      scenesDir: options.scenesDir ?? options.rootDir,
      ignore: options.ignore,
      projectFile: options.projectFile,
      cache,
      godotTypingsDir: options.godotTypingsDir,
      generateGlobalClassTypes: options.generateGlobalClassTypes,
      programSession: session,
    });
  }

  /** First run: all scripts, scenes, resources, the index and addons. */
  private generateAll(typingsDir: string, allTsFiles: string[]): void {
    const { options, layout, cache, session, log } = this.deps;
    const onDebug = options.debug
      ? (message: string) => this.deps.debugLog(message)
      : undefined;
    generateTypings({
      rootDir: options.rootDir,
      ...layout,
      files: allTsFiles,
      outputDir: typingsDir,
      scenesDir: options.scenesDir ?? options.rootDir,
      tsConfigPath: options.tsConfigPath,
      ignore: options.ignore,
      projectFile: options.projectFile,
      cache,
      onDebug,
      godotTypingsDir: options.godotTypingsDir,
      generateGlobalClassTypes: options.generateGlobalClassTypes,
      programSession: session,
    });
    const addonResult = generateAddonTypings({
      rootDir: options.rootDir,
      outputDir: typingsDir,
      ignore: options.ignore,
      cache,
      onDebug,
      tsConfigPath: options.tsConfigPath,
    });
    // Addon problems go through the watcher's own log rather than the
    // CLI's `printDiagnostics`, and stay warnings — a third-party addon
    // the user can't fix must not look like a failure of their build.
    for (const d of addonResult.diagnostics) {
      // Position as the other watcher messages give it, when there is
      // one: a diagnostic mapped back to the addon's `.gd` has none.
      const at = d.line > 0 ? ` (${d.line}:${d.column})` : '';
      log(d.file, `[ADDON] ${d.message}${at}`, d.severity);
    }
  }
}
