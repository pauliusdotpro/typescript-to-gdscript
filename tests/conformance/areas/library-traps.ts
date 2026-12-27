import type { FeatureCase } from '../feature.ts';

/**
 * The uses in which a method that exists in both languages may go wrong, made
 * for each method alike, so that none is left out. What is not as in JavaScript
 * is said in `known`, by the name of the case.
 */
type Cases = Record<string, FeatureCase>;
type Known = Record<string, Omit<FeatureCase, 'run'>>;

const withKnown = (cases: Cases, known: Known): Cases => {
  for (const name of Object.keys(known)) {
    if (!cases[name]) throw new Error(`No such trap: ${name}`);
  }
  return Object.fromEntries(
    Object.entries(cases).map(([name, c]) => [name, { ...c, ...known[name] }]),
  );
};

/** The same statements, which end in `return`, everywhere code may stand. */
function inEveryPlace(body: string, value?: string): FeatureCase {
  return {
    async: true,
    members: `
  async pause(): Promise<int> { return 1; }
  static make(): any { ${body} }
  get got(): any { ${body} }
  take(x: any = ${value ?? '$C.make()'}): any { return x; }
  held: any = ${value ?? '$C.make()'};`,
    run: `
const inLambda = (): any => { ${body} };
const seen: any[] = [$C.make(), this.got, this.take(), this.held, inLambda()];
await this.pause();
seen.append($C.make());
${body.replace(/return ([^;]*);$/, 'seen.append($1);')}
return seen;`,
  };
}

/**
 * For a method of an array. `use` has the statements for the array it gets, and
 * ends in `return`. Its callbacks take `any`, to fit each of the arrays.
 */
export function arrayTraps(
  name: string,
  use: (list: string) => string,
  known: Known = {},
): Cases {
  const first =
    'const all: any = this.make(); return (all instanceof Array ? all[0] : all) / 2;';
  return withKnown(
    {
      floats: {
        run: first,
        members: `  make(): any { const a: float[] = [5, 3, 4]; ${use('a')} }`,
      },
      negative: { run: `const a: int[] = [-5, 3000000000, -7]; ${use('a')}` },
      special: {
        run: `const o: float = 0; const a: float[] = [-o, o / o, 1 / o, 2.5]; ${use('a')}`,
      },
      nulls: { run: `const a: any[] = [2, null, 1]; ${use('a')}` },
      text: {
        run: `const a: string[] = ['b', '\\u{1F600}', 'a']; ${use('a')}`,
      },
      any: { run: `const a: any = [3, 1, 2]; ${use('a')}` },
      from_json: {
        run: first,
        members: `  make(): any { const a = JSON.parse_string('[5, 5, 5]') as int[]; ${use('a')} }`,
        js: false,
        expect: 2.5,
      },
      in_field: {
        run: use('this.list'),
        members: '  list: int[] = [3, 1, 2];',
      },
      in_object: {
        run: `const o = { list: [3, 1, 2] as int[] }; ${use('o.list')}`,
      },
      in_array: { run: `const o: int[][] = [[3, 1, 2]]; ${use('o[0]!')}` },
      same_name: {
        run: `const a: int[] = [3, 1, 2]; const ${name}: int = this.${name}(); ${use('a').replace(/return (.*);$/, `return [${name}, $1];`)}`,
        members: `  ${name}(): int { return 7; }`,
      },
      places: inEveryPlace(`const a: int[] = [3, 1, 2]; ${use('a')}`),
    },
    known,
  );
}

