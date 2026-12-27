/**
 * Judges the tests of one batch, in a process of its own, as a test may crash
 * the compiler or never end:
 *
 *   bun worker.ts <suite> <batch.json> <results.json> <progress.txt>
 */
import { readFileSync, writeFileSync } from 'fs';
import { SourceMapReader } from '../../../src/sourcemap/index.ts';
import { convert, play, type Judged } from './judge.ts';
import {
  prepareTest262,
  prepareTypescript,
  readTest,
  type SuiteName,
  type SuiteTest,
} from './suites.ts';
import type { Typing } from './types.ts';
import { prepareVariants, type Prepared, type Reduced } from './variants.ts';

export interface TestResult extends Judged {
  path: string;
  skip?: string;
  /** The second pass, in the order missing, any, inferred. */
  second: Judged[];
  /** The third pass: without the statements that have an error. */
  reduced: Judged[];
  /** Forms left out because they no longer do what the test does. */
  dropped: number;
}

export interface Batch {
  first: number;
  tests: (SuiteTest & { isErrorTest: boolean })[];
}

const [suite, batchFile, resultFile, progressFile] = process.argv.slice(2) as [
  SuiteName,
  string,
  string,
  string,
];

/**
 * Tells `run.ts` that this goes on, and which test is at fault when it stops:
 * JavaScript can loop in a way that no timeout ends. Later on it could also be
 * what another test left running, so there it names none.
 */
const at = (index?: number): void =>
  writeFileSync(progressFile, String(index ?? ''));

const REDUCED = ['any', 'inferred'] as const;
const ROUNDS = 8;

/**
 * Many tests check a dozen things in a row, and an error in one hides the
 * others. So whatever has an error goes out, until nothing does. The results
 * are by the number of the test.
 */
async function reduce(
  prepared: readonly Prepared[],
  isDone: (index: number) => boolean,
): Promise<Map<number, Judged[]>> {
  let open: {
    index: number;
    name: string;
    typing: Typing;
    omit: Set<number>;
    last?: Judged;
  }[] = [];
  for (const [index, { throwing }] of prepared.entries()) {
    if (!throwing || isDone(index)) continue;
    at();
    const omit = await throwing();
    for (const typing of REDUCED)
      open.push({
        index,
        name: `R_${index}_${typing}`,
        typing,
        omit: new Set(omit),
      });
  }
  const all = open;
  for (let round = 0; round < ROUNDS && open.length > 0; round++) {
    const reduced = new Map<string, Reduced>();
    for (const { index, name, typing, omit } of open) {
      at();
      const found = await prepared[index]!.without!(omit, typing, name);
      if (found) reduced.set(name, found);
    }
    at();
    const { runnable, maps, refused, warned } = convert([...reduced.values()]);
    const played = await play(
      runnable,
      new Map([...reduced].map(([name, r]) => [name, r.expected])),
      at,
      warned,
    );
    const next: typeof open = [];
    for (const state of open) {
      const { name, omit } = state;
      const form = reduced.get(name);
      if (!form) continue;
      const judged = played.get(name) ?? refused.get(name)!;
      if (judged.verdict !== 'refused')
        state.last = { ...judged, source: form.godot };
      const lines = played.has(name)
        ? await sourceLines(judged.lines ?? [], maps.get(name)!)
        : (judged.lines ?? []);
      // What it was warned about may hide another difference.
      if (judged.verdict === 'warned') lines.push(...judged.warnedLines!);
      const before = omit.size;
      for (const line of lines) {
        const statement = form.statements[line - 1];
        if (statement !== undefined) omit.add(statement);
      }
      if (
        omit.size > before &&
        ['refused', 'fails', 'warned'].includes(judged.verdict)
      )
        next.push(state);
    }
    open = next;
  }
  const results = new Map<number, Judged[]>();
  for (const { index, last } of all) {
    if (last) results.set(index, [...(results.get(index) ?? []), last]);
  }
  return results;
}

async function sourceLines(
  lines: readonly number[],
  map: string,
): Promise<number[]> {
  const reader = await SourceMapReader.fromJSON(map);
  return lines.map((line) => reader.originalPositionFor(line, 200)?.line ?? 0);
}

if (import.meta.main) {
  // Of a test: its promises are its own business.
  process.on('unhandledRejection', () => {});
  const { first, tests } = JSON.parse(readFileSync(batchFile, 'utf8')) as Batch;
  const prepared: Prepared[] = [];
  for (const [index, test] of tests.entries()) {
    at(index);
    const source = readTest(test);
    const preparation =
      suite === 'test262'
        ? prepareTest262(source)
        : prepareTypescript(source, test.path, test.isErrorTest);
    prepared.push(await prepareVariants(suite, preparation, first + index));
  }
  at();
  const { runnable, refused, warned } = convert(
    prepared.flatMap((p) => p.variants),
  );
  const expected = new Map(
    prepared.flatMap((p) =>
      p.variants.map(({ name }) => [name, p.expected!] as const),
    ),
  );
  const judged = new Map([
    ...refused,
    ...(await play(runnable, expected, at, warned)),
  ]);
  const reduced = await reduce(prepared, (index) =>
    prepared[index]!.variants.some(({ name }) =>
      ['passed', 'silent'].includes(judged.get(name)!.verdict),
    ),
  );
  const results = tests.map(({ path }, index): TestResult => {
    const { skip, syntaxError, variants, dropped } = prepared[index]!;
    const less = reduced.get(index) ?? [];
    if (skip !== undefined)
      return {
        path,
        verdict: 'skipped',
        skip,
        second: [],
        reduced: less,
        dropped,
      };
    if (syntaxError !== undefined) {
      return {
        path,
        verdict: 'refused',
        by: 'typescript',
        messages: [syntaxError],
        second: [],
        reduced: [],
        dropped,
      };
    }
    const [main, ...second] = variants.map((v) => ({
      ...judged.get(v.name)!,
      source: v.godot,
    }));
    return { path, ...main!, second, dropped, reduced: less };
  });
  writeFileSync(resultFile, JSON.stringify(results));
  process.exit(0);
}
