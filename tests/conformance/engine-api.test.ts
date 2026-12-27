import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { GodotProject } from '../godot-project.ts';
import { generateCode, type Generated } from './engine-api-code.ts';
import { compile, type Refusal } from './engine-api-compile.ts';
import { compareWithEngine } from './engine-api-diff.ts';
import { dumpEngineApi, type EngineApi } from './engine-api-dump.ts';
import {
  EXPLAINED,
  labelOf,
  REFUSED,
  WRONG_RESULTS,
  WRONG_TYPINGS,
} from './engine-api-known.ts';
import { ENGINE_API_NUMBERS } from './engine-api-numbers.ts';
import { readProperties } from './engine-api-properties.ts';
import {
  callsOf,
  kindsOf,
  parseResults,
  RUN_API,
  runCode,
  type Call,
  type CallResult,
} from './engine-api-run.ts';
import { NOT_CALLED } from './engine-api-samples.ts';
import { readTypings, type Typings } from './engine-api-typings.ts';

/**
 * Everything the engine has, from TypeScript: the typings against what this
 * Godot reports about itself, code that uses all of it, and the types the
 * methods of the value types and the global functions really give.
 */
const project = new GodotProject('engine-api');
const running = new GodotProject('engine-api-run');
afterAll(() => {
  project.remove();
  running.remove();
});

let api: EngineApi;
let typings: Typings;
let differences: string[];
let details: Map<string, string>;
beforeAll(async () => {
  api = await dumpEngineApi(project);
  typings = readTypings();
  const all = compareWithEngine(api, typings);
  differences = all.map(labelOf);
  details = new Map(all.map((d) => [labelOf(d), d.detail]));
}, 120_000);

const sorted = (list: Iterable<string>) => [...new Set(list)].sort();

describe('the typings and the engine', () => {
  it('are the same, except for what is explained', () => {
    expect(api.classes.length).toBeGreaterThan(1000);
    const unexplained = differences.filter(
      (d) => !EXPLAINED.some((e) => e.matches.test(d)),
    );
    const fresh = unexplained.filter((d) => !WRONG_TYPINGS[d]);
    expect(fresh.map((d) => `${d}: ${details.get(d)}`)).toEqual([]);
    // One that is missing here is fixed: take it out of `WRONG_TYPINGS`.
    expect(sorted(unexplained)).toEqual(sorted(Object.keys(WRONG_TYPINGS)));
  });

  it('have every difference that is explained', () => {
    const unused = EXPLAINED.filter(
      (e) => !differences.some((d) => e.matches.test(d)),
    );
    expect(unused.map((e) => String(e.matches))).toEqual([]);
  });
});

describe('TypeScript that uses the whole engine', () => {
  let generated: Generated;
  let refusals: Refusal[];
  beforeAll(async () => {
    generated = generateCode(api, typings);
    refusals = await compile(generated.files, project);
  }, 240_000);

  it('converts, and Godot accepts it', () => {
    const fresh = refusals.filter(({ where }) => !REFUSED[where]);
    expect(fresh.map((r) => `${r.where}: ${r.by}: ${r.message}`)).toEqual([]);
    // One that is missing here is fixed: take it out of `REFUSED`.
    expect(sorted(refusals.map((r) => r.where))).toEqual(
      sorted(Object.keys(REFUSED)),
    );
  });

  it('is as much as the docs say', () => {
    expect(generated.counts).toEqual(ENGINE_API_NUMBERS.compiled);
  });
});

describe('running the engine', () => {
  let calls: Call[];
  let results: CallResult[];
  beforeAll(async () => {
    calls = callsOf(api, typings);
    running.write('run_api.gd', RUN_API);
    running.write('count.txt', String(calls.length));
    expect(
      await compile(new Map([['ApiRun', runCode(calls, 'ApiRun')]]), running),
    ).toEqual([]);
    const run = await running.run(['--script', 'res://run_api.gd'], 120_000);
    results = parseResults(run.stdout);
  }, 240_000);

  it('calls every method of the value types and every global function', () => {
    expect(results.length).toBe(calls.length);
    const called = new Set(calls.map((c) => c.what));
    const all = [
      ...api.builtin_classes.flatMap((c) =>
        (c.methods ?? []).map((m) => `${c.name}.${m.name}`),
      ),
      ...api.utility_functions.map((f) => f.name),
    ];
    // `gd.typeof` is not in the typings under its own name; the generated code has it.
    const missing = all.filter(
      (name) => !called.has(name) && !NOT_CALLED[name],
    );
    expect(missing).toEqual(['typeof']);
    const withoutError = new Set(
      calls.filter((_, i) => results[i]!.errors === '').map((c) => c.what),
    );
    expect([...called].filter((name) => !withoutError.has(name))).toEqual([]);
  });

  it('gives the types that TypeScript declares', () => {
    const wrong = calls.flatMap(({ what, expression, declared }, i) => {
      const { kind } = results[i]!;
      const kinds = kindsOf(declared);
      return !kinds || kinds.includes(kind)
        ? []
        : [{ what, text: `${expression}: ${declared}, but is ${kind}` }];
    });
    expect(
      wrong.filter((w) => !WRONG_RESULTS[w.what]).map((w) => w.text),
    ).toEqual([]);
    // One that is missing here is fixed: take it out of `WRONG_RESULTS`.
    expect(sorted(wrong.map((w) => w.what))).toEqual(
      sorted(Object.keys(WRONG_RESULTS)),
    );
  });

  it('gives properties of the types that TypeScript declares', async () => {
    const { read, wrong } = await readProperties(api, typings, running);
    expect(wrong).toEqual([]);
    expect({
      'methods and functions': new Set(calls.map((c) => c.what)).size,
      calls: calls.length,
      'properties of new objects': read,
    }).toEqual(ENGINE_API_NUMBERS.run);
  }, 120_000);
});
