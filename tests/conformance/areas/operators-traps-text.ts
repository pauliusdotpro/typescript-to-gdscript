import type { FeatureCase } from '../feature.ts';

const differs = (run: string, gives: unknown): FeatureCase => ({
  run,
  status: 'differs',
  gives,
  doc: 'caveats: Text of a value',
});

/** The cases of everything that makes a text of a value. */
export function textTraps(
  /** The code for the text of an expression. */
  text: (value: string) => string,
): Record<string, FeatureCase> {
  const all = (...values: string[]) => `[${values.map(text).join(', ')}]`;
  return {
    ints_and_booleans: {
      run: `
let n: int = 12; let yes = bool(1); let x: any = 'ab'; let big: int = 4294967296;
return ${all('n', '-n', 'yes', '!yes', 'n > 5', 'x', "''", 'big', "'😀'", '0xff')};`,
    },
    fractions: {
      run: `
let f: float = 0.5; let g: float = 0.1;
return ${all('f', '-f * 3', 'g + 0.15', '1234.5678', 'f / 100')};`,
    },
    whole_float: {
      run: `
let hp: float = 3; let n: number = -100; let half: float = 0.5; let list: float[] = [1];
return ${all('hp', 'n', 'half * 4', 'list[0]')};`,
    },
    json_number: {
      run: `
let d = JSON.parse_string('{"level": 3}') as { level: int };
return ${text('d.level')};`,
      js: false,
      expect: '3',
    },
    all_digits: {
      run: `
let f: float = 0.1; let g: float = 3;
return ${all('f + 0.2', '1 / g')};`,
    },
    big_and_small: {
      run: `
let f: float = 1e21; let g: float = 1e-7;
return ${all('f', 'g')};`,
    },
    not_finite: {
      run: `
let one: float = 1; let zero: float = 0;
return ${all('one / zero', '-one / zero', 'zero / zero', '-zero')};`,
    },
    null: {
      run: `
let o: RefCounted | null = null; let x: any = null;
return ${all('o', 'x')};`,
    },
    array: differs(
      `
let list: int[] = [1, 2]; let texts = ['a', 'b']; let nested: any = [[1], null]; let none: int[] = [];
return ${all('list', 'texts', 'nested', 'none')};`,
      ['[1, 2]', '["a", "b"]', '[[1], <null>]', '[]'],
    ),
    object: differs(
      `
let o = { a: 1 };
return ${text('o')};`,
      '{ "a": 1 }',
    ),
  };
}
