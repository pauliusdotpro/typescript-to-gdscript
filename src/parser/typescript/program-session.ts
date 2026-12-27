import * as ts from '../../typescript/index.ts';

type SyntheticProgram = ts.Program<ts.SyntheticProjectId>;

/**
 * A program followed through the changes of its files. Each new version costs
 * a fraction of the first: the compiler reads the files again, but parses only
 * those with a new text. An import that failed to resolve is looked up again.
 *
 * There is one version at a time. A new one ends the one before, with the
 * types and symbols that came from it (its syntax trees stay good), so nobody
 * may hold on to a program across an update.
 */
export class ProgramSession {
  private api: ts.API | null = null;
  private snapshot: ts.Snapshot | null = null;
  /** The program created last. */
  latest: SyntheticProgram | null = null;
  private rootFiles: string[] = [];
  private compilerOptions: ts.RawCompilerOptions = {};
  private readonly files: ReadonlyMap<string, string> | undefined;

  /** `files` of `path → text` take the place of the disk. */
  constructor(files?: ReadonlyMap<string, string>) {
    this.files = files;
  }

  /** Whether the latest program still lives in the compiler in use. */
  get isUsable(): boolean {
    return this.snapshot !== null && ts.isInUse(this.api);
  }

  createProgram(
    rootFiles: string[],
    compilerOptions: ts.RawCompilerOptions,
  ): ts.Program {
    try {
      return this.update(rootFiles, compilerOptions);
    } catch (error) {
      // Not only when the compiler stopped: updating a program may fail where
      // making it anew does not. A fresh compiler tells.
      if (!this.snapshot && !(error instanceof ts.TypeScriptStopped)) {
        throw error;
      }
      this.forget();
      ts.closeTypeScript();
      return this.update(rootFiles, compilerOptions);
    }
  }

  private update(
    rootFiles: string[],
    compilerOptions: ts.RawCompilerOptions,
  ): ts.Program {
    if (!ts.isInUse(this.api)) this.forget();
    this.api = ts.getTypeScript();

    const before = this.snapshot;
    const id = this.latest?.id;
    const program = { rootFiles, compilerOptions };
    const next =
      before && id
        ? before.update({
            reconfigurePrograms: [{ id, ...program }],
            // Events for changed files may still be on their way, so the
            // compiler looks at each file itself.
            fileNotifications: { invalidateAll: true },
          })
        : this.api.createSnapshot({
            createPrograms: [program],
            fileSystem:
              this.files && ts.createFileSystem(ts.wellFormed(this.files)),
          });
    this.snapshot = next;
    if (next !== before) before?.dispose();
    this.latest =
      (id && next.getProgram(id)) ??
      next.operation.createdPrograms?.[0] ??
      null;
    if (!this.latest) throw new Error('TypeScript made no program');
    this.rootFiles = rootFiles;
    this.compilerOptions = compilerOptions;
    return this.latest;
  }

  /**
   * Run `use` on the latest program as it is with the `texts` of `path → text`
   * in place of what is on disk, such as the unsaved buffers of an editor.
   * That version is gone afterwards. `roots` are those of `texts` that belong
   * to the program even if nothing imports them.
   */
  withTexts<T>(
    texts: ReadonlyMap<string, string>,
    use: (program: ts.Program) => T,
    roots: Iterable<string> = texts.keys(),
  ): T {
    const { snapshot, latest } = this;
    if (!snapshot || !latest) throw new Error('No program was created yet');
    // The new version shares the files that this one has handed out. Others it
    // would fetch itself, every time, and nobody could keep what was found out
    // about them.
    ts.getCodeFiles(latest);
    const { compilerOptions } = this;
    const rootFiles = [...new Set([...this.rootFiles, ...roots])];
    const changed = snapshot.update({
      fileSystem: ts.createFileSystemLayer(ts.wellFormed(texts)),
      reconfigurePrograms: [{ id: latest.id, rootFiles, compilerOptions }],
    });
    try {
      return use(changed.getProgram(latest.id) ?? latest);
    } finally {
      if (changed !== snapshot) changed.dispose();
    }
  }

  /** Let the compiler free the memory of the program. */
  dispose(): void {
    try {
      this.snapshot?.dispose();
    } catch {
      /* its process has ended */
    }
    this.forget();
  }

  private forget(): void {
    this.api = null;
    this.snapshot = null;
    this.latest = null;
  }
}
