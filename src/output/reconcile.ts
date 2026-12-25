/**
 * Keeps each generated `.gd` with its script: follows `.ts` files that were
 * renamed, swapped or deleted, a rename that only changes case, and a changed
 * `gdDir`. A `.gd` left behind would declare the same `class_name` as the new
 * one, and one that changes hands would attach another script to scenes.
 *
 * Works from the output manifest, so it makes no difference whether `watch`
 * saw the change or it happened between two runs.
 */

import { existsSync, readFileSync, rmSync, rmdirSync } from 'fs';
import { basename, dirname, join, relative, resolve } from 'path';
import type { ProjectCache } from '../cache/index.ts';
import { tsToGdPath, type GdLayout } from '../config/gd-paths.ts';
import {
  absPathToResPath,
  scriptResPathToOutputFile,
} from '../typings/scene-utils.ts';
import { isInside, pathKey } from '../utils/path-key.ts';
import { readTextFile } from '../utils/text-file.ts';
import { isGone, removeGeneratedTypings } from './adopt.ts';
import { hashText, type OutputManifest } from './manifest.ts';
import { matchSources, type MatchResult } from './match-sources.ts';
import { ScriptMover, type MoveResult, type OutputMove } from './moves.ts';
import { findOldManifests, saveOldManifest } from './old-outputs.ts';
import { applyCase, DiskCase } from './path-case.ts';
import { isIntact, planMoves, type Output } from './plan-moves.ts';
import {
  findReferences,
  toResPath,
  type ReferenceSearch,
} from './script-references.ts';
import {
  describeFileError,
  removeLeftoverTemps,
  withFileRetry,
} from './write-file.ts';

export interface ReconcileOptions {
  manifest: OutputManifest;
  cache: ProjectCache | null;
  layout: GdLayout;
  rootDir: string;
  projectRoot: string;
  typingsDir?: string;
  /** Every `.ts` file of the project, as spelled on disk. */
  sources: string[];
  /** This run converts only some of them, so it removes nothing. */
  partial?: boolean;
  /**
   * `gdDir` is the project's configured one, so outputs of the same sources in
   * another folder are from before it changed. Not for a one-off `--gd-dir`.
   */
  isConfiguredLayout?: boolean;
  /** See `MatchOptions.changed`. */
  changed?: ReadonlySet<string>;
  /** `watch` first saw this source just now. */
  isNew?: (tsPath: string) => boolean;
  /**
   * The source changed, or went, too recently to act on: the other half of a
   * rename may still be coming.
   */
  isRecent?: (tsPath: string) => boolean;
}

export interface ReconcileMessage {
  severity: 'info' | 'warning' | 'error';
  file: string;
  message: string;
}

export interface ReconcileResult {
  messages: ReconcileMessage[];
  /**
   * Sources that must not be converted now, because the `.gd` at their place
   * still belongs to another script. With the reason, or `null` when it is
   * only a matter of waiting.
   */
  held: Map<string, string | null>;
  /** Sources whose `.gd` moved: their typings name its path. */
  moved: string[];
  /** Something was left for later because it changed just now. */
  waiting: boolean;
}

export function reconcileOutputs(options: ReconcileOptions): ReconcileResult {
  return new Reconciler(options).run();
}

class Reconciler {
  private readonly options: ReconcileOptions;
  private readonly search: ReferenceSearch;
  private readonly mover: ScriptMover;
  private readonly sourceKeys: Set<string>;
  private readonly messages: ReconcileMessage[] = [];
  private readonly held = new Map<string, string | null>();
  private readonly moved: string[] = [];

  constructor(options: ReconcileOptions) {
    this.options = options;
    this.sourceKeys = new Set(options.sources.map(pathKey));
    this.search = {
      projectRoot: options.projectRoot,
      skip: (path) => options.manifest.get(path) !== undefined,
    };
    this.mover = new ScriptMover(options.manifest, this.search);
  }

  run(): ReconcileResult {
    const { manifest, partial, layout, changed } = this.options;
    const result = {
      messages: this.messages,
      held: this.held,
      moved: this.moved,
      waiting: false,
    };
    // The whole source folder missing is a disconnected drive or a wrong
    // path, not a decision to delete every script.
    if (!existsSync(layout.tsDir)) return result;
    if (!this.finishEarlierMoves()) return result;

    const old =
      this.options.isConfiguredLayout && !partial
        ? findOldManifests(this.options.projectRoot, layout)
        : [];
    const outputs = this.listOutputs([manifest, ...old]);
    if (!changed) {
      const folders = outputs.map(({ gdPath }) => dirname(gdPath));
      for (const dir of new Set([manifest.gdDir, ...folders])) {
        removeLeftoverTemps(dir);
      }
    }
    const match = this.matchSources(outputs);
    const { moves, removals, ...plan } = planMoves(outputs, match, {
      options: this.options,
      gdPath: (tsPath) => this.gdPath(tsPath),
      show: (path) => this.show(path),
    });
    for (const [source, why] of plan.held) this.held.set(source, why);
    result.waiting = plan.waiting;
    for (const output of plan.missing) {
      this.adoptMoved(output, match.matched.get(output));
      this.forget(output);
    }
    for (const { output, isLink } of plan.released)
      this.release(output, isLink);
    for (const output of removals) this.remove(output, match);
    this.moveAll(moves, match);
    this.reportUnclear(match);
    for (const owner of old) {
      this.finishOld(owner, [...moves.keys(), ...removals]);
    }
    return result;
  }

