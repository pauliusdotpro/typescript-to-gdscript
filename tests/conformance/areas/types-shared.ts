import type { FeatureCase } from '../feature.ts';

/** What the warning about a fraction in an `int` says. */
export const FRACTION_SAID = 'may have a fraction';
export const TEXT = 'text of a number, `null` or object differs';
export const TYPES_DIFFER =
  'comparing values of different types stops the function';
export const NOT_FOUND =
  '`2.0` is not found where `2` is: in an array, as a key, in a `case`';
export const ENGINE_VALUE =
  'an engine value such as `Vector2` is read like a dictionary, which stops the function';
export const PAST_THE_END =
  'reading past the end stops the function instead of giving `undefined`';

export const INT_DIVISION = 'caveats: integer division';

interface Place {
  top?: string;
  files?: Record<string, string>;
  /** Its members can't be written. */
  readonly?: true;
}

function casesOf(
  slots: Record<string, FeatureCase>,
  { top, files }: Place,
): Record<string, FeatureCase> {
  return Object.fromEntries(
    Object.entries(slots).map(([name, source]) => [
      name,
      { ...source, ...(top && { top }), ...(files && { files }) },
    ]),
  );
}

const WRITTEN_LATER = 'float_written_later';
const HERO = "{ speed: 3, level: 4, name: 'a' }";

/**
 * Every place a value can pass through, for a type with the members
 * `speed: float; level: int; name: string`.
 */
export function objectCases(
  type: string,
  place: Place = {},
): Record<string, FeatureCase> {
  const { [WRITTEN_LATER]: written, ...rest } = casesOf(
    {
      float_in_a_variable: {
        run: `const o: ${type} = ${HERO};\nreturn [o.speed! / 2, o.level, o.name];`,
      },
      [WRITTEN_LATER]: {
        run: `
const o: ${type} = { speed: 1.5, level: 1, name: 'a' };
o.speed = 3;
return o.speed / 2;`,
      },
      float_in_an_argument: {
        run: `return this.half(${HERO});`,
        members: `half(o: ${type}): float { return o.speed! / 2; }`,
      },
      float_in_a_result: {
        run: 'return this.make().speed! / 2;',
        members: `make(): ${type} { return ${HERO}; }`,
      },
      float_in_a_field: {
        run: 'return [this.o.speed! / 2, $C.shared.speed! / 2];',
        members: `
o: ${type} = ${HERO};
static shared: ${type} = ${HERO};`,
      },
      float_in_a_getter: {
        run: 'return this.o.speed! / 2;',
        members: `get o(): ${type} { return ${HERO}; }`,
      },
      float_in_a_default: {
        run: 'return this.half();',
        members: `half(o: ${type} = ${HERO}): float { return o.speed! / 2; }`,
      },
      float_in_an_array: {
        run: `
const list: (${type})[] = [${HERO}];
list.append({ speed: 5, level: 1, name: 'b' });
return [list[0]!.speed! / 2, list[1]!.speed! / 2];`,
      },
      float_in_a_lambda: {
        run: `
const half = (o: ${type}): float => o.speed! / 2;
const make = (): ${type} => (${HERO});
return [half(${HERO}), make().speed! / 2];`,
      },
      float_after_await: {
        async: true,
        run: `
const o = await this.load();
return o.speed! / 2;`,
        members: `async load(): Promise<${type}> { return ${HERO}; }`,
      },
      value_from_a_variable: {
        run: `
const src = ${HERO};
const o: ${type} = src;
return o.speed! / 2;`,
      },
      computed_int_in_text: {
        run: `
const six: float = 6;
const o: ${type} = { speed: 1.5, level: six / 2, name: 'a' };
return \`level \${o.level}\`;`,
      },
      from_json: {
        run: `
const text = '{"speed": 3, "level": 4, "name": "a"}';
const o = JSON.parse_string(text) as ${type};
return [o.speed! / 2, \`level \${o.level}\`];`,
        js: false,
        expect: [1.5, 'level 4'],
      },
    },
    place,
  );
  return place.readonly ? rest : { ...rest, [WRITTEN_LATER]: written! };
}

/** The same for a type that is a `float`, and one that is an `int`. */
export function numberCases(
  float: string,
  int: string,
  place: Place = {},
): Record<string, FeatureCase> {
  return casesOf(
    {
      number_in_a_variable: {
        run: `
const a: ${float} = 3;
let b: ${float} = 1.5;
b = 5;
return [a / 2, b / 2];`,
      },
      number_in_a_member: {
        run: `
const o: { x: ${float} } = { x: 3 };
return o.x / 2;`,
      },
      number_in_an_argument: {
        run: 'return this.half(3);',
        members: `half(x: ${float}): float { return x / 2; }`,
      },
      number_in_a_result: {
        run: 'return this.make() / 2;',
        members: `make(): ${float} { return 3; }`,
      },
      number_in_a_field: {
        run: `
const first = this.x / 2;
this.x = 5;
return [first, this.x / 2];`,
        members: `x: ${float} = 3;`,
      },
      number_in_a_default: {
        run: 'return this.half();',
        members: `half(x: ${float} = 3): float { return x / 2; }`,
      },
      number_in_an_array: {
        run: `
const list: (${float})[] = [3];
list.append(5);
return [list[0]! / 2, list[1]! / 2];`,
      },
      number_or_null: {
        run: `
let x: ${float} | null = null;
x = 3;
return x / 2;`,
      },
      int_from_a_fraction: {
        run: `
const f: float = 7.9;
const n: ${int} = f;
return n;`,
        status: 'warned',
        gives: 7,
        says: FRACTION_SAID,
      },
      int_from_a_computed_number: {
        run: `
const six: float = 6;
const n: ${int} = six / 2;
return \`level \${n}\`;`,
      },
    },
    place,
  );
}

/** The same for a tuple of a `float`, an `int` and a `string`. */
export function tupleCases(
  type: string,
  place: Place = {},
): Record<string, FeatureCase> {
  return casesOf(
    {
      tuple_in_a_variable: {
        run: `
const t: ${type} = [3, 4, 'a'];
return [t[0]! / 2, t[1], t[2]];`,
      },
      tuple_in_an_argument: {
        run: `return this.half([3, 4, 'a']);`,
        members: `half(t: ${type}): float { return t[0]! / 2; }`,
      },
      tuple_in_a_result: {
        run: 'return this.make()[0]! / 2;',
        members: `make(): ${type} { return [3, 4, 'a']; }`,
      },
      tuple_in_a_field: {
        run: 'return this.t[0]! / 2;',
        members: `t: ${type} = [3, 4, 'a'];`,
      },
      tuple_in_an_array: {
        run: `
const list: (${type})[] = [[3, 4, 'a']];
return list[0]![0]! / 2;`,
      },
      tuple_in_a_member: {
        run: `
const o: { t: ${type} } = { t: [3, 4, 'a'] };
return o.t[0]! / 2;`,
      },
      tuple_int_from_a_computed_number: {
        run: `
const six: float = 6;
const t: ${type} = [1.5, six / 2, 'a'];
return \`level \${t[1]}\`;`,
      },
      tuple_from_json: {
        run: `
const t = JSON.parse_string('[3, 4, "a"]') as ${type};
return [t[0]! / 2, \`level \${t[1]}\`];`,
        js: false,
        expect: [1.5, 'level 4'],
      },
    },
    place,
  );
}
