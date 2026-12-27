import { randomBytes } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { resolveGodotPath } from '../src/config/index.ts';
import {
  readIndexState,
  updateIndex,
} from '../src/godot-validate/class-index.ts';
import {
  describeFailure,
  runGodot,
  type GodotRun,
} from '../src/godot-validate/run-godot.ts';

/**
 * A throwaway Godot project, for tests that RUN GDScript. Remove it in
 * `afterAll`.
 */
export class GodotProject {
  readonly dir: string;

  constructor(label: string) {
    this.dir = join(
      tmpdir(),
      `tstogd-${label}-${randomBytes(4).toString('hex')}`,
    );
    this.write('project.godot', 'config_version=5\n');
  }

  /** Write a file at a path relative to the project. */
  write(file: string, text: string): void {
    const path = join(this.dir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }

  /**
   * Make every `class_name` known, which an `--import` would do in a Godot run
   * of its own.
   */
  async registerClasses(): Promise<void> {
    this.write('.godot/global_script_class_cache.cfg', 'list=[]\n');
    const problem = await updateIndex(await readIndexState(this.dir), {
      projectRoot: this.dir,
      godotPath: resolveGodotPath(),
      notice: () => {},
    });
    if (problem !== undefined) throw new Error(problem);
  }

  /** Run Godot in the project; `failure` and `code` tell how it ended. */
  start(args: string[], timeoutMs = 60_000): Promise<GodotRun> {
    return runGodot(resolveGodotPath(), ['--path', this.dir, ...args], {
      timeoutMs,
    });
  }

  /**
   * Run Godot in the project. Throws when it can't be started, crashes or
   * doesn't finish, for example because a script stopped before its `quit()`.
   */
  async run(args: string[], timeoutMs?: number): Promise<GodotRun> {
    const run = await this.start(args, timeoutMs);
    if (run.failure !== undefined || run.code !== 0) {
      throw new Error(describeFailure(`with ${args.join(' ')}`, run));
    }
    return run;
  }

  remove(): void {
    rmSync(this.dir, { recursive: true, force: true });
  }
}

/**
 * Read a line that a script printed with
 * `Marshalls.utf8_to_base64(JSON.stringify(value))`. The base64 keeps every
 * character and line break of a string.
 */
export function parseGodotJson(base64: string): unknown {
  const json = Buffer.from(base64, 'base64').toString('utf8');
  // Godot escapes a vertical tab as `\v`, which JSON does not have, and leaves
  // the other control characters as they are.
  return JSON.parse(
    json
      .replace(/\\[\\v]/g, (m) => (m === '\\v' ? '\\u000b' : m))
      .replace(
        /\p{Cc}/gu,
        (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
      ),
  );
}