  private listOutputs(owners: OutputManifest[]): Output[] {
    const { changed, layout } = this.options;
    const diskCase = new DiskCase();
    return owners.flatMap((manifest) =>
      manifest.entries().flatMap(({ gdPath, entry }): Output[] => {
        const isSource = this.sourceKeys.has(pathKey(entry.tsPath));
        // An excluded source keeps its output, and an old folder may list
        // sources from outside `tsDir`.
        if (!isSource && !isGone(entry.tsPath)) return [];
        if (
          manifest !== this.options.manifest &&
          !isInside(entry.tsPath, layout.tsDir)
        ) {
          return [];
        }
        const path =
          changed && !changed.has(entry.tsPath)
            ? gdPath
            : diskCase.spell(gdPath, manifest.gdDir);
        return [{ gdPath: path, entry, manifest }];
      }),
    );
  }

  private matchSources(outputs: Output[]): MatchResult<Output> {
    const { sources, changed, isNew } = this.options;
    return matchSources({
      outputs,
      sources,
      changed,
      isNew: (tsPath) => isNew?.(tsPath) ?? false,
      isUnused: (tsPath) => !existsSync(`${this.gdPath(tsPath)}.uid`),
      readOutput: (output) =>
        existsSync(output.gdPath) && isIntact(output)
          ? readFileSync(output.gdPath, 'utf-8')
          : undefined,
    });
  }

  // ── Moving ────────────────────────────────────────────────

  private finishEarlierMoves(): boolean {
    try {
      const result = this.mover.resume();
      if (result) this.reportReferences(result);
      return true;
    } catch (err) {
      const reason = describeFileError(err);
      for (const tsPath of this.mover.plannedSources()) {
        this.held.set(
          tsPath,
          `Not converted, because its .gd couldn't be moved yet: ${reason}.`,
        );
      }
      return false;
    }
  }

  private moveAll(
    moves: ReadonlyMap<Output, OutputMove>,
    { guessed }: MatchResult<Output>,
  ): void {
    if (moves.size === 0) return;
    const { typingsDir } = this.options;
    let result: MoveResult;
    try {
      result = this.mover.move([...moves.values()]);
    } catch (err) {
      const reason = describeFileError(err);
      for (const { from, entry } of moves.values()) {
        this.held.set(
          entry.tsPath,
          `Not converted, because ${this.show(from)} couldn't be moved to its new place: ${reason}. The next run tries again.`,
        );
      }
      return;
    }
    for (const [output, { from, to, entry }] of moves) {
      const { manifest } = output;
      // The mover brought the manifest of `gdDir` up to date itself.
      if (manifest !== this.options.manifest) manifest.delete(from);
      this.forgetSource(output.entry.tsPath, from);
      this.moved.push(entry.tsPath);
      this.removeEmptyFolders(dirname(from));
      if (typingsDir) {
        applyCase(dirname(this.typingsPath(to, typingsDir)), typingsDir);
      }
      const before = output.entry.tsPath;
      this.report(
        'info',
        to,
        before === entry.tsPath
          ? `Moved ${this.show(from)} -> ${this.show(to)}, the configured place for the output of ${this.show(before)}`
          : `Renamed ${this.show(from)} -> ${this.show(to)}, following ${this.show(before)} -> ${this.show(entry.tsPath)}` +
              (guessed.has(output)
                ? ' (another class, but much the same code)'
                : ''),
      );
    }
    this.reportReferences(result);
  }

  private reportReferences({ updated, manual }: MoveResult): void {
    for (const { file, paths } of updated) {
      this.report(
        'info',
        file,
        `${this.show(file)} now refers to ${paths.join(', ')}`,
      );
    }
    for (const { file, path, to } of manual) {
      this.report(
        'error',
        file,
        `Still refers to ${path}. The script is ${to} now, so change it.`,
      );
    }
  }

  /** Someone moved the `.gd` along with its source, as Godot's editor does. */
  private adoptMoved(output: Output, target: string | undefined): void {
    if (!target) return;
    const to = this.gdPath(target);
    const { manifest } = this.options;
    if (manifest.get(to) || !existsSync(to)) return;
    const code = readFileSync(to, 'utf-8');
    if (!output.manifest.wrote(output.gdPath, code)) return;
    manifest.set(to, {
      ...output.entry,
      tsPath: target,
      gdHash: hashText(code),
    });
  }

  private reportUnclear({ unclear }: MatchResult<Output>): void {
    for (const { output, tsPath, other } of unclear) {
      if (this.held.has(tsPath)) continue;
      this.report(
        'error',
        tsPath,
        `This file had the class ${output.entry.className} when it was last converted, and ${this.show(other)} has it now. ` +
          `Were the files swapped or the classes renamed? tstogd can't tell, so ${this.show(output.gdPath)} keeps its place: ` +
          'scenes that use it get the script that is in this file now. Check them.',
      );
    }
  }

