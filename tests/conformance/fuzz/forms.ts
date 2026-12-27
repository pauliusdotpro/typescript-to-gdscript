import type { Random } from './random.ts';
import type { Type } from './types.ts';

/** What a form is written with. */
export interface Inner {
  random: Random;
  /** Another expression of the type. */
  of(type: Type): string;
  /** The same without an `await`, for a function that has none. */
  still(type: Type): string;
  /** With a place of the type, or nothing if there is none. */
  on(type: Type, write: (place: string) => string | null): string | null;
  /** With a place that can be assigned, where the expression may do that. */
  to(type: Type, write: (place: string) => string | null): string | null;
  /** Like `on`, to change what the place holds, where the expression may. */
  at(type: Type, write: (place: string) => string | null): string | null;
  /** An expression whose value goes into the trace. */
  traced(type: Type): string;
  /** A list for a callback that may change it, which crashes Godot. */
  walked(list: string): string;
  /** A constant of the type. */
  literal(type: Type): string;
}

export type Form = (w: Inner) => string | null;

const STRINGS = [
  `'a'`,
  `'bc'`,
  `''`,
  `'0'`,
  `'é'`,
  `'😀!'`,
  `'{0}'`,
  `'%d %s'`,
  `"it's"`,
  `'say "x"'`,
  `'$x\${y}'`,
  `'\\\\n'`,
  `'\\n'`,
  `'\\t'`,
  `'# no comment'`,
  `'// neither'`,
  `'null'`,
  `'a\\\nb'`,
  `'\\u0041\\x42'`,
];

export const KEYS = ['a', 'b', 'c', 'name', 'type', 'x y', 'get', 'a.b', 'é'];
const FLOATS = ['0.5', '1.25', '2.0', '3', '0', '7', '0.1', '.5', '1e2', '5.'];
const INTS = ['0x1F', '0b101', '1_000', '0o17'];

export function literalOf(type: Type, random: Random): string {
  const int = () =>
    random.chance(0.05) ? random.pick(INTS) : String(random.below(10));
  const object = () => `new $C.${random.pick(['A', 'B', 'D'])}(${int()})`;
  switch (type) {
    case 'int':
      return int();
    case 'float':
      return random.pick(FLOATS);
    case 'string':
      return random.pick(STRINGS);
    case 'bool':
      // Not a literal: TypeScript would leave out what can't be reached.
      return `(${random.below(4)} < ${random.below(4)})`;
    case 'int[]':
      return random.pick(['[]', '[3, 1, 2]', '[5]', '[4, 0]']);
    case 'float[]':
      return random.pick(['[1, 0.5]', '[3]', '[2, 5]']);
    case 'string[]':
      return random.pick([`['b', 'a']`, '[]', `['x']`]);
    case 'int[][]':
      return random.pick(['[[1, 2], [3]]', '[[], [4]]', '[[5]]']);
    case '$C.A[]':
      return random.pick([`[${object()}]`, `[${object()}, ${object()}]`]);
    case 'Record<string, int>':
      return random.pick(['{ a: 1, b: 2 }', '{ a: 0, b: 7 }']);
    case 'Record<string, int[]>':
      return random.pick(['{ a: [1], b: [] }', '{ a: [2, 3], b: [4] }']);
    case 'Dictionary<int, string>':
      return random.pick([`{ 1: 'a', 2: 'b' }`, `{ 1: 'c', 5: 'x' }`]);
    case '[int, string]':
      return `[${int()}, ${random.pick(STRINGS)}]`;
    case 'Shape':
      return `{ n: ${int()}, x: ${random.pick(FLOATS)}, size: 3, list: [${int()}] }`;
    case '$C.A':
      return object();
    case '$C.E':
      return `$C.E.${random.pick(['P', 'Q', 'R'])}`;
    case 'int | null':
      return `$C.maybe(${random.below(9)})`;
    case 'int[] | null':
      return `$C.maybe_l(${random.below(9)})`;
    case '$C.A | null':
      return `$C.maybe_a(${random.below(9)})`;
    case '((a: int) => int)':
      return `(a: int) => a ${random.pick(['+', '*', '-'])} ${int()}`;
    case 'rest':
      return '[]';
  }
}

const key = (w: Inner) => w.random.pick(KEYS.filter((k) => k !== 'get'));
const some = (w: Inner, type: Type, most: number) =>
  Array.from({ length: w.random.below(most + 1) }, () => w.of(type)).join(', ');

