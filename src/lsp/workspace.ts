import { readFileSync } from 'fs';
import { dirname } from 'path';
import { findConfigDir } from '../config/index.ts';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import { closeTypeScript } from '../typescript/index.ts';
import { pathKey } from '../utils/path-key.ts';
import type { TsNoise } from '../checker/ts-diagnostics.ts';
import { GodotChecks } from './godot-checks.ts';
import { LspProject, type LspOptions } from './project.ts';
import { Severity, type Diagnostic } from './protocol.ts';
import type { TextDocument } from './text-document.ts';

/** Codes of what tstogd reports, next to those of TypeScript. */
const CODE = 90000;
const TYPE_ERROR_CODE = 90001;

/** How long a project without open files keeps its memory. */
const IDLE_MS = 60_000;

interface Script {
  readonly document: TextDocument;
  readonly path: string;
  project: LspProject | undefined;
  /** When it was last edited and checked, in `Workspace.now`. */
  editedAt: number;
  checkedAt: number;
  /** Something it depends on changed since. */
  isStale: boolean;
  shape: string | undefined;
  diagnostics: TransformDiagnostic[];
  typescript: TransformDiagnostic[];
  /** Changes whenever its diagnostics may have. */
  revision: number;
}

export interface FileDiagnostics {
  items: Diagnostic[];
  /** Differs when the diagnostics may differ. */
  revision: number;
  isInScope: boolean;
}

export interface WorkspaceEvents {
  /** There are new diagnostics that no edit led to. */
  changed(uri: string): void;
  log(message: string): void;
  /** The project can't be checked at all until the user does something. */
  broken(message: string): void;
}

/** The open files, each checked in the project of its nearest tstogd.json. */
export class Workspace {
  private readonly scripts = new Map<string, Script>();
  private readonly projects = new Map<string, LspProject>();
  private readonly problems = new Map<LspProject, string>();
  private readonly godot: GodotChecks;
  private readonly options: LspOptions;
  private readonly events: WorkspaceEvents;
  private readonly idle = new Map<LspProject, NodeJS.Timeout>();
  /** Counts edits and checks, to tell which came first. */
  private now = 0;
  private revisions = 0;

  constructor(options: LspOptions, events: WorkspaceEvents) {
    this.options = options;
    this.events = events;
    this.godot = new GodotChecks(
      (path) => this.godotAnswered(path),
      events.log,
    );
  }

  // ── What the editor does ────────────────────────────────────

  open(document: TextDocument): void {
    if (document.path === undefined) return;
    const script: Script = {
      document,
      path: document.path,
      project: undefined,
      editedAt: ++this.now,
      checkedAt: 0,
      isStale: true,
      shape: undefined,
      diagnostics: [],
      typescript: [],
      revision: ++this.revisions,
    };
    this.scripts.set(document.uri, script);
    this.assignProject(script);
  }

  edited(uri: string): void {
    const script = this.scripts.get(uri);
    if (!script) return;
    script.editedAt = ++this.now;
    // The last one edited is the one the user looks at; see `next`.
    this.scripts.delete(uri);
    this.scripts.set(uri, script);
  }

  close(uri: string): void {
    const script = this.scripts.get(uri);
    if (!script) return;
    this.scripts.delete(uri);
    this.godot.forget(script.path);
    // From here on the file on disk counts, which nobody watched meanwhile.
    this.reload(script.project);
    if (!isOnDisk(script.document)) this.spoil(script.project, this.now + 1);
    this.unassign(script.project);
  }

  /**
   * Files changed on disk. An open one has its text here already.
   * Returns whether diagnostics may have changed.
   */
  filesChanged(paths: readonly string[]): boolean {
    const isOutput = (path: string): boolean => path.endsWith('.gd');
    if (paths.some(isOutput)) this.godot.outputsChanged();
    const open = new Set(
      [...this.scripts.values()].map((s) => pathKey(s.path)),
    );
    if (paths.every((p) => isOutput(p) || open.has(pathKey(p)))) return false;
    this.reloadAll();
    return true;
  }

  /** Something changed, and nobody knows what. */
  reloadAll(): void {
    for (const project of this.projects.values()) this.reload(project);
    for (const script of this.scripts.values()) {
      this.assignProject(script);
      script.isStale = true;
    }
  }

  // ── Checking ────────────────────────────────────────────────

  /** The scripts whose diagnostics may be out of date, by importance. */
  outdated(): string[] {
    const scripts = [...this.scripts.values()].reverse();
    const waiting = scripts.filter((s) => s.project && this.needsCheck(s));
    const isEdited = (s: Script): boolean => s.editedAt > s.checkedAt;
    return [
      ...waiting.filter(isEdited),
      ...waiting.filter((s) => !isEdited(s)),
    ].map((s) => s.document.uri);
  }

  /**
   * The script to check next so that `uri` gets up to date: itself, or an
   * edited one it may depend on. Undefined when its diagnostics are right.
   */
  nextFor(uri: string): string | undefined {
    const script = this.scripts.get(uri);
    if (!script?.project) return undefined;
    if (this.needsCheck(script)) return uri;
    for (const other of this.scripts.values()) {
      if (
        other.project === script.project &&
        other.editedAt > other.checkedAt &&
        other.editedAt > script.checkedAt
      ) {
        return other.document.uri;
      }
    }
    return undefined;
  }

