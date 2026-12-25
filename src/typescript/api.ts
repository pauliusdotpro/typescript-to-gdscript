import type { API, APIOptions } from 'typescript/sync';
import { startCompiler, type Compiler } from './process.ts';

let current: Compiler | undefined;
let getOptions: () => APIOptions | undefined = () => undefined;

/**
 * The compiler, started on first use and shared from then on: one process for
 * a whole run of the CLI. The operating system ends it with this process, and
 * `closeTypeScript` before that. If it ends by itself, this starts another one,
 * and what still needs the old one throws `TypeScriptStopped`.
 */
export function getTypeScript(): API {
  if (!current) {
    const started = startCompiler(getOptions(), () => {
      if (current === started) current = undefined;
    });
    current = started;
  }
  return current.api;
}

/** Whether `api` is the compiler in use, so what came from it is still good. */
export function isInUse(api: API | null): boolean {
  return api !== null && current?.api === api;
}

/**
 * Where the compiler comes from, instead of the native one of the `typescript`
 * package: `{ transport }` is one that runs in this process, such as
 * TypeScript's WebAssembly build (`useWasmTypeScript`). A function is called
 * for each compiler that starts. Closes the one in use.
 */
export function setTypeScriptOptions(
  options: APIOptions | (() => APIOptions) | undefined,
): void {
  closeTypeScript();
  getOptions = typeof options === 'function' ? options : () => options;
}

/**
 * End the compiler process. Every program, node and type that came from it is
 * dead then; the next `getTypeScript` starts another one.
 */
export function closeTypeScript(): void {
  const compiler = current;
  current = undefined;
  compiler?.close();
}
