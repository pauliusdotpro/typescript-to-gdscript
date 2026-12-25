/**
 * Moves generated `.gd` files with their `.uid` and the references to them.
 *
 * Several scripts may trade places, so every file first steps aside to a
 * temporary name and only then takes its new one. A process killed in between
 * would leave scripts under names nobody looks for and scenes half updated.
 * The plan is therefore written to `.tstogd-moves` first and deleted last, and
 * the next run finishes what it finds there.
 */

import { createHash } from 'crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from 'fs';
import { basename, dirname, join, relative, resolve, sep } from 'path';
import { isReallyInside } from '../utils/path-key.ts';
import { applyCase, wrongCaseFolders } from './path-case.ts';
import { hashText, type OutputEntry, type OutputManifest } from './manifest.ts';
import {
  planReferences,
  RenamedPaths,
  toResPath,
  withNewReferences,
  type ReferenceSearch,
} from './script-references.ts';
import { withFileRetry, writeFileAtomic } from './write-file.ts';

export const MOVE_PLAN = '.tstogd-moves';
/** Godot knows no such extension, so it doesn't look at these files. */
const TEMP_EXTENSION = '.tstogd-move';

export interface OutputMove {
  from: string;
  to: string;
  /** Its new source, and the hashes of what is moved. */
  entry: OutputEntry;
}

export interface MoveResult {
  /** Scenes, resources and project.godot that name the new paths now. */
  updated: Array<{ file: string; paths: string[] }>;
  /** Mentions of an old path that need an edit by hand. */
  manual: Array<{ file: string; path: string; to: string }>;
}

interface PlannedMove {
  from: string;
  to: string;
  source: string;
  className?: string;
  tsHash: string;
  gdHash: string;
}

/** `.tstogd-moves`: paths are relative to its folder. */
interface Plan {
  /** `out`: to the temporary names; `in`: from there to the new ones. */
  phase: 'out' | 'in';
  moves: PlannedMove[];
  /** Old and new `res://` paths. */
  renamed: Array<[string, string]>;
  /** Files with references, and the hash of what they held before. */
  references: Array<{ file: string; before: string }>;
}

const hashBytes = (bytes: Buffer): string =>
  createHash('sha256').update(bytes).digest('hex').slice(0, 16);

/** Never a script without its UID: Godot would make a new one. */
const OUT_ORDER = ['', '.uid'];
const IN_ORDER = ['.uid', ''];

function tempPath(path: string): string {
  return join(dirname(path), `.${basename(path)}${TEMP_EXTENSION}`);
}

export class ScriptMover {
  private readonly manifest: OutputManifest;
  private readonly search: ReferenceSearch;
  private readonly planPath: string;

  constructor(manifest: OutputManifest, search: ReferenceSearch) {
    this.manifest = manifest;
    this.search = search;
    this.planPath = join(manifest.gdDir, MOVE_PLAN);
  }

  /**
   * Move all of `moves` at once. When it throws, either nothing moved or the
   * next `resume` finishes it.
   */
  move(moves: OutputMove[]): MoveResult {
    const renamed = new RenamedPaths([
      ...this.folderRenames(moves),
      ...moves.map(({ from, to }) => [this.res(from), this.res(to)] as const),
    ]);
    const { rewrite, manual } = planReferences(renamed, this.search);
    const plan: Plan = {
      phase: 'out',
      moves: moves.map(({ from, to, entry }) => ({
        from: this.rel(from),
        to: this.rel(to),
        source: this.rel(entry.tsPath),
        className: entry.className,
        tsHash: entry.tsHash,
        gdHash: entry.gdHash,
      })),
      renamed: renamed.pairs(),
      references: rewrite.map(({ file, bytes }) => ({
        file: this.rel(file),
        before: hashBytes(bytes),
      })),
    };
    this.savePlan(plan);
    const result = this.run(plan);
    return { ...result, manual: [...manual, ...result.manual] };
  }

  /** Finish the moves of a run that was killed, if there are any. */
  resume(): MoveResult | undefined {
    const plan = this.readPlan();
    return plan && this.run(plan);
  }

  /** The sources whose outputs wait under a temporary name. */
  plannedSources(): string[] {
    return (this.readPlan()?.moves ?? []).map(({ source }) => this.abs(source));
  }

  private readPlan(): Plan | undefined {
    if (!existsSync(this.planPath)) return undefined;
    try {
      const plan = JSON.parse(readFileSync(this.planPath, 'utf-8')) as Plan;
      const { projectRoot } = this.search;
      // It is in the output folder, where a repository could plant one.
      if (
        plan.moves.every(
          ({ from, to }) => this.isSafe(from) && this.isSafe(to),
        ) &&
        plan.references.every(({ file }) =>
          isReallyInside(this.abs(file), projectRoot),
        )
      ) {
        return plan;
      }
    } catch {
      /* not a plan */
    }
    rmSync(this.planPath, { force: true });
    return undefined;
  }

