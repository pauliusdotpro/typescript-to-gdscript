import type { FeatureCase } from '../feature.ts';

type Cases = Record<string, FeatureCase>;

/** What goes wrong, in the same words wherever it does. */
export const WHY = {
  receiver: 'arguments run before the object they are passed to',
  content: 'arrays and objects are compared by content',
  text: 'text of a number, `null` or object differs',
} as const;

/** What the warning about a fraction in an `int` says. */
export const FRACTION_SAID = 'may have a fraction';

/** The places in the docs that tell about a result unlike JavaScript's. */
export const DOC = {
  division: 'caveats: Integer division',
  numbers: 'caveats: Other number arithmetic',
  order: 'caveats: Order of evaluation',
  lambda: 'caveats: Lambdas copy the local variables they use',
  switch: 'caveats: `switch` becomes `match`',
  falsy: 'SYNTAX: Silent traps',
} as const;

/** Notes a call, and gives its argument back. */
export const LOG = `
  log: string[] = [];
  n(x: int): int {
    this.log.append(str(x));
    return x;
  }`;

/**
 * The same statements, ending in a `return`, in every kind of function a class
 * can have. They may use only their own locals.
 */
export const everywhere = (
  body: string,
  { inDefault = true } = {},
): FeatureCase => ({
  async: true,
  run: `
const local = () => {
  ${body}
};
return [local(), $C.in_static(), this.in_getter, this.in_field(), ${inDefault ? 'this.in_default(), ' : ''}await this.in_async()];`,
  members: `
  static in_static(): any {
    ${body}
  }
  get in_getter(): any {
    ${body}
  }
  in_field: () => any = () => {
    ${body}
  };
${
  inDefault
    ? `
  in_default(f: () => any = () => {
    ${body}
  }): any {
    return f();
  }`
    : ''
}
  async in_async(): Promise<any> {
    await null;
    ${body}
  }`,
});

/**
 * Values that JavaScript and Godot may not agree on as a condition. `test`
 * gives the statements that return 1 when the expression counts as true.
 */
export const conditions = (test: (condition: string) => string): Cases => ({
  zero: {
    run: `
const zero: number = 0;
${test('zero')}`,
  },
  empty_text: {
    run: `
const text = '';
${test('text')}`,
  },
  number_or_text: {
    status: 'refused',
    by: 'godot',
    says: 'Invalid operands to operator or, float and String',
    run: `
const x: number = 0, text = 'a';
${test('x || text')}`,
  },
  text_with_a_zero: {
    run: `
const text = '0';
${test('text')}`,
  },
  empty_array: {
    status: 'refused',
    by: 'converter',
    says: 'An array is always true in JavaScript',
    run: `
const list: int[] = [];
${test('list')}`,
  },
  empty_object: {
    status: 'refused',
    by: 'converter',
    says: 'An object is always true in JavaScript',
    run: `
const o: Record<string, int> = {};
${test('o')}`,
  },
  not_a_number: {
    status: 'differs',
    gives: 1,
    doc: 'caveats: `NaN` in a condition',
    run: `
const zero: number = 0;
const x: number = zero / zero;
${test('x')}`,
  },
  half_of_an_int: {
    run: `
const n: int = 1;
${test('n / 2')}`,
  },
  missing_key: {
    run: `
const o: { a?: int } = {};
${test('o.a != null')}`,
  },
  value_of_type_any: {
    run: `
const x: any = this.pick();
${test('x')}`,
    members: `
  pick(): any {
    return null;
  }`,
  },
  empty_array_or_null: {
    run: `
const list: int[] | null = this.empty();
${test('list')}`,
    members: `
  empty(): int[] | null {
    return [];
  }`,
  },
  zero_vector_or_null: {
    run: `
const at: Vector2 | null = this.zero();
${test('at')}`,
    members: `
  zero(): Vector2 | null {
    return Vector2.ZERO;
  }`,
    js: false,
    expect: 1,
  },
  assignment: {
    run: `
let x: int = 0;
${test('(x = 5)')}`,
  },
});

/**
 * The values a variable can hold, for each way to declare one. `warning` is
 * what the converter says about every use of it.
 */
export const variables = (
  keyword: string,
  warning?: { unrelated: string },
): Cases =>
  Object.fromEntries(
    Object.entries(values(keyword)).map(([name, given]) => [
      name,
      given.status === 'refused' ? given : { ...warning, ...given },
    ]),
  );

const values = (keyword: string): Cases => ({
  whole_number_in_a_number: {
    run: `
${keyword} a: number = 3;
${keyword} n: int = 5;
${keyword} b: number = n;
${keyword} c: number | null = 3;
return [a / 2, b / 2, c / 2];`,
  },
  whole_number_without_a_type: {
    run: `
${keyword} a = 3;
return a / 2;`,
  },
  whole_number_in_any: {
    run: `
${keyword} a: any = 3;
return a / 2;`,
  },
  whole_number_in_a_list_without_a_type: {
    run: `
${keyword} list = [3, 1.5], o = { x: 3, y: 1.5 };
return [list[0]! / 2, o.x / 2];`,
  },
  fraction_in_an_int: {
    status: 'warned',
    gives: 2,
    says: FRACTION_SAID,
    run: `
${keyword} a: int = 2.5;
return a;`,
  },
  more_than_53_bits: {
    status: 'differs',
    gives: 0,
    doc: DOC.numbers,
    run: `
${keyword} a: int = 4294967296;
return a * a;`,
  },
  negative_zero: {
    run: `
${keyword} a: number = -0;
return a;`,
  },
  not_a_number: {
    run: `
${keyword} zero: number = 0;
${keyword} a: number = zero / zero;
return [a, a === a];`,
  },
  number_in_text: {
    run: `
${keyword} a: number = 3;
return \`\${a}\`;`,
  },
  number_from_json: {
    js: false,
    expect: ['1', '1'],
    run: `
${keyword} d = JSON.parse_string('[1]') as int[];
${keyword} typed: int = d[0]!, free = d[0]!;
return [str(typed), str(free)];`,
  },
  same_array_or_a_copy: {
    run: `
${keyword} a: int[] = [1];
${keyword} b = a, c = a.duplicate();
b.append(2);
c.append(3);
return [a, c];`,
  },
  arrays_with_the_same_content: {
    status: 'refused',
    by: 'converter',
    says: 'whether both are the very same array or dictionary',
    run: `
${keyword} a: int[] = [1], b = a, c: int[] = [1];
return [a === b, a === c];`,
  },
  undefined_as_a_value: {
    status: 'refused',
    by: 'converter',
    says: '`undefined` is restricted',
    run: `
${keyword} a: int | undefined = undefined;
return a == null;`,
  },
  named_like_a_value_type: {
    run: `
${keyword} Color: int[] = [1];
return Color.size();`,
  },
  named_match: {
    run: `
${keyword} match: int[] = [1];
match.append(2);
return match;`,
  },
});