  // ── Removing ──────────────────────────────────────────────

  private remove(output: Output, match: MatchResult<Output>): void {
    const { gdPath, entry } = output;
    try {
      const names = [toResPath(gdPath, this.options.projectRoot)];
      const uidFile = `${gdPath}.uid`;
      const uid = existsSync(uidFile) ? readTextFile(uidFile).trim() : '';
      if (uid) names.push(uid);
      const users = findReferences(names, this.search);
      withFileRetry(() => rmSync(gdPath));
      rmSync(uidFile, { force: true });
      this.forget(output);
      this.removeEmptyFolders(dirname(gdPath));
      const isTaken = !isGone(entry.tsPath);
      const why = isTaken
        ? `${this.show(entry.tsPath)} holds another script now`
        : `${this.show(entry.tsPath)} is gone`;
      this.report(
        'info',
        gdPath,
        `Removed ${this.show(gdPath)}, because ${why}`,
      );
      if (users.length === 0) return;
      const hint = this.newScripts(match, uid);
      for (const file of users) {
        this.report(
          'error',
          file,
          `Still refers to the removed ${names[0]}${uid ? ` (${uid})` : ''}: ${why}.${hint}`,
        );
      }
    } catch (err) {
      // The entry stays, so the next run tries again.
      this.report(
        'warning',
        gdPath,
        `Couldn't clean up after ${this.show(entry.tsPath)}: ${describeFileError(err)}.`,
      );
    }
  }

  /** What to do if the script lives on in one of the new files. */
  private newScripts({ matched }: MatchResult<Output>, uid: string): string {
    const known = new Set(matched.values());
    const fresh = this.options.sources
      .filter((path) => !known.has(path) && !this.isConverted(path))
      .map((path) => this.show(this.gdPath(path)));
    if (fresh.length === 0) return '';
    const names =
      fresh.slice(0, 3).join(' or ') + (fresh.length > 3 ? ' or …' : '');
    return uid
      ? ` If it became ${names}, write ${uid} into the .uid file next to that one.`
      : ` If it became ${names}, change the path to that one.`;
  }

  private isConverted(tsPath: string): boolean {
    return this.options.manifest.get(this.gdPath(tsPath)) !== undefined;
  }

  /** From now on it is the user's own file. */
  private release(output: Output, isLink: boolean): void {
    const { gdPath, entry } = output;
    this.forget(output);
    this.report(
      'warning',
      gdPath,
      `${this.show(gdPath)} was kept, although ` +
        (isGone(entry.tsPath)
          ? `${this.show(entry.tsPath)} is gone: `
          : `the output of ${this.show(entry.tsPath)} goes to another place now: `) +
        (isLink
          ? 'it is reached through a link and lies outside the output folder.'
          : 'it was edited after tstogd generated it. Delete it if you no longer need it.'),
    );
  }

  /** The folder of a generated file, and those above it, unless they are the user's. */
  private removeEmptyFolders(dir: string): void {
    const { tsDir, gdDir, gdSubdir } = this.options.layout;
    const isShared = pathKey(tsDir) === pathKey(gdDir);
    if (isShared && basename(dir) !== gdSubdir) return;
    try {
      for (; isInside(dir, gdDir); dir = dirname(dir)) {
        rmdirSync(dir);
        if (isShared) return;
      }
    } catch {
      /* not empty, or gone already */
    }
  }

  // ── Helpers ───────────────────────────────────────────────

  /** The new manifest first: what neither lists would count as the user's. */
  private finishOld(owner: OutputManifest, outputs: Output[]): void {
    try {
      this.options.manifest.save();
      saveOldManifest(
        owner,
        outputs.filter((o) => o.manifest === owner).map((o) => o.gdPath),
      );
    } catch (err) {
      this.report(
        'warning',
        owner.path,
        `Couldn't update it: ${describeFileError(err)}.`,
      );
    }
  }

  private forget({ gdPath, entry, manifest }: Output): void {
    manifest.delete(gdPath);
    this.forgetSource(entry.tsPath, gdPath);
  }

  /** What was made for the script while it was at `tsPath` and `gdPath`. */
  private forgetSource(tsPath: string, gdPath: string): void {
    const { cache, typingsDir } = this.options;
    if (isGone(tsPath)) cache?.removeTsToGd(tsPath);
    if (typingsDir) {
      removeGeneratedTypings(this.typingsPath(gdPath, typingsDir), typingsDir);
    }
  }

  private typingsPath(gdPath: string, typingsDir: string): string {
    const resPath = absPathToResPath(gdPath, this.options.rootDir);
    return resolve(join(typingsDir, scriptResPathToOutputFile(resPath)));
  }

  private gdPath(tsPath: string): string {
    return tsToGdPath(tsPath, this.options.layout);
  }

  private show(path: string): string {
    return relative(this.options.rootDir, path).replace(/\\/g, '/');
  }

  private report(
    severity: ReconcileMessage['severity'],
    file: string,
    message: string,
  ): void {
    this.messages.push({ severity, file, message });
  }
}
