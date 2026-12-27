import { isDeepStrictEqual } from 'util';
import { toCase, type CaseSource } from '../../runtime/case.ts';
import { runInJavaScript } from '../../runtime/js-oracle.ts';
import { runCases, type Outcome } from '../../runtime/run-cases.ts';

/** More of Godot than `js-oracle.ts` has, for generated programs. */
const MORE_GODOT = `
const waiting = [];
const process_frame = { then(go) {
  waiting.push(go);
  if (waiting.length === 1) {
    let left = 50;
    const tick = () => {
      if (left-- > 0) return void Promise.resolve().then(tick);
      for (const next of waiting.splice(0)) next(null);
    };
    tick();
  }
} };
globalThis.Engine = { get_main_loop: () => ({ process_frame }) };
globalThis.gd = {
  orNull: (value) => value ?? null,
  signal: () => {
    const all = [];
    const next = [];
    return {
      connect(f) { all.push(f); },
      disconnect(f) { all.splice(all.indexOf(f), 1); },
      emit(...args) {
        for (const f of [...all]) f(...args);
        for (const go of next.splice(0)) go(args.length > 1 ? args : args[0] ?? null);
      },
      then(go) { next.push(go); },
    };
  },
};
JSON.parse_string = JSON.parse;
for (const [name, value] of Object.entries({
  append(x) {
    if (this.length > 5000) throw new Error('too much');
    this.push(x);
  },
  any(f) { return this.some((x) => f(x)); },
  all(f) { return this.every((x) => f(x)); },
  sort_custom(f) { this.sort((a, b) => (f(a, b) ? -1 : f(b, a) ? 1 : 0)); },
})) {
  Object.defineProperty(Array.prototype, name, { value, configurable: true });
}
`;

export interface Comparison {
  /** `stopped`: Godot crashed. `invalid`: the program is no proper one. */
  kind: 'same' | 'different' | 'refused' | 'stopped' | 'invalid';
  /** What it says, or what both give. */
  detail: string;
  godot?: unknown;
  javascript?: unknown;
}

/**
 * What JavaScript needs where the converter refuses it. `this.x` in the
 * accessor of `x` is the field behind it in GDScript, and never ends here.
 */
function forJavaScript(source: string): string {
  return source
    .replaceAll('/*super*/', 'super();')
    .replaceAll('/*own*/', '_own_')
    .replace(/\/\*js (.*?)\*\//g, '$1');
}

/** Runs the programs in both languages. */
export async function compare(
  programs: readonly { id: string; source: CaseSource }[],
): Promise<Map<string, Comparison>> {
  const results = new Map<string, Comparison>();
  const cases = programs.map(({ id, source }) => toCase(id, source));
  const expected = new Map<string, unknown>();
  // First, as a program that never ends there would keep Godot for a minute.
  for (const one of cases) {
    try {
      const value = await runInJavaScript({
        ...one,
        source: MORE_GODOT + forJavaScript(one.source),
        files: Object.fromEntries(
          Object.entries(one.files).map(([name, text]) => [
            name,
            forJavaScript(text),
          ]),
        ),
      });
      expected.set(one.id, withoutMinusZero(value));
    } catch (error) {
      results.set(one.id, { kind: 'invalid', detail: String(error) });
    }
  }
  const outcomes = await runCases(cases.filter(({ id }) => expected.has(id)));
  for (const [id, javascript] of expected) {
    results.set(id, judge(outcomes.get(id), javascript));
  }
  return results;
}

/**
 * An int has no `-0`, which JavaScript gives for `0 * -3` and `-4 % 2`. That
 * is known, and too common to leave out of the programs.
 */
function withoutMinusZero(value: unknown): unknown {
  if (value === '<-0>') return 0;
  if (Array.isArray(value)) return value.map(withoutMinusZero);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [key, withoutMinusZero(v)]),
  );
}

function judge(outcome: Outcome | undefined, javascript: unknown): Comparison {
  if (outcome === undefined) return { kind: 'invalid', detail: 'not run' };
  if (outcome.messages !== undefined) {
    const detail = `${outcome.reported ?? 'it stops Godot'}: ${outcome.messages.join('\n')}`;
    // Conditions that contradict each other leave a value the type `never`.
    // The generator can't know, so such a program is none.
    const isNever = detail.includes('used as a non-boolean value');
    // The converter says so, and what to write instead.
    const isLeft =
      detail.includes('skips the rest of the case') ||
      detail.includes("A function in this place can't share") ||
      detail.includes("can't be changed here");
    if (outcome.reported === 'typescript' || isNever || isLeft)
      return { kind: 'invalid', detail };
    return { kind: outcome.reported ? 'refused' : 'stopped', detail };
  }
  const godot = withoutMinusZero(outcome.value);
  if (isDeepStrictEqual(godot, javascript)) return { kind: 'same', detail: '' };
  return {
    kind: 'different',
    detail: firstDifference(godot, javascript),
    godot,
    javascript,
  };
}

function firstDifference(godot: unknown, javascript: unknown): string {
  const text = (value: unknown) => JSON.stringify(value) ?? 'nothing';
  if (!Array.isArray(godot) || !Array.isArray(javascript)) {
    return `Godot ${text(godot)}, JavaScript ${text(javascript)}`;
  }
  const i = godot.findIndex(
    (value, at) => !isDeepStrictEqual(value, javascript[at]),
  );
  const at = i < 0 ? godot.length : i;
  return `at ${at}: Godot ${text(godot[at])}, JavaScript ${text(javascript[at])}`;
}
