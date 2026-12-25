/**
 * Writes to files that Godot, an editor or a virus scanner may have open.
 */

import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { basename, dirname, join } from 'path';

/** What Windows reports while another process holds the file. */
const LOCK_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
/** About 0.3 s in all: scanners let go within that, an editor's lock doesn't. */
const RETRY_DELAYS_MS = [20, 40, 80, 160];

function errorCode(err: unknown): string | undefined {
  return (err as NodeJS.ErrnoException | undefined)?.code;
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Run a file operation, again for a moment when the file is locked. */
export function withFileRetry<T>(operation: () => T): T {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return operation();
    } catch (err) {
      if (!LOCK_CODES.has(errorCode(err) ?? '')) throw err;
      sleepSync(delay);
    }
  }
  return operation();
}

/** Throws when an existing file is read-only. */
export function assertWritable(path: string): void {
  try {
    accessSync(path, constants.W_OK);
  } catch (cause) {
    throw new Error('the file is read-only', { cause });
  }
}

let tmpCounter = 0;

/**
 * Replace `path` in one step (temp file + rename), so a reader never sees half
 * a file and a failed write leaves the old content. The temp file is hidden,
 * which Godot's scanner skips; the script's `.uid` is a separate file, so the
 * rename doesn't touch it.
 *
 * A read-only target is refused: a rename would replace it anyway on POSIX,
 * but the flag says somebody (a version control tool, say) doesn't want that.
 */
export function writeFileAtomic(path: string, content: string | Buffer): void {
  let target = path;
  let mode: number | undefined;
  if (existsSync(path)) {
    // Through a symlink, or the rename would replace the link itself.
    target = realpathSync(path);
    mode = statSync(target).mode;
    assertWritable(target);
  } else {
    mkdirSync(dirname(path), { recursive: true });
  }
  const tmp = join(
    dirname(target),
    `.${basename(target)}.${process.pid}-${tmpCounter++}.tmp`,
  );
  try {
    writeFileSync(tmp, content);
    if (mode !== undefined) chmodSync(tmp, mode);
    withFileRetry(() => renameSync(tmp, target));
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Delete the temp files in `dir` whose process was killed before the rename.
 */
export function removeLeftoverTemps(dir: string): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const pid = /^\..+\.(\d+)-\d+\.tmp$/.exec(name)?.[1];
    if (pid === undefined || isRunning(Number(pid))) continue;
    try {
      rmSync(join(dir, name));
    } catch {
      /* the next run tries again */
    }
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return errorCode(err) !== 'ESRCH';
  }
}

/** Why a file operation failed, for a message to the user. */
export function describeFileError(err: unknown): string {
  if (LOCK_CODES.has(errorCode(err) ?? '')) {
    return `another program has it open, or access is denied (${errorCode(err)})`;
  }
  return err instanceof Error ? err.message : String(err);
}
