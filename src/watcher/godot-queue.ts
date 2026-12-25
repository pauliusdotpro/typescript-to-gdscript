import type { TransformDiagnostic } from '../converter/common/index.ts';
import { validateGdProject } from '../godot-validate/index.ts';

export interface GodotQueueOptions {
  projectRoot: string;
  gdDir: string;
  godotPath: string;
  report(diagnostics: TransformDiagnostic[]): void;
  onError(error: Error): void;
}

/**
 * Checks written `.gd` files with Godot, one process at a time: what arrives
 * while one runs is checked together in the next. Only used without the
 * debounced project check, which covers the same files in a run of its own.
 */
export class GodotQueue {
  private readonly options: GodotQueueOptions;
  private pending = new Map<
    string,
    { sourceMapJson?: string; tsFilePath?: string }
  >();
  private running: Promise<void> | null = null;
  private readonly abort = new AbortController();

  constructor(options: GodotQueueOptions) {
    this.options = options;
  }

  add(gdPath: string, tsFilePath: string, sourceMapJson?: string): void {
    this.pending.set(gdPath, { tsFilePath, sourceMapJson });
    // Started a tick later, so the rest of this batch gets in.
    this.running ??= Promise.resolve()
      .then(() => this.drain())
      .finally(() => {
        this.running = null;
      });
  }

  /** Kill the running Godot and wait until it is gone. */
  async stop(): Promise<void> {
    this.pending.clear();
    this.abort.abort();
    await this.running;
  }

  private async drain(): Promise<void> {
    const { projectRoot, gdDir, godotPath } = this.options;
    while (this.pending.size > 0) {
      const sourceMapTable = this.pending;
      this.pending = new Map();
      try {
        const result = await validateGdProject({
          projectRoot,
          gdDir,
          godotPath,
          sourceMapTable,
          signal: this.abort.signal,
        });
        this.options.report(result.diagnostics);
      } catch (err) {
        this.options.onError(err as Error);
      }
    }
  }
}
