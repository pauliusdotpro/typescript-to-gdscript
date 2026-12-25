import type { ChildProcess } from 'child_process';
import { version } from 'typescript';
import { API, type APIOptions } from 'typescript/sync';

/**
 * The compiler ended while it was needed, or had to be ended because it gave
 * no answer. Every program, node and type that came from it is dead;
 * `getTypeScript` starts another one, so most work can simply be done again.
 */
export class TypeScriptStopped extends Error {
  override readonly name = 'TypeScriptStopped';
}

/** Do `work` again with a new compiler if the old one ends meanwhile. */
export function withRestart<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (!(error instanceof TypeScriptStopped)) throw error;
    return work();
  }
}

/** The connection to the compiler, which its API keeps to itself. */
interface Transport {
  requestSync(method: string, payload: string): string;
  requestBinarySync(method: string, payload: Uint8Array): Uint8Array;
  close(): void;
  /** Only there if the compiler is a process. */
  child?: ChildProcess;
}

export interface Compiler {
  readonly api: API;
  /** End it, without waiting for an answer to anything. */
  close(): void;
}

/**
 * Start a compiler that says so when it stops: its requests throw
 * `TypeScriptStopped` then, whatever went wrong, and `onStopped` is called.
 * One that ends between two requests calls `onStopped` right away.
 */
export function startCompiler(
  options: APIOptions | undefined,
  onStopped: () => void,
): Compiler {
  const api =
    options && 'transport' in options
      ? new API(options)
      : startProcess(options);
  const { transport } = (api as unknown as { client: { transport: Transport } })
    .client;
  const { child } = transport;
  const answers = child && watchAnswers(child);
  const ping = transport.requestSync.bind(transport, 'echo', '');
  let hasAnswered = false;
  let isOpen = true;

  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    answers?.stop();
    transport.close();
  };
  const stopped = (cause: unknown): TypeScriptStopped => {
    if (isOpen) {
      close();
      onStopped();
    }
    const reason = cause instanceof Error ? cause.message : String(cause);
    return new TypeScriptStopped(
      answers?.isTooLate()
        ? `TypeScript's compiler gave no answer for ${ANSWER_LIMIT_S} seconds and was ended. ` +
            'If your project needs longer, set the environment variable TSTOGD_COMPILER_TIMEOUT to more seconds.'
        : hasAnswered || !child
          ? `TypeScript's compiler stopped working (${reason}).`
          : startProblem(reason),
      { cause },
    );
  };

  for (const name of ['requestSync', 'requestBinarySync'] as const) {
    const request = transport[name].bind(transport) as (
      method: string,
      payload: unknown,
    ) => unknown;
    (transport as unknown as Record<string, typeof request>)[name] = (
      method,
      payload,
    ) => {
      answers?.expect();
      try {
        const answer = request(method, payload);
        hasAnswered = true;
        return answer;
      } catch (error) {
        // Either the answer was an error, or there is nobody left to answer.
        try {
          ping();
        } catch {
          throw stopped(error);
        }
        throw error;
      } finally {
        answers?.arrived();
      }
    };
  }
  child?.on('error', stopped).once('exit', () => stopped('its process ended'));
  return { api, close };
}

// ─── Start ──────────────────────────────────────────────────

const START_LIMIT_MS = 60_000;

/** `process.getBuiltinModule`, since this file is part of the playground. */
const node = <
  Name extends 'child_process' | 'fs' | 'module' | 'worker_threads',
>(
  name: Name,
) => process.getBuiltinModule(name);

const packageJson = (): string =>
  node('module')
    .createRequire(import.meta.url)
    .resolve('typescript/package.json');

/**
 * An update may replace the package while `watch` or the language server runs.
 * Its compiler doesn't understand the API of another version.
 */
function checkVersion(): void {
  const text = node('fs').readFileSync(packageJson(), 'utf-8');
  const installed = (JSON.parse(text) as { version: string }).version;
  if (installed === version) return;
  throw new Error(
    `TypeScript was updated from ${version} to ${installed} while tstogd was running. Start it again.`,
  );
}

function startProcess(options: APIOptions | undefined): API {
  if (!options || !('tsserverPath' in options)) checkVersion();
  try {
    try {
      return new API(options);
    } catch (error) {
      // TypeScript waits 5 seconds. A virus scanner may take longer to look at
      // the 30 MB of a compiler it doesn't know yet, but does so only once.
      if (!/timed out/.test(String(error))) throw error;
      console.error(
        "Waiting for TypeScript's compiler to start. Security software may be checking it.",
      );
      const tsc = packageJson().replace(/package\.json$/, 'bin/tsc');
      node('child_process').spawnSync(process.execPath, [tsc, '--version'], {
        timeout: START_LIMIT_MS,
        windowsHide: true,
      });
      return new API(options);
    }
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(startProblem(reason), { cause });
  }
}

/** What to do about a compiler that doesn't start. */
function startProblem(reason: string): string {
  const [, missing] = /Unable to resolve (@\S+)\. /.exec(reason) ?? [];
  if (missing) {
    return (
      `TypeScript's compiler for this system is not installed (${missing}). ` +
      'It is an optional dependency, which --omit=optional or a node_modules folder from another system leaves out. ' +
      'Delete node_modules and install again, with optional dependencies: npm install --include=optional'
    );
  }
  return (
    `TypeScript's compiler doesn't start: ${reason}. ` +
    'Its file may be damaged, or security software blocked or removed it. ' +
    'Allow it there, delete node_modules and install again.'
  );
}

// ─── Hanging ────────────────────────────────────────────────

const ANSWER_LIMIT_S = Number(
  globalThis.process?.env?.TSTOGD_COMPILER_TIMEOUT || 60,
);

/**
 * Runs beside this thread, which can do nothing while it waits: no timer, no
 * Ctrl-C. It counts its own seconds, so a sleeping computer isn't a slow answer.
 */
const WATCHDOG = `
const { workerData } = require('node:worker_threads');
const { state, pid, limit } = workerData;
let seconds = 0, last = 0;
setInterval(() => {
  const now = Atomics.load(state, 0);
  seconds = now % 2 === 1 && now === last ? seconds + 1 : 0;
  last = now;
  if (seconds < limit) return;
  Atomics.store(state, 1, 1);
  try { process.kill(pid, 'SIGKILL'); } catch {}
}, 1000);
`;

/** End the process of a compiler that leaves a question unanswered. */
function watchAnswers({ pid }: ChildProcess) {
  // Odd while a request waits for its answer, and different for each one.
  const state = new Int32Array(new SharedArrayBuffer(8));
  const { Worker } = node('worker_threads');
  const worker =
    pid !== undefined && ANSWER_LIMIT_S > 0
      ? new Worker(WATCHDOG, {
          eval: true,
          workerData: { state, pid, limit: ANSWER_LIMIT_S },
        })
      : undefined;
  worker?.unref();
  worker?.on('error', () => {}); // then there is no limit
  return {
    expect: () => void Atomics.add(state, 0, 1),
    arrived: () => void Atomics.add(state, 0, 1),
    isTooLate: () => Atomics.load(state, 1) === 1,
    stop: () => void worker?.terminate(),
  };
}