/** Every way to write a value of a type. */
export const FORMS: Record<Type, readonly Form[]> = {
  int: [
    (w) => `(${w.of('int')} + ${w.of('int')})`,
    (w) => `(${w.of('int')} - ${w.of('int')})`,
    (w) => `(${w.of('int')} * ${w.random.below(4)})`,
    (w) => `(${w.of('int')} % ${1 + w.random.below(7)})`,
    (w) => `(${w.of('int')} ${w.random.pick(['&', '|', '^'])} ${w.of('int')})`,
    (w) => `(-${w.of('int')})`,
    (w) => `(~${w.of('int')})`,
    (w) =>
      `((${w.of('int')} & 7) ${w.random.pick(['<<', '>>'])} ${w.random.below(4)})`,
    (w) => `((${w.of('int')} % 5) ** 2)`,
    (w) => `int(2 ** (${w.of('int')} & 3))`,
    (w) => `len(${w.of('string')})`,
    (w) => `len(${w.of('int[]')})`,
    (w) => `${w.random.pick(['maxi', 'mini'])}(${w.of('int')}, ${w.of('int')})`,
    (w) => `absi(${w.of('int')})`,
    (w) => `int(${w.of('float')})`,
    (w) => `int(${w.of('bool')})`,
    (w) => `(${w.of('$C.E')} + 1)`,
    () => '$C.K',
    () => '$C.E.Q',
    (w) => `$C.same<int>(${w.of('int')})`,
    (w) => `({ q: ${w.of('int')}, r: ${w.of('int')} }).r`,
    (w) => w.to('int', (p) => `(${p} = ${w.of('int')} % 1000)`),
    (w) =>
      w.to(
        'int',
        (p) =>
          `(${p} ${w.random.pick(['+=', '-=', '^='])} ${w.of('int')} % 100)`,
      ),
    (w) => w.to('int', (p) => `${p}${w.random.pick(['++', '--'])}`),
    (w) => w.to('int', (p) => `(${w.random.pick(['++', '--'])}${p})`),
    (w) =>
      w.to(
        'int',
        (p) => `(${p} ${w.random.pick(['||=', '&&='])} ${w.of('int')} % 1000)`,
      ),
    (w) => w.to('int | null', (p) => `(${p} ??= ${w.of('int')} % 1000)`),
    (w) =>
      w.on(
        '$C.A',
        (o) =>
          `(${o}.${w.random.pick(['n', 'twice'])} ${w.random.pick(['=', '+=', '||='])} ${w.random.below(90)})`,
      ),
    (w) => `(${w.traced('int')}, ${w.of('int')})`,
    (w) => `(${w.traced('int')} ${w.random.pick(['||', '&&'])} ${w.of('int')})`,
    (w) => `(${w.traced('int | null')} ?? ${w.of('int')})`,
    // An empty one is there, and true.
    (w) => `(${w.traced('int[] | null')}?.size() ?? ${w.of('int')})`,
    (w) => `(${w.traced('int[] | null')} ? ${w.of('int')} : ${w.of('int')})`,
    (w) => `(${w.traced('$C.A | null')}?.n ?? ${w.of('int')})`,
    (w) =>
      `(${w.traced('$C.A | null')}?.me().look(${w.of('int')}) ?? ${w.of('int')})`,
    (w) => `(${w.of('int')} >>> ${w.random.below(33)})`,
    (w) => w.on('Record<string, int>', (d) => `(${d}['c'] ?? ${w.of('int')})`),
    (w) => w.on('int[]', (l) => `${l}.size()`),
    (w) =>
      w.on('int[]', (l) => {
        const i = w.random.below(3);
        return `(${l}.size() > ${i} ? ${l}[${i}]! : ${w.of('int')})`;
      }),
    (w) =>
      w.on(
        'int[]',
        (l) => `(${l}.is_empty() ? ${w.of('int')} : ${l}[${l}.size() - 1]!)`,
      ),
    (w) =>
      w.on(
        'int[]',
        (l) =>
          `${w.walked(l)}.reduce((p, q) => (p * 2 + q) % 100, ${w.of('int')})`,
      ),
    (w) => w.on('int[][]', (l) => `${l}[0]!.size()`),
    (w) =>
      w.on(
        'int[][]',
        (l) => `${w.walked(l)}.reduce((p, q) => p + q.size(), ${w.of('int')})`,
      ),
    (w) => w.on('$C.A[]', (l) => `${l}[0]!.n`),
    (w) => w.on('$C.A[]', (l) => `${l}[${l}.size() - 1]!.look(${w.of('int')})`),
    (w) =>
      w.on(
        'Record<string, int>',
        (d) => `${d}${w.random.pick([`['a']`, '.a'])}!`,
      ),
    (w) => w.on('Record<string, int>', (d) => `len(${d}.keys())`),
    (w) =>
      w.on('Record<string, int>', (d) => {
        const k = w.random.pick(KEYS);
        return `(${d}['${k}'] != null ? ${d}['${k}']! : ${w.of('int')})`;
      }),
    (w) =>
      w.on('Record<string, int>', (d) => {
        const k = w.of('string');
        return /[(]/.test(k)
          ? null
          : `(${k} in ${d} ? ${d}[${k}]! : ${w.of('int')})`;
      }),
    (w) => w.on('Record<string, int[]>', (d) => `${d}['a']!.size()`),
    (w) =>
      w.on(
        'Record<string, int[]>',
        (d) => `(${d}.b!.is_empty() ? ${w.of('int')} : ${d}.b![0]!)`,
      ),
    (w) => w.on('[int, string]', (t) => `${t}[0]`),
    (w) => w.on('Shape', (s) => `${s}.n`),
    (w) => w.on('Shape', (s) => `${s}.size`),
    (w) => w.on('Shape', (s) => `${s}.list.size()`),
    (w) => w.on('$C.A', (o) => `${o}.n`),
    (w) => w.on('$C.A', (o) => `${o}.twice`),
    (w) => w.on('$C.A', (o) => `${o}.look(${w.of('int')})`),
    (w) => w.on('((a: int) => int)', (f) => `${f}(${w.of('int')})`),
    (w) =>
      w.on(
        '((a: int) => int)',
        (f) => `[${w.of('int')}, ${w.of('int')}].map(${f})[1]!`,
      ),
    (w) =>
      w.on(
        'int | null',
        (m) => `(${m} != null ? ${m} + 1 : ${w.literal('int')})`,
      ),
    (w) =>
      w.on('int | null', (m) => `(${m} === null ? ${w.literal('int')} : ${m})`),
    (w) =>
      w.on(
        '$C.A | null',
        (m) => `(${m} != null ? ${m}.n : ${w.literal('int')})`,
      ),
    (w) =>
      w.on('rest', (r) =>
        w.random.pick([
          `${r}.size()`,
          `${r}.reduce((p, q) => p * 2 + q, 1)`,
          `(${r}.size() > 1 ? ${r}[1]! : 5)`,
        ]),
      ),
  ],
  float: [
    (w) => `(${w.of('int')} / ${1 + w.random.below(8)})`,
    (w) => `(${w.of('float')} % ${1 + w.random.below(4)})`,
    (w) => `(2 ** (${w.of('int')} % 4))`,
    (w) =>
      `(${w.of('float')} ${w.random.pick(['+', '-', '*'])} ${w.of('float')})`,
    (w) => `(${w.of('float')} / ${w.random.pick(['2.0', '4.0', '0.5'])})`,
    (w) => `(${w.of('int')} * 0.5)`,
    (w) => `(-${w.of('float')})`,
    (w) => `float(${w.of('int')})`,
    (w) => `$C.same<float>(${w.of('float')})`,
    (w) => w.to('float', (p) => `(${p} = $C.small(${w.of('float')}))`),
    (w) => w.on('Shape', (s) => `${s}.x`),
    (w) => w.on('$C.A', (o) => `${o}.half`),
    (w) => w.on('float[]', (l) => `${l}[0]!`),
    (w) =>
      w.on(
        'float[]',
        (l) =>
          `${w.walked(l)}.reduce((p: float, q: float) => p / 2 + q, ${w.of('float')})`,
      ),
  ],
  string: [
    (w) => `(${w.of('string')} + ${w.of('string')})`,
    (w) => `(${w.of('string')} + ${w.of(w.random.pick(['int', 'bool']))})`,
    (w) => `(${w.of('float')} + ${w.of('string')})`,
    (w) =>
      `\`${w.random.pick(['', 'v', '<', '\\n', '\n', '\\`', '\\${', '{0}'])}\${${w.of('int')}}${w.random.pick(['', '%', '{}', '"', "'", '\\\\'])}\${${w.of('string')}}\``,
    (w) => `\`\${${w.of('bool')}}\``,
    (w) => `str(${w.of('int')})`,
    (w) => `String(${w.of('int')})`,
    (w) => `${w.of('string')}.to_upper()`,
    (w) => w.to('string', (p) => `(${p} = $C.short(${w.of('string')}))`),
    (w) => `(${w.traced('string')} || ${w.of('string')})`,
    (w) => `(${w.traced('$C.A | null')}?.tag() ?? ${w.of('string')})`,
    (w) => `$C.same<string>(typeof ${w.traced('int | null')})`,
    (w) => w.on('$C.A', (o) => `${o}.tag()`),
    (w) => w.on('[int, string]', (t) => `${t}[1]`),
    (w) => w.on('Dictionary<int, string>', (d) => `${d}[1]!`),
    (w) =>
      w.on(
        'Dictionary<int, string>',
        (d) => `(${d}[2] != null ? ${d}[2]! : ${w.of('string')})`,
      ),
    (w) =>
      w.on(
        'string[]',
        (l) => `(${l}.is_empty() ? ${w.of('string')} : ${l}[0]!)`,
      ),
    (w) =>
      w.on(
        'string[]',
        (l) => `${w.walked(l)}.reduce((p, q) => q + p, ${w.of('string')})`,
      ),
  ],
  bool: [
    (w) =>
      `((${w.of('int')} as int) ${w.random.pick(['<', '>', '<=', '>=', '===', '!==', '==', '!='])} ${w.of('int')})`,
    (w) =>
      `((${w.of('float')} as float) ${w.random.pick(['<', '>', '==='])} ${w.of('int')})`,
    (w) =>
      `((${w.of('string')} as string) ${w.random.pick(['===', '<', '!==', '>'])} ${w.of('string')})`,
    (w) => `(${w.of('bool')} ${w.random.pick(['&&', '||'])} ${w.of('bool')})`,
    (w) => `(${w.of('bool')} ${w.random.pick(['&&', '||'])} ${w.of('bool')})`,
    (w) =>
      `((${w.of('bool')} as bool) ${w.random.pick(['===', '!=='])} ${w.of('bool')})`,
    (w) => `(!${w.of('bool')})`,
    (w) => w.on('int[] | null', (l) => `(!${l})`),
    (w) =>
      `(${w.traced('int[] | null')} ${w.random.pick(['&&', '||'])} ${w.of('bool')} ? ${w.of('bool')} : ${w.of('bool')})`,
    (w) => `(typeof ${w.traced('int | null')} === 'number')`,
    (w) => w.to('bool', (p) => `(${p} = ${w.of('bool')})`),
    (w) => w.on('int', (n) => `(!${n})`),
    (w) => w.on('string', (s) => `(!${s})`),
    (w) => w.on('int', (n) => `(${n} ? ${w.of('bool')} : ${w.of('bool')})`),
    (w) => w.on('string', (s) => `(${s} ? ${w.of('bool')} : ${w.of('bool')})`),
    (w) => `((${w.of('$C.E')} as $C.E) === ${w.of('$C.E')})`,
    (w) => w.on('int[]', (l) => `${l}.has(${w.of('int')})`),
    (w) =>
      w.on('int[]', (l) => `${w.walked(l)}.any((q) => q > ${w.still('int')})`),
    (w) => w.on('string[]', (l) => `${l}.has(${w.of('string')})`),
    (w) => w.on('Record<string, int>', (d) => `('${key(w)}' in ${d})`),
    (w) => w.on('Record<string, int>', (d) => `(!('${key(w)}' in ${d}))`),
    (w) =>
      w.on('Dictionary<int, string>', (d) => `(${w.random.below(4)} in ${d})`),
    (w) => w.on('$C.A', (o) => `(${o} instanceof $C.B)`),
    (w) => w.on('$C.A', (o) => `(!(${o} instanceof $C.D))`),
    (w) => w.on('$C.A', (o) => `((${o} as $C.A) === ${w.of('$C.A')})`),
    (w) => w.on('$C.A[]', (l) => `${l}.has(${w.of('$C.A')})`),
    (w) =>
      w.on('int | null', (m) => `(${m} !== null && ${m} > ${w.of('int')})`),
    (w) =>
      w.on('$C.A | null', (m) => `(${m} == null || ${m}.n > ${w.of('int')})`),
    (w) =>
      w.on('$C.A | null', (m) => `(${m} ? ${m}.n > 2 : ${w.literal('bool')})`),
  ],
  'int[]': [
    (w) => `[${some(w, 'int', 3)}]`,
    (w) =>
      `(${w.traced('int[] | null')} ${w.random.pick(['??', '||'])} ${w.of('int[]')})`,
    (w) =>
      w.on('int[]', (l) => `${w.walked(l)}.map((q) => q + ${w.still('int')})`),
    (w) =>
      w.on(
        'int[]',
        (l) => `${w.walked(l)}.filter((q) => q !== ${w.still('int')})`,
      ),
    (w) => w.on('int[]', (l) => `${l}.duplicate()`),
    (w) => w.on('$C.A[]', (l) => `${l}.map((q) => q.n)`),
    (w) => w.on('int[][]', (l) => `${l}[0]!`),
    (w) => w.on('Record<string, int[]>', (d) => `${d}['a']!`),
    (w) => w.on('Record<string, int>', (d) => `${d}.values()`),
    (w) => w.on('Shape', (s) => `${s}.list`),
  ],
  'float[]': [
    (w) => `[${w.of('float')}, ${w.of('float')}]`,
    (w) => w.on('float[]', (l) => `${l}.map((q) => q / 2)`),
  ],
  'string[]': [
    (w) => `[${some(w, 'string', 2)}]`,
    (w) => w.on('int[]', (l) => `${l}.map((q) => str(q))`),
    (w) => w.on('Record<string, int>', (d) => `${d}.keys()`),
  ],
  'int[][]': [
    (w) => `[${w.of('int[]')}, ${some(w, 'int[]', 1)}]`,
    (w) => w.on('int[]', (l) => `[${l}, ${l}]`),
  ],
  '$C.A[]': [(w) => `[${w.of('$C.A')}, ${some(w, '$C.A', 1)}]`],
  'Record<string, int>': [
    (w) => `{ a: ${w.of('int')}, b: ${w.of('int')} }`,
    (w) => `{ ['a']: ${w.of('int')}, 'b': ${w.of('int')}, }`,
  ],
  'Record<string, int[]>': [
    (w) => `{ a: ${w.of('int[]')}, b: ${w.of('int[]')} }`,
  ],
  'Dictionary<int, string>': [
    (w) => `{ 1: ${w.of('string')}, 3: ${w.of('string')} }`,
  ],
  '[int, string]': [(w) => `[${w.of('int')}, ${w.of('string')}]`],
  Shape: [
    (w) =>
      `{ n: ${w.of('int')}, x: ${w.of('float')}, size: ${w.of('int')}, list: ${w.of('int[]')} }`,
    (w) =>
      `{ list: ${w.of('int[]')}, size: ${w.of('int')}, x: ${w.of('float')}, n: ${w.of('int')}, tag: ${w.of('string')} }`,
  ],
  '$C.A': [
    (w) => `new $C.${w.random.pick(['A', 'B', 'D'])}(${w.of('int')})`,
    (w) => `$C.B.make(${w.of('int')})`,
    (w) => w.on('$C.A[]', (l) => `${l}[0]!`),
    (w) => w.on('$C.A', (o) => `${o}.me()`),
  ],
  '$C.E': [],
  'int | null': [
    (w) => `$C.maybe(${w.of('int')})`,
    (w) =>
      w.on(
        'Record<string, int>',
        (d) => `gd.orNull(${d}['${w.random.pick(KEYS)}'])`,
      ),
  ],
  '$C.A | null': [
    (w) => `$C.maybe_a(${w.of('int')})`,
    (w) => w.to('$C.A | null', (p) => `(${p} = $C.maybe_a(${w.of('int')}))`),
    (w) => w.to('$C.A | null', (p) => `(${p} ??= ${w.of('$C.A')})`),
  ],
  'int[] | null': [
    (w) => `$C.maybe_l(${w.of('int')})`,
    (w) => w.to('int[] | null', (p) => `(${p} = $C.maybe_l(${w.of('int')}))`),
    (w) => w.to('int[] | null', (p) => `(${p} ??= ${w.of('int[]')})`),
  ],
  '((a: int) => int)': [
    () => '$C.triple',
    (w) =>
      w.on(
        'int | null',
        (m) => `(${m} != null ? $C.triple : (a: int) => a - 1)`,
      ),
  ],
  rest: [],
};
