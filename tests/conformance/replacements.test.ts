import { beforeAll, describe, expect, it } from 'bun:test';
import { resolveRegistry } from '../../src/config/index.ts';
import { toCase, type Case } from '../runtime/case.ts';
import { runInJavaScript } from '../runtime/js-oracle.ts';
import { runCases, type Outcome } from '../runtime/run-cases.ts';
import { AREAS } from './areas/index.ts';
import type { Check } from './replacements/check.ts';
import { REPLACEMENTS } from './replacements/index.ts';

/**
 * A note of the library says what to write instead of something in JavaScript.
 * Each of these runs in Godot here, with ordinary and unusual values, beside
 * the original.
 */
const checks = Object.entries(REPLACEMENTS).flatMap(([feature, given]) =>
  ([given].flat() as Check[]).map((check, i) => ({
    id: `${feature}_${i}`,
    feature,
    check,
  })),
);

const caseOf = (
  id: string,
  { given, values, members = '' }: Check,
  code: string,
  top: string,
): Case =>
  toCase(id, {
    async: true,
    top,
    members: `${members}
  async pause(): Promise<int> { return 1; }
  async wait() { await (Engine.get_main_loop() as SceneTree).process_frame; }
  async f(${given}): Promise<unknown> {
    await this.pause();
    ${/\breturn\b/.test(code) ? code : `return ${code};`}
  }`,
    run: `const out: any[] = [];\n${values.map((v) => `out.append(await this.f(${v}));`).join('\n')}\nreturn out;`,
  });

/** The last digits may differ: Godot uses the C library of its system. */
function isClose(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => isClose(x, b[i]));
  }
  // Whether zero is negative makes no difference here.
  const text = (x: unknown) => JSON.stringify(x === '<-0>' ? 0 : x);
  return text(a) === text(b);
}

let outcomes: Map<string, Outcome>;

beforeAll(async () => {
  outcomes = await runCases(
    checks.map(({ id, check }) => caseOf(id, check, check.godot, '')),
  );
}, 300_000);

describe('what the notes tell to write instead', () => {
  it.each(checks)('$id', async ({ id, check }) => {
    const { messages, value } = outcomes.get(id)!;
    expect(messages ?? []).toEqual([]);
    const given = value as unknown[];
    const wanted = check.js
      ? ((await runInJavaScript(
          caseOf(id, check, check.js, 'const NAN = NaN, INF = Infinity;'),
        )) as unknown[])
      : [check.expect];
    const problems = check.values.flatMap((v, i) => {
      const differs = Object.hasOwn(check.differs, v);
      const right = differs ? check.differs[v] : wanted[i];
      if (differs && isClose(given[i], wanted[i]))
        return [`${v}: no longer differs`];
      return isClose(given[i], right)
        ? []
        : [`${v}: ${JSON.stringify(given[i])}, not ${JSON.stringify(right)}`];
    });
    expect(problems).toEqual([]);
  });

  /** These log an error, which would count as one of the check. */
  const LOGS_AN_ERROR = ['push_error'];

  it('are all tried', () => {
    const { classes, globalFunctions, globalConstants } =
      resolveRegistry().getData();
    const names = new Set([
      ...globalFunctions,
      ...globalConstants,
      ...Object.entries(classes).flatMap(([name, { methods }]) => [
        name,
        ...methods,
      ]),
    ]);
    const problems: string[] = [];
    for (const [id, { note = '' }] of Object.values(AREAS)
      .filter(({ section }) => section === 'library')
      .flatMap(({ features }) => Object.entries(features))) {
      const code = ([REPLACEMENTS[id] ?? []].flat() as Check[])
        .map((c) => `${c.godot} ${c.members ?? ''}`)
        .join(' ');
      for (const [, quoted] of note.matchAll(/`([^`]+)`/g)) {
        for (const [, call, word] of quoted!.matchAll(
          /(\w+)(?=\()|\b([A-Z]\w+)\b/g,
        )) {
          const name = call ?? word!;
          if (
            names.has(name) &&
            !LOGS_AN_ERROR.includes(name) &&
            !new RegExp(`\\b${name}\\b`).test(code)
          )
            problems.push(`${id}: ${name}`);
        }
      }
    }
    const features = new Set(
      Object.values(AREAS).flatMap((area) => Object.keys(area.features)),
    );
    problems.push(
      ...Object.keys(REPLACEMENTS).filter((id) => !features.has(id)),
    );
    expect(problems).toEqual([]);
  });
});
