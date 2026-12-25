/**
 * Starting Godot: one place for every headless run, so each of them is
 * limited in number, killed with everything it started, and reports how it
 * ended. A run that crashed or timed out checked nothing, and its output
 * alone looks like a clean one.
 */

import { execFile, spawn, type ChildProcess } from 'child_process';
import { existsSync } from 'fs';
import { availableParallelism } from 'os';
import { delimiter, isAbsolute, join } from 'path';

export interface GodotRun {
  stdout: string;
  stderr: string;
  /** Exit code; `null` when Godot didn't exit by itself. */
  code: number | null;
  /** Why the run doesn't count: not started, killed, timed out, too much output. */
  failure?: string;
  /** Godot could not be started at all. */
  notStarted?: boolean;
}

export interface RunGodotOptions {
  timeoutMs: number;
  signal?: AbortSignal;
}

const MAX_OUTPUT = 50 * 1024 * 1024;

// ─── Concurrency ─────────────────────────────────────────────

/** Runs at most `max` tasks at a time, the others wait in order. */
export interface Limiter {
  <T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T>;
}

export function createLimiter(max: number): Limiter {
  let active = 0;
  const waiting: Array<() => void> = [];

  const acquire = (signal?: AbortSignal): Promise<void> => {
    if (active < max) {
      active++;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const start = (): void => {
        signal?.removeEventListener('abort', leave);
        resolve();
      };
      const leave = (): void => {
        waiting.splice(waiting.indexOf(start), 1);
        reject(signal!.reason as Error);
      };
      waiting.push(start);
      signal?.addEventListener('abort', leave, { once: true });
    });
  };

  return async (task, signal) => {
    signal?.throwIfAborted();
    await acquire(signal);
    try {
      return await task();
    } finally {
      // Hand the slot over; `active` only drops when nobody waits.
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

/**
 * The slots every Godot process of this Node process shares. A headless
 * Godot keeps one core busy, so half the cores, at most four, leaves the
 * editor responsive.
 */
export const godotLimiter: Limiter = createLimiter(
  Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2))),
);

// ─── Killing ─────────────────────────────────────────────────

/**
 * Kill `child` and the processes it started, by PID. `godotPath` is often a
 * wrapper (Godot's `_console.exe`, a shim, a shell script); killing only the
 * wrapper leaves the real Godot behind. A PID is safe to use until Node has
 * reported the exit of the process.
 */
export async function killTree(child: ChildProcess): Promise<void> {
  const { pid } = child;
  if (pid === undefined || child.exitCode !== null || child.signalCode !== null)
    return;
  if (process.platform === 'win32') {
    const taskkill = join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'taskkill.exe',
    );
    await run(taskkill, ['/PID', String(pid), '/T', '/F']);
  } else {
    const table = await run('ps', ['-A', '-o', 'pid=,ppid=']);
    for (const p of descendants(pid, table)) {
      try {
        process.kill(p, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
  }
  if (child.exitCode === null && child.signalCode === null)
    child.kill('SIGKILL');
}

const running = new Set<ChildProcess>();

/** For a process that must exit now: kill without waiting, or looking deeper. */
export function killRunningGodot(): void {
  for (const child of running) child.kill('SIGKILL');
}

/** PIDs below `root` in a `ps -o pid=,ppid=` table. */
export function descendants(root: number, table: string): number[] {
  const children = new Map<number, number[]>();
  for (const line of table.split('\n')) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (!pid || ppid === undefined) continue;
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  const found: number[] = [];
  const queue = [root];
  while (queue.length > 0) {
    const below = children.get(queue.shift()!) ?? [];
    found.push(...below);
    queue.push(...below);
  }
  return found;
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 10000 }, (_err, out) =>
      resolve(out),
    );
  });
}

// ─── Executable ──────────────────────────────────────────────

/**
 * The file to start for `godotPath`. On Windows:
 * - a bare name is looked up on `PATH` here, because Windows itself looks
 *   in the current folder first, where a project could put its own
 *   `godot.exe`;
 * - Godot's `_console.exe` only starts the `.exe` next to it and passes the
 *   output on. Output goes to a pipe here, so the wrapper adds nothing, and
 *   killing it while it starts leaves a suspended Godot behind.
 */