  private run(plan: Plan): MoveResult {
    if (plan.phase === 'out') {
      this.stepAside(plan);
      plan.phase = 'in';
      this.savePlan(plan);
    }
    this.stepIn(plan);
    const result = this.updateReferences(plan);
    this.updateManifest(plan);
    rmSync(this.planPath, { force: true });
    return result;
  }

  private stepAside(plan: Plan): void {
    const all = plan.moves.flatMap((move) => {
      const from = this.abs(move.from);
      return OUT_ORDER.map((suffix) => [
        from + suffix,
        tempPath(from + suffix),
      ]);
    });
    try {
      for (const [from, temp] of all) {
        if (existsSync(from)) withFileRetry(() => renameSync(from, temp));
      }
    } catch (err) {
      for (const [from, temp] of all.reverse()) {
        if (existsSync(temp) && !existsSync(from)) {
          withFileRetry(() => renameSync(temp, from));
        }
      }
      rmSync(this.planPath, { force: true });
      throw err;
    }
  }

  private stepIn(plan: Plan): void {
    for (const move of plan.moves) {
      const to = this.abs(move.to);
      mkdirSync(dirname(to), { recursive: true });
      applyCase(dirname(to), this.manifest.gdDir);
      for (const suffix of IN_ORDER) {
        const temp = tempPath(this.abs(move.from) + suffix);
        if (!existsSync(temp)) continue;
        // `watch` may have converted the renamed source already.
        if (existsSync(to + suffix)) rmSync(temp);
        else {
          if (suffix === '') touch(temp);
          withFileRetry(() => renameSync(temp, to + suffix));
        }
      }
    }
  }

  private updateReferences(plan: Plan): MoveResult {
    const { projectRoot } = this.search;
    const renamed = new RenamedPaths(plan.renamed);
    const result: MoveResult = { updated: [], manual: [] };
    for (const reference of plan.references) {
      const file = this.abs(reference.file);
      let bytes: Buffer;
      try {
        bytes = readFileSync(file);
      } catch {
        continue; // gone
      }
      // Changed since, by the run that was killed after it got this far, or
      // by the user. Replacing twice would undo a swap.
      if (hashBytes(bytes) !== reference.before) continue;
      const next = withNewReferences(file, bytes, renamed, projectRoot);
      const paths = next.replaced.map((path) => ({
        path,
        to: renamed.get(path)!,
      }));
      try {
        if (next.bytes) writeFileAtomic(file, next.bytes);
        result.updated.push({ file, paths: paths.map(({ to }) => to) });
      } catch {
        // Read-only or locked.
        for (const change of paths) result.manual.push({ file, ...change });
      }
    }
    return result;
  }

  private updateManifest(plan: Plan): void {
    for (const { from } of plan.moves) this.manifest.delete(this.abs(from));
    for (const move of plan.moves) {
      const to = this.abs(move.to);
      // Something newer may have been there already, with its own entry.
      if (!existsSync(to)) continue;
      if (hashText(readFileSync(to, 'utf-8')) !== move.gdHash) continue;
      this.manifest.set(to, {
        tsPath: this.abs(move.source),
        className: move.className,
        tsHash: move.tsHash,
        gdHash: move.gdHash,
      });
    }
    this.manifest.save();
  }

  /**
   * Where only the case of a folder changes, everything in it gets a new path,
   * scripts written by hand as well.
   */
  private folderRenames(moves: OutputMove[]): Array<[string, string]> {
    const renames: Array<[string, string]> = [];
    const { gdDir } = this.manifest;
    for (const dir of new Set(moves.map(({ to }) => dirname(to)))) {
      const wrong = wrongCaseFolders(dir, gdDir);
      if (wrong.length === 0) continue;
      for (const file of listFiles(wrong[0].from)) {
        const to = wrong.reduce(
          (path, folder) =>
            path.startsWith(folder.from + sep)
              ? folder.to + path.slice(folder.from.length)
              : path,
          file,
        );
        renames.push([this.res(file), this.res(to)]);
      }
    }
    return renames;
  }

  private isSafe(rel: string): boolean {
    const path = this.abs(rel);
    return (
      path.endsWith('.gd') &&
      [this.manifest.gdDir, this.search.projectRoot].some((dir) =>
        isReallyInside(path, dir),
      )
    );
  }

  private savePlan(plan: Plan): void {
    writeFileAtomic(this.planPath, JSON.stringify(plan, null, 1));
  }

  private res(path: string): string {
    return toResPath(path, this.search.projectRoot);
  }

  private rel(path: string): string {
    return relative(this.manifest.gdDir, path).replace(/\\/g, '/');
  }

  private abs(rel: string): string {
    return resolve(this.manifest.gdDir, rel);
  }
}

/**
 * Godot rereads the UID of a script only when the script's timestamp, in whole
 * seconds, is another one than before. Two scripts that trade places were
 * often written in the same second.
 */
function touch(path: string): void {
  const next = new Date(Math.max(Date.now(), statSync(path).mtimeMs + 1000));
  utimesSync(path, next, next);
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}
