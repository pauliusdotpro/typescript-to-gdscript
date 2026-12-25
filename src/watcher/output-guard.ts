import { existsSync, readFileSync } from 'fs';
import type { OutputManifest } from '../output/manifest.ts';
import { describeFileError } from '../output/write-file.ts';
import { DEBOUNCE_MS } from './constants.ts';

export interface OutputGuardDeps {
  manifest: OutputManifest;
  /** Whether `watch` converts this `.ts`. */
  isConverted(tsPath: string): boolean;
  /** Convert it again; refuses to overwrite an edited `.gd` and says so. */
  convert(tsPath: string): void;
  onChecked(): void;
  onError(reason: string): void;
}

/**
 * Notices a generated `.gd` that was edited by hand when it happens, instead of
 * at the next change of its `.ts`. Most events are the watcher's own writes,
 * and a `convert` in another terminal gives the same output as this process;
 * converting once more tells both from an edit.
 */
export class OutputGuard {
  private readonly deps: OutputGuardDeps;
  private readonly changed = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: OutputGuardDeps) {
    this.deps = deps;
  }

  noteChange(gdPath: string): void {
    this.changed.add(gdPath);
    this.stop();
    this.timer = setTimeout(() => this.check(), DEBOUNCE_MS);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private check(): void {
    const changed = [...this.changed];
    this.changed.clear();
    try {
      this.deps.manifest.refresh();
      const edited = changed.filter((gdPath) => this.isEdited(gdPath));
      if (edited.length === 0) return;
      for (const gdPath of edited) {
        this.deps.convert(this.deps.manifest.get(gdPath)!.tsPath);
      }
      this.deps.onChecked();
    } catch (err) {
      this.deps.onError(describeFileError(err));
    }
  }

  private isEdited(gdPath: string): boolean {
    const { manifest, isConverted } = this.deps;
    const source = manifest.get(gdPath)?.tsPath;
    return (
      source !== undefined &&
      isConverted(source) &&
      existsSync(gdPath) &&
      !manifest.wrote(gdPath, readFileSync(gdPath, 'utf-8'))
    );
  }
}