  check(uri: string): void {
    const script = this.scripts.get(uri);
    const project = script?.project;
    if (!script || !project) return;
    const { editedAt, path } = script;
    script.checkedAt = ++this.now;
    script.isStale = false;
    script.revision = ++this.revisions;
    if (!project.isInScope(path)) {
      // Only its types matter: a declaration, or code beside the scripts.
      script.diagnostics = [];
      script.typescript = [];
      this.shapeChanged(script, script.document.text, editedAt);
      return;
    }
    try {
      const result = project.check(path, this.texts(project));
      script.typescript = result.typescript;
      script.diagnostics = result.conversion.diagnostics;
      this.shapeChanged(script, result.shape, editedAt);
      this.godot.schedule(path, project, result.conversion);
      this.problems.delete(project);
    } catch (error) {
      this.reportProblem(project, error);
    }
  }

  /** What to show for a file, for the text it has now. */
  diagnostics(uri: string): FileDiagnostics {
    const script = this.scripts.get(uri);
    if (!script) return { items: [], revision: 0, isInScope: false };
    const { document, path, revision, project } = script;
    const items = [
      ...script.typescript.map((d) => ({ ...d, isTypeScript: true })),
      ...script.diagnostics,
      ...this.godot.diagnostics(path),
    ].flatMap((d): Diagnostic[] => {
      if (d.severity === 'info' || pathKey(d.file) !== pathKey(path)) return [];
      const range = document.rangeFrom(d.line, d.column);
      const severity =
        d.severity === 'warning' ? Severity.Warning : Severity.Error;
      if ('isTypeScript' in d) {
        const [, code, message] = /^TS(\d+): ([^]*)$/.exec(d.message)!;
        return [
          { range, severity, code: +code!, source: 'ts', message: message! },
        ];
      }
      const code = d.severity === 'type-error' ? TYPE_ERROR_CODE : CODE;
      return [{ range, severity, code, source: 'tstogd', message: d.message }];
    });
    return { items, revision, isInScope: !!project?.isInScope(path) };
  }

  /** Errors of TypeScript that mean nothing in an open script. */
  noise(uri: string): TsNoise[] {
    const script = this.scripts.get(uri);
    const project = script?.project;
    if (!script || !project?.isInScope(script.path)) return [];
    try {
      return project.noise(script.path, this.texts(project));
    } catch (error) {
      this.reportProblem(project, error);
      return [];
    }
  }

  async dispose(): Promise<void> {
    for (const timer of this.idle.values()) clearTimeout(timer);
    this.scripts.clear();
    await this.godot.dispose();
    closeTypeScript();
  }

  // ── Projects ────────────────────────────────────────────────

  private assignProject(script: Script): void {
    const configDir = findConfigDir(dirname(script.path));
    const { project: before } = script;
    if (before && before.configDir === configDir) return;
    script.project = undefined;
    script.shape = undefined;
    script.diagnostics = [];
    script.typescript = [];
    script.revision = ++this.revisions;
    if (before) {
      this.godot.forget(script.path);
      this.unassign(before);
    }
    if (configDir === undefined) return;
    const key = pathKey(configDir);
    let project = this.projects.get(key);
    if (!project) {
      project = new LspProject(configDir, this.options);
      this.projects.set(key, project);
      this.reload(project);
      this.events.log(`Project ${configDir}`);
    }
    clearTimeout(this.idle.get(project));
    this.idle.delete(project);
    script.project = project;
    script.isStale = true;
  }

  /** A script left the project. The last one frees its memory after a while. */
  private unassign(project: LspProject | undefined): void {
    if (!project || this.openIn(project).length > 0) return;
    const timer = setTimeout(() => {
      this.idle.delete(project);
      project.dispose();
      this.problems.delete(project);
      this.projects.delete(pathKey(project.configDir));
      if (this.projects.size === 0) closeTypeScript();
    }, IDLE_MS);
    clearTimeout(this.idle.get(project));
    this.idle.set(project, timer.unref());
  }

  private openIn(project: LspProject): Script[] {
    return [...this.scripts.values()].filter((s) => s.project === project);
  }

  private reload(project: LspProject | undefined): void {
    try {
      project?.reload();
    } catch (error) {
      this.reportProblem(project!, error);
    }
  }

  private reportProblem(project: LspProject, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    if (this.problems.get(project) === message) return;
    this.problems.set(project, message);
    this.events.broken(`${project.configDir}: ${message}`);
  }

  // ── Dependencies ────────────────────────────────────────────

  private needsCheck(script: Script): boolean {
    return script.isStale || script.editedAt > script.checkedAt;
  }

  /** The other scripts see the types of this one, so they need a new check. */
  private shapeChanged(script: Script, shape: string, editedAt: number): void {
    if (shape === script.shape) return;
    script.shape = shape;
    this.spoil(script.project, editedAt, script);
  }

  private spoil(
    project: LspProject | undefined,
    changedAt: number,
    except?: Script,
  ): void {
    for (const script of this.scripts.values()) {
      if (script.project !== project || script === except) continue;
      if (script.checkedAt < changedAt) script.isStale = true;
    }
  }

  private texts(project: LspProject): Map<string, string> {
    const texts = new Map<string, string>();
    for (const { document, path } of this.scripts.values()) {
      if (project.uses(path)) texts.set(path, document.text);
    }
    return texts;
  }

  private godotAnswered(path: string): void {
    for (const script of this.scripts.values()) {
      if (script.path !== path) continue;
      script.revision = ++this.revisions;
      this.events.changed(script.document.uri);
    }
  }
}

function isOnDisk({ path, text }: TextDocument): boolean {
  try {
    return readFileSync(path!, 'utf-8') === text;
  } catch {
    return false;
  }
}
