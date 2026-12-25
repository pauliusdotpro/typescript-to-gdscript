import { createHash } from 'crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import type {
  TransformDiagnostic,
  TransformResult,
} from '../converter/common/index.ts';
import { validateGdFiles } from '../godot-validate/index.ts';
import { pathKey } from '../utils/path-key.ts';
import { editorGodot } from './godot-path.ts';
import type { LspProject } from './project.ts';

/** Godot takes a third of a second, so it waits for a pause in the typing. */
const DELAY_MS = 200;

interface Entry {
  path: string;
  project: LspProject;
  conversion: TransformResult;
  timer?: NodeJS.Timeout;
  running?: AbortController;
  /** The output Godot has checked, or is about to. */
  key?: string;
  isDone: boolean;
  /** Kept until Godot has a newer answer, so they don't flicker. */
  diagnostics: TransformDiagnostic[];
}

/** Has Godot check the output of open scripts, from a copy in a temp folder. */
export class GodotChecks {
  private readonly entries = new Map<string, Entry>();
  private readonly runs = new Set<Promise<void>>();
  private readonly notices = new Map<string, string>();
  private readonly changed: (path: string) => void;
  private readonly log: (message: string) => void;
  private tempDir: string | undefined;

  constructor(changed: (path: string) => void, log: (message: string) => void) {
    this.changed = changed;
    this.log = log;
  }

  diagnostics(path: string): readonly TransformDiagnostic[] {
    return this.entries.get(path)?.diagnostics ?? [];
  }

  schedule(path: string, project: LspProject, conversion: TransformResult) {
    const entry: Entry = this.entries.get(path) ?? {
      path,
      project,
      conversion,
      isDone: false,
      diagnostics: [],
    };
    this.entries.set(path, entry);
    Object.assign(entry, { project, conversion });
    if (!project.runsGodot) {
      this.stop(entry);
      entry.diagnostics = [];
      return;
    }
    const { code, sourceMap, diagnostics } = conversion;
    // What the converter refuses is no script Godot could say more about.
    if (!code || diagnostics.some((d) => d.severity === 'error')) {
      this.stop(entry);
      return;
    }
    const key = `${code}\0${sourceMap}`;
    if (key === entry.key) return;
    this.stop(entry);
    entry.key = key;
    entry.timer = setTimeout(() => this.start(entry), DELAY_MS);
  }

  /**
   * A `.gd` changed on disk, so an error about a member of another script may
   * be gone. Also the moment the user has first run the CLI in the project.
   */
  outputsChanged(): void {
    for (const entry of this.entries.values()) {
      if (entry.isDone && entry.diagnostics.length === 0) continue;
      this.stop(entry);
      this.schedule(entry.path, entry.project, entry.conversion);
    }
  }

  forget(path: string): void {
    const entry = this.entries.get(path);
    if (entry) this.stop(entry);
    this.entries.delete(path);
  }

  /** Ends the Godot processes, and waits until they are gone. */
  async dispose(): Promise<void> {
    for (const path of [...this.entries.keys()]) this.forget(path);
    await Promise.all(this.runs);
    if (this.tempDir) rmSync(this.tempDir, { recursive: true, force: true });
    this.tempDir = undefined;
  }

  private stop(entry: Entry): void {
    clearTimeout(entry.timer);
    entry.running?.abort();
    Object.assign(entry, {
      timer: undefined,
      running: undefined,
      key: undefined,
      isDone: false,
    });
  }

  private start(entry: Entry): void {
    const { configDir, rootDir } = entry.project;
    // Asked each time: the user may run the CLI while the editor is open.
    const { path: godotPath, notice } = existsSync(
      join(rootDir, 'project.godot'),
    )
      ? editorGodot(configDir, { rootDir })
      : { notice: `No Godot errors: ${rootDir} has no project.godot.` };
    this.note(configDir, notice);
    if (godotPath === undefined) return;

    const running = new AbortController();
    entry.running = running;
    const run = this.run(entry, godotPath, running.signal)
      .catch((error: unknown) => {
        this.log(`Godot check of ${entry.path} failed: ${String(error)}`);
      })
      .finally(() => this.runs.delete(run));
    this.runs.add(run);
  }

  private async run(
    entry: Entry,
    godotPath: string,
    signal: AbortSignal,
  ): Promise<void> {
    const { path, project, conversion } = entry;
    this.tempDir ??= mkdtempSync(join(tmpdir(), 'tstogd-lsp-'));
    const id = createHash('md5').update(pathKey(path)).digest('hex');
    const name = basename(path).replace(/\.ts$/, '.gd');
    const gdPath = join(this.tempDir, `${id.slice(0, 16)}-${name}`);
    writeFileSync(gdPath, conversion.code);
    const { diagnostics, godotAvailable } = await validateGdFiles({
      gdFiles: [
        {
          path: gdPath,
          sourceMapJson: conversion.sourceMap,
          tsFilePath: path,
        },
      ],
      projectRoot: project.rootDir,
      godotPath,
      signal,
      // An open editor must not start an import or write to the project.
      updateProject: false,
    });
    if (signal.aborted) return;
    if (!godotAvailable) {
      this.note(
        project.configDir,
        diagnostics.map((d) => d.message).join('\n'),
      );
      return;
    }
    entry.isDone = true;
    entry.running = undefined;
    const isSame = (d: TransformDiagnostic): boolean =>
      pathKey(d.file) === pathKey(path);
    entry.diagnostics = diagnostics.filter(isSame);
    this.changed(path);
  }

  /** Say something about a project once, not for each check. */
  private note(configDir: string, notice: string | undefined): void {
    if (!notice || this.notices.get(configDir) === notice) return;
    this.notices.set(configDir, notice);
    this.log(notice);
  }
}
