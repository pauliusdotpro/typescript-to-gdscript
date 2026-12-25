import { TypeScriptStopped } from '../typescript/index.ts';
import { DEBOUNCE_MS, MAX_RETRY_MS, RETRY_MS } from './constants.ts';

/** What happened to the project since the last update. */
export interface Batch {
  /** Sources to convert now. */
  ts: Set<string>;
  /** Scenes, resources, `project.godot` and hand-written declarations. */
  other: Set<string>;
  removed: Set<string>;
}

const emptyBatch = (): Batch => ({
  ts: new Set(),
  other: new Set(),
  removed: new Set(),
});

/**
 * Collects changes until there is a pause, then hands them over together. When
 * the update fails they stay, and it is tried again: no event will come for
 * them once a broken tsconfig.json, say, is repaired.
 */
export class UpdateQueue {
  private readonly update: (batch: Batch) => void;
  private readonly onFailure: (reason: string) => void;
  private pending = emptyBatch();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = RETRY_MS;
  private lastFailure = '';
  /** Until the initial scan is over, changes only pile up. */
  private state: 'collecting' | 'running' | 'stopped' = 'collecting';

  constructor(
    update: (batch: Batch) => void,
    onFailure: (reason: string) => void,
  ) {
    this.update = update;
    this.onFailure = onFailure;
  }

  /** The first update, of everything collected so far. */
  start(): void {
    this.state = 'running';
    this.flush();
  }

  stop(): void {
    this.state = 'stopped';
    if (this.timer) clearTimeout(this.timer);
  }

  add(kind: 'ts' | 'other', file: string): void {
    this.pending.removed.delete(file);
    this.pending[kind].add(file);
  }

  remove(file: string): void {
    this.pending.ts.delete(file);
    this.pending.other.delete(file);
    this.pending.removed.add(file);
  }

  schedule(delay = DEBOUNCE_MS): void {
    if (this.state !== 'running') return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), delay);
  }

  /** Not through the debounce timer: the next save would push it back. */
  scheduleLater(delay: number): void {
    setTimeout(() => this.schedule(0), delay).unref();
  }

  private flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const batch = this.pending;
    this.pending = emptyBatch();
    try {
      this.update(batch);
      this.retryDelay = RETRY_MS;
      this.lastFailure = '';
    } catch (err) {
      for (const file of batch.removed) this.pending.removed.add(file);
      for (const file of batch.ts) this.pending.ts.add(file);
      for (const file of batch.other) this.pending.other.add(file);
      const reason = err instanceof Error ? err.message : String(err);
      const isNew = reason !== this.lastFailure;
      if (isNew) this.onFailure(reason);
      this.lastFailure = reason;
      // There is a new compiler already, so nothing to wait for.
      const isOver = isNew && err instanceof TypeScriptStopped;
      this.scheduleLater(isOver ? 0 : this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
    }
  }
}