export function godotExecutable(
  godotPath: string,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (platform !== 'win32') return godotPath;
  let file: string | undefined = godotPath;
  if (!/[\\/]/.test(godotPath)) {
    const names = /\.(exe|com)$/i.test(godotPath)
      ? [godotPath]
      : [`${godotPath}.exe`, `${godotPath}.com`];
    file = (process.env.PATH ?? '')
      .split(delimiter)
      .map((dir) => dir.replace(/^"|"$/g, ''))
      .filter((dir) => isAbsolute(dir))
      .flatMap((dir) => names.map((name) => join(dir, name)))
      .find((path) => existsSync(path));
  }
  if (file === undefined) return undefined;
  const real = file.replace(/[._]console\.exe$/i, '.exe');
  return real !== file && existsSync(real) ? real : file;
}

// ─── Running ─────────────────────────────────────────────────

/**
 * Run Godot headless and wait for it. Never rejects for something Godot did:
 * see `GodotRun.failure`. Rejects only when `signal` aborts.
 */
export function runGodot(
  godotPath: string,
  args: string[],
  options: RunGodotOptions,
): Promise<GodotRun> {
  return godotLimiter(
    () => start(godotPath, ['--headless', ...args], options),
    options.signal,
  );
}

function start(
  godotPath: string,
  args: string[],
  { timeoutMs, signal }: RunGodotOptions,
): Promise<GodotRun> {
  signal?.throwIfAborted();
  const notStarted = (reason: string): GodotRun => ({
    stdout: '',
    stderr: '',
    code: null,
    failure: `could not be started: ${reason}`,
    notStarted: true,
  });
  const file = godotExecutable(godotPath);
  if (file === undefined)
    return Promise.resolve(notStarted(`"${godotPath}" is not on PATH`));

  return new Promise((resolve, reject) => {
    let child: ChildProcess;
    try {
      child = spawn(file, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      resolve(notStarted((err as Error).message));
      return;
    }

    running.add(child);
    child.once('exit', () => running.delete(child));
    child.once('error', () => running.delete(child));
    let settled = false;
    let size = 0;
    const output = { stdout: [] as Buffer[], stderr: [] as Buffer[] };
    const text = (name: 'stdout' | 'stderr'): string =>
      Buffer.concat(output[name]).toString('utf-8');

    const settle = (finish: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      finish();
    };
    /** Kill first, so nothing of this run is left when the caller goes on. */
    const stop = (finish: () => void): void =>
      settle(() => {
        void killTree(child).finally(() => {
          child.stdout?.destroy();
          child.stderr?.destroy();
          finish();
        });
      });
    const fail = (failure: string): void =>
      stop(() =>
        resolve({
          stdout: text('stdout'),
          stderr: text('stderr'),
          code: null,
          failure,
        }),
      );

    const onAbort = (): void => stop(() => reject(signal!.reason as Error));
    const timer = setTimeout(
      () => fail(`did not finish within ${Math.round(timeoutMs / 1000)} s`),
      timeoutMs,
    );
    signal?.addEventListener('abort', onAbort, { once: true });

    for (const name of ['stdout', 'stderr'] as const) {
      child[name]!.on('data', (chunk: Buffer) => {
        if (settled) return;
        size += chunk.length;
        if (size > MAX_OUTPUT) fail('printed more than 50 MB');
        else output[name].push(chunk);
      });
    }
    child.on('error', (err) => settle(() => resolve(notStarted(err.message))));
    child.on('close', (code, killedBy) =>
      settle(() =>
        resolve({
          stdout: text('stdout'),
          stderr: text('stderr'),
          code,
          ...(killedBy ? { failure: `was killed by ${killedBy}` } : {}),
        }),
      ),
    );
  });
}

// ─── Reading the result ──────────────────────────────────────

/**
 * The end of what Godot printed, without its banner: what a user needs to
 * see when the run failed as a whole.
 */
export function outputTail(run: GodotRun): string {
  const lines = `${run.stdout}\n${run.stderr}`
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() && !/^Godot Engine v/.test(line));
  return lines.slice(-10).join('\n');
}

/** `message`, followed by the end of Godot's output when there is any. */
export function describeFailure(what: string, run: GodotRun): string {
  const how = run.failure ?? `exited with code ${formatExitCode(run.code)}`;
  const tail = outputTail(run);
  return `Godot ${how} ${what}.` + (tail ? `\n${tail}` : '');
}

/** Windows reports a crash as an NTSTATUS, which is only known in hex. */
function formatExitCode(code: number | null): string {
  if (code === null) return 'unknown';
  return code > 0xffff ? `0x${code.toString(16).toUpperCase()}` : String(code);
}
