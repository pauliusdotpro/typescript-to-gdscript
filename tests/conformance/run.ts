import { isDeepStrictEqual } from 'util';
import { toCase, type Case } from '../runtime/case.ts';
import { runInJavaScript } from '../runtime/js-oracle.ts';
import { runCases, type Outcome } from '../runtime/run-cases.ts';
import type { Area, FeatureCase, Section, Status } from './feature.ts';

export interface Result {
  area: string;
  feature: string;
  /** `<feature>_<case>`, unique over all areas. */
  id: string;
  declared: FeatureCase;
  source: string;
  outcome: Outcome;
  /** The result of JavaScript, or the one the case expects. */
  expected?: unknown;
  /** Why JavaScript can't run it: the case itself is broken. */
  broken?: string;
  /** What it really does. */
  status: Status;
}

/** Runs the cases of the areas, all in one go. */
export async function runAreas(areas: Record<string, Area>): Promise<Result[]> {
  const all: {
    area: string;
    feature: string;
    declared: FeatureCase;
    testCase: Case;
  }[] = [];
  for (const [area, { features }] of Object.entries(areas)) {
    for (const [feature, { cases }] of Object.entries(features)) {
      for (const [name, declared] of Object.entries(cases)) {
        const {
          status: _s,
          by: _b,
          says: _t,
          gives: _g,
          doc: _d,
          why: _w,
          unrelated: _u,
          ...source
        } = declared;
        all.push({
          area,
          feature,
          declared,
          testCase: toCase(`${feature}_${name}`, source),
        });
      }
    }
  }
  const outcomes = await runCases(all.map(({ testCase }) => testCase));
  return Promise.all(
    all.map(async ({ testCase, ...rest }): Promise<Result> => {
      const outcome = outcomes.get(testCase.id) ?? { messages: ['not run'] };
      const result = {
        ...rest,
        id: testCase.id,
        source: testCase.source,
        outcome,
      };
      const { section } = areas[rest.area]!;
      try {
        const expected =
          'expect' in testCase
            ? testCase.expect
            : testCase.js === false
              ? undefined
              : await runInJavaScript(testCase);
        return {
          ...result,
          expected,
          status: statusOf(outcome, expected, rest.declared, section),
        };
      } catch (error) {
        return {
          ...result,
          broken: String(error),
          status: statusOf(outcome, undefined, rest.declared, section),
        };
      }
    }),
  );
}

/** Also the same order of keys, which `isDeepStrictEqual` doesn't look at. */
const isSame = (a: unknown, b: unknown) =>
  isDeepStrictEqual(a, b) && JSON.stringify(a) === JSON.stringify(b);

function statusOf(
  outcome: Outcome,
  expected: unknown,
  declared: FeatureCase,
  section: Section,
): Status {
  const { says } = declared;
  const warned = outcome.warnings?.some((w) => says && w.includes(says));
  // The running game may stop there as well, which the warning told.
  if (outcome.reported === 'godot at runtime')
    return warned ? 'warned' : 'fails';
  if (outcome.reported !== undefined) return 'refused';
  // It stopped Godot: a crash, or a loop without an end.
  if (outcome.messages !== undefined) return warned ? 'warned' : 'fails';
  // A mistake that is reported may do no harm in the one program of the case.
  if (section === 'checks' && warned) return 'warned';
  if (isSame(outcome.value, expected)) return 'works';
  if (warned) return 'warned';
  return declared.doc === undefined ? 'wrong' : 'differs';
}

/** What is not as the case says, or nothing. */
export function problemsOf(result: Result): string[] {
  const { declared, outcome, status, expected, broken } = result;
  const wanted = declared.status ?? 'works';
  const problems: string[] = [];
  const say = (text: string) => problems.push(text);
  const json = (value: unknown) => JSON.stringify(value);

  if (broken !== undefined) say(`JavaScript can't run it: ${broken}`);
  if (
    declared.js === false &&
    wanted !== 'refused' &&
    !('expect' in declared)
  ) {
    say('needs `expect`, as JavaScript does not run it');
  }
  if (status !== wanted) {
    say(`is "${status}", not "${wanted}"`);
    if (outcome.messages) say(`messages: ${outcome.messages.join('\n  ')}`);
    else say(`Godot gives ${json(outcome.value)}, expected ${json(expected)}`);
    return problems;
  }
  if (status === 'refused' && outcome.reported !== declared.by) {
    say(`is refused by "${outcome.reported}", not "${declared.by}"`);
  }
  if (status === 'refused' || status === 'fails') {
    const { says } = declared;
    const messages = outcome.messages ?? [];
    if (!says) say(`needs \`says\`: ${messages.join('\n  ')}`);
    else if (!messages.some((m) => m.includes(says))) {
      say(`no message has "${says}": ${messages.join('\n  ')}`);
    }
  }
  if (status === 'differs' || status === 'wrong' || status === 'warned') {
    if (!isSame(outcome.value, declared.gives)) {
      say(`gives ${json(outcome.value)}, not ${json(declared.gives)}`);
    }
  }
  const open = outcome.warnings?.filter(
    (w) => !declared.unrelated || !w.includes(declared.unrelated),
  );
  if (['wrong', 'differs', 'fails'].includes(status) && open?.length) {
    say(
      `a warning may tell about it: "warned" with \`says\`: ${open.join('\n  ')}`,
    );
  }
  if ((status === 'wrong' || status === 'fails') && !declared.why)
    say('needs `why`');
  return problems;
}