/** For a method of a string. `use` is an expression with the string it gets. */
export function stringTraps(
  name: string,
  use: (text: string) => string,
  known: Known = {},
): Cases {
  const from = (value: string) => `  text(): any { return ${value}; }`;
  return withKnown(
    {
      empty: { run: `const s = ''; return ${use('s')};` },
      emoji: { run: `const s = '\\u{1F600}ab-c'; return ${use('s')};` },
      lines: { run: `const s = 'a\\n-\\tb'; return ${use('s')};` },
      any: {
        run: `const s: any = this.text(); return ${use('s')};`,
        members: from("'a-b-c'"),
      },
      from_json: {
        run: `const s = (JSON.parse_string('{"s": "a-b-c"}') as { s: string }).s; return str(${use('s')}) === str(${use("'a-b-c'")});`,
        js: false,
        expect: true,
      },
      in_field: {
        run: `return ${use('this.held')};`,
        members: "  held: string = 'a-b-c';",
      },
      in_object: { run: `const o = { s: 'a-b-c' }; return ${use('o.s')};` },
      of_template: { run: `const n: int = 5; return ${use('`a-${n}`')};` },
      same_name: {
        run: `const s = 'a-b-c'; const ${name}: int = this.${name}(); return [${name}, ${use('s')}];`,
        members: `  ${name}(): int { return 7; }`,
      },
      places: inEveryPlace(`return ${use("'a-b-c'")};`, use("'a-b-c'")),
    },
    known,
  );
}

/** Which of the two runs first: the object, or what the method gets. */
export function orderOf(object: string, call: string): FeatureCase {
  return {
    run: `const result: unknown = this.object().${call}; return [this.log, result];`,
    members: `
  log: string[] = [];
  object() { this.log.append('object'); return ${object}; }
  value<T>(x: T): T { this.log.append('value'); return x; }`,
  };
}

/** What may go wrong with a callback. `use` gets the callback and its body. */
export function callbackTraps(
  use: (list: string, callback: string) => string,
  known: Known = {},
): Cases {
  const list = 'const a: int[] = [3, 1, 2];';
  return withKnown(
    {
      stored: {
        run: `${list} const f = (x: any): any => x != 1; return ${use('a', 'f')};`,
      },
      in_field: {
        run: `${list} return ${use('a', 'this.f')};`,
        members: '  f: (x: any) => any = (x) => x != 1;',
      },
      method: {
        run: `${list} return ${use('a', 'this.keep')};`,
        members: '  keep(x: int): bool { return x > 1; }',
      },
      static_method: {
        run: `${list} return ${use('a', '$C.keep')};`,
        members: '  static keep(x: int): bool { return x > 1; }',
      },
      captured: {
        run: `${list} const low: int = 1; return ${use('a', '(x: int): any => x > low')};`,
      },
      counts_in_field: {
        run: `${list} ${use('a', '(x: int): any => { this.n += x; return true; }')}; return this.n;`,
        members: '  n: int = 0;',
      },
      counts_in_local: {
        run: `${list} let n: int = 0; ${use('a', '(x: int): any => { n += x; return true; }')}; return n;`,
      },
      early_return: {
        run: `${list} return ${use('a', "(x: int): any => { if (x == 1) return 'one'; return x * 10; }")};`,
      },
      default_index: {
        run: `${list} return ${use('a', '(x: int, i: int = 7): any => i > 0')};`,
        status: 'refused',
        by: 'converter',
        says: '`i` always has its default',
      },
      index: {
        run: `${list} return ${use('a', '(x: int, i: int): any => i > 0')};`,
        status: 'refused',
        by: 'converter',
        says: 'passes only the element in Godot, not the index and the array',
      },
      no_parameter: {
        run: `${list} return ${use('a', '() => true')};`,
        status: 'refused',
        by: 'converter',
        says: 'This function takes at most 0 arguments but is called with 1.',
      },
      this_argument: {
        run: `${list} return ${use('a', '(x: int): any => x > 1, this')};`,
        status: 'refused',
        by: 'typescript',
        says: 'Expected 1 arguments, but got 2.',
      },
      float_parameter: {
        run: `${list} return ${use('a', '(x: float): any => x / 2 > 0.5 && x / 2 != 1.5')};`,
      },
    },
    known,
  );
}

/** For a function of one value, like `String(x)`. */
export function placesOf(expression: string): FeatureCase {
  return inEveryPlace(`return ${expression};`, expression);
}
