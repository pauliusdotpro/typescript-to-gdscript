import type { FeatureCase } from '../feature.ts';
import { DOC, FRACTION_SAID, LOG } from './statements-traps.ts';

/** A way to write a function: what to add to the case, and how to call it. */
export interface Written extends Omit<FeatureCase, 'run'> {
  before?: string;
  /** Its call. */
  call: (args: string) => string;
}
type Way = (
  parameters: string,
  result: string,
  value: string,
  id: string,
) => Written;

interface Call extends Omit<FeatureCase, 'run'> {
  /** Parameters, result type and the expression that is the body. */
  of: readonly [string, string, string];
  /** The statements around the call. */
  run: (call: (args: string) => string) => string;
}

const CALLS: Record<string, Call> = {
  whole_number_argument: {
    of: ['x: number', 'number', 'x / 2'],
    run: (call) => `const n: int = 3;\nreturn [${call('3')}, ${call('n')}];`,
  },
  whole_number_result: {
    of: ['x: int', 'number', 'x'],
    run: (call) => `return ${call('3')} / 2;`,
  },
  whole_number_in_any: {
    of: ['x: any', 'any', 'x'],
    run: (call) => `return ${call('3')} / 2;`,
  },
  whole_number_in_array_and_object: {
    of: [
      'list: number[], o: { x: number }',
      'number',
      'list[0]! / 2 + o.x / 2',
    ],
    run: (call) => `return ${call('[3], { x: 5 }')};`,
  },
  fraction_for_an_int_parameter: {
    of: ['x: int', 'number', 'x * 2'],
    run: (call) => `return ${call('2.5')};`,
    status: 'warned',
    gives: 4,
    says: FRACTION_SAID,
  },
  fraction_as_an_int_result: {
    of: ['x: number', 'int', 'x / 2'],
    run: (call) => `return ${call('5')};`,
    status: 'warned',
    gives: 2,
    says: FRACTION_SAID,
  },
  number_or_null: {
    of: ['x: number | null', 'number', 'x === null ? -1 : x / 2'],
    run: (call) => `return [${call('3')}, ${call('0')}, ${call('null')}];`,
  },
  number_in_text: {
    of: ['x: number', 'string', '`${x}`'],
    run: (call) => `return ${call('3')};`,
  },
  number_from_json: {
    of: ['x: any', 'string', 'str(x)'],
    run: (call) =>
      `const d = JSON.parse_string('{"n": 1}') as { n: int };\nreturn ${call('d.n')};`,
    js: false,
    expect: '1',
  },
  more_than_53_bits: {
    of: ['x: int', 'number', 'x * x'],
    run: (call) => `return ${call('4294967296')};`,
    status: 'differs',
    gives: 0,
    doc: DOC.numbers,
  },
  same_array: {
    of: ['x: int[]', 'int[]', 'x'],
    run: (call) =>
      `const list: int[] = [1];\n${call('list')}.append(2);\nreturn list;`,
  },
  arguments_from_left_to_right: {
    of: ['a: int, b: int', 'int', 'a - b'],
    run: (call) => `return [${call('this.n(5), this.n(3)')}, this.log];`,
  },
  field_changed_by_a_later_argument: {
    of: ['a: int, b: int', 'int', 'a * 10 + b'],
    run: (call) => `return ${call('this.v, this.bump()')};`,
  },
};

const MEMBERS = `${LOG}
  v: int = 1;
  bump(): int {
    this.v = 9;
    return this.v;
  }`;

/** The same calls for one way to write a function. */
export function calls(way: Way): Record<string, FeatureCase> {
  return Object.fromEntries(
    Object.entries(CALLS).map(([name, { of, run, ...call }]) => {
      const {
        before = '',
        call: callOf,
        members = '',
        ...written
      } = way(...of, name);
      return [
        name,
        {
          ...written,
          ...call,
          run: before + run(callOf),
          members: MEMBERS + members,
        },
      ];
    }),
  );
}
