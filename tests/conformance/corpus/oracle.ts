import vm from 'vm';
import ts from 'typescript-6';
import { isDeepStrictEqual } from 'util';
import { GODOT_NAMES_JS, RECORDER_JS } from './recorder.ts';

export type Records = unknown[][];

export interface JsRun {
  records?: Records;
  /** Why there are none: what it threw. */
  error?: string;
}

export function withoutTypes(text: string): string {
  return ts.transpileModule(text, {
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.CommonJS,
      useDefineForClassFields: true,
      verbatimModuleSyntax: false,
      experimentalDecorators: false,
      removeComments: true,
    },
  }).outputText;
}

/** Runs a script as it is, or `new <main>().run()` of an adapted one. */
export async function runJs(
  script: string,
  { main, finishes = false }: { main?: string; finishes?: boolean } = {},
): Promise<JsRun> {
  const context = vm.createContext({ exports: {}, module: {} });
  const records = () =>
    JSON.parse(vm.runInContext('RecX.records()', context) as string) as Records;
  try {
    vm.runInContext(RECORDER_JS + (main ? GODOT_NAMES_JS : ''), context);
    const run = main
      ? `(function () {${script}\n return new ${main}().run(); })()`
      : `"use strict";${script}`;
    const result: unknown = vm.runInContext(run, context, { timeout: 500 });
    if (main) await inTime(result);
    if (finishes) await inTime(vm.runInContext('RecX.finished', context));
    else if (!main) await new Promise((resolve) => setTimeout(resolve, 0));
    return { records: records() };
  } catch (error) {
    return { error: String((error as Error)?.message ?? error) };
  }
}

async function inTime(promise: unknown): Promise<void> {
  let timer: Timer | undefined;
  await Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('it never finishes')), 500);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Without the order of `done`, which only the engine decides. */
export function sameRecords(a: Records, b: Records): boolean {
  const strip = (records: Records) =>
    records.filter(([kind]) => kind !== 'done');
  return isDeepStrictEqual(strip(a), strip(b));
}
