import { KEYS, type Form, type Inner } from './forms.ts';
import type { Type } from './types.ts';

const key = (w: Inner) => w.random.pick(KEYS);
const digit = (w: Inner) => w.random.below(9);
const small = (w: Inner) => `$C.small(${w.of('float')})`;
const short = (w: Inner) => `$C.short(${w.of('string')})`;
const either = (w: Inner) => w.random.pick(['??', '||']);
/** TypeScript may know that it is `null` here, and then it has no members. */
const there = (w: Inner, o: string) =>
  w.random.chance(0.97) ? `(${o} as $C.A | null)` : o;
const json = (text: string, type: string) =>
  `(JSON.parse_string('${text}') as ${type})`;
const MIXED = 'int | string | bool | null';
const mixed = (w: Inner): string =>
  w.of(w.random.pick<Type>(['int', 'string', 'bool', 'int | null']));

/**
 * Ways to write a value that GDScript needs statements for: a chain with `?.`,
 * a choice between values, an assignment that is read. And parsed JSON, which
 * goes through a function.
 */
export const VALUE_FORMS: Partial<Record<Type, readonly Form[]>> = {
  int: [
    (w) =>
      w.on(
        'int | null',
        (m) => `((${m} as int | null) ${either(w)} ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        '$C.A | null',
        (o) =>
          `(${there(w, o)}?.${w.random.pick(['n', 'twice', 'me().n'])} ${either(w)} ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        '$C.A | null',
        (o) =>
          `(${there(w, o)}?.${w.random.pick(['look', 'me().look'])}(${w.of('int')}) ${either(w)} ${w.of('int')})`,
      ),
    (w) =>
      w.at(
        '$C.A | null',
        (o) => `(${there(w, o)}?.hit(${w.of('int')}) ?? ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        '$C.A | null',
        (o) => `((${there(w, o)} && ${o}!.n) || ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        'Record<string, int[]>',
        (d) => `(${d}['${key(w)}']?.size() ?? ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        'Record<string, int[]>',
        (d) => `(${d}.b!.size() > 0 ? (${d}.b?.[0] ?? 1) : ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        'Record<string, int>',
        (d) => `(${d}[${w.of('string')}] ${either(w)} ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        'int[] | null',
        (l) =>
          `(((${l} as int[] | null)?.size() ?? 1) > 0 ? ((${l} as int[] | null)?.[0] ?? 7) : ${w.of('int')})`,
      ),
    (w) =>
      `((${w.of('bool')} ? ${w.of('((a: int) => int)')} : null)?.(${w.of('int')}) ?? ${w.of('int')})`,
    (w) =>
      w.to('int', (p) =>
        w.to('int', (q) => `(${p} = ${q} = ${w.of('int')} % 1000)`),
      ),
    (w) =>
      w.to(
        'int | null',
        (p) => `((${p} = ${w.of('int | null')}) ?? ${w.of('int')})`,
      ),
    (w) =>
      w.at(
        'Record<string, int>',
        (d) =>
          `(${d}['${key(w)}'] ${w.random.pick(['=', '??=', '||='])} ${w.of('int')} % 1000)`,
      ),
    (w) =>
      w.at(
        'Record<string, int>',
        (d) =>
          `(${d}['a']! ${w.random.pick(['+=', '-=', '^='])} ${w.of('int')} % 100)`,
      ),
    (w) => w.at('Record<string, int>', (d) => `${d}['a']!++`),
    (w) => w.at('Shape', (s) => `(${s}.n = ${w.of('int')} % 1000)`),
    (w) =>
      w.at(
        'Shape',
        (s) => `(${s}.${w.random.pick(['n', 'size'])} += ${w.of('int')} % 100)`,
      ),
    (w) => w.at('Shape', (s) => `(--${s}.n)`),
    (w) => w.at('$C.A', (o) => `(${o}.n = ${w.of('int')} % 1000)`),
    (w) => w.at('$C.A', (o) => `(${o}.n -= ${w.of('int')} % 100)`),
    (w) =>
      w.at(
        '$C.A',
        (o) => `${o}${w.random.pick(['.n', '.twice', '.me().n'])}++`,
      ),
    (w) => w.at('$C.A[]', (l) => `(${l}[0]!.n = ${w.of('int')} % 1000)`),
    (w) => w.at('[int, string]', (t) => `(${t}[0] = ${w.of('int')})`),
    (w) => `${json(`{"n": ${digit(w)}}`, '{ n: int }')}.n`,
    (w) => `${json(`[${digit(w)}]`, 'int[]')}[0]!`,
    (w) => `len(${w.of('string[]')})`,
  ],
  float: [
    (w) =>
      `(${w.of('int')} / ($C.same<int>(${w.of('int')}) || ${1 + digit(w)}))`,
    (w) =>
      w.on(
        'int[]',
        (l) => `(${l}[${w.of('int')}] ${either(w)} ${w.of('int')})`,
      ),
    (w) =>
      w.on(
        '$C.A[]',
        (l) => `(${l}[${w.of('int')}]?.look(${w.of('int')}) ?? ${w.of('int')})`,
      ),
    (w) => w.on('int | null', (m) => `((${m} ?? ${w.of('int')}) / 2)`),
    (w) =>
      w.on(
        '$C.A | null',
        (o) => `((${there(w, o)}?.n ?? ${w.of('float')}) / 4)`,
      ),
    (w) =>
      w.on('$C.A | null', (o) => `(${there(w, o)}?.half ?? ${w.of('float')})`),
    (w) => w.to('float', (p) => `(${p} ${w.random.pick(['/=', '*='])} 0.5)`),
    (w) => w.to('float', (p) => `(${p} = ${w.of('int')} % 100)`),
    (w) => w.at('Shape', (s) => `(${s}.x = ${small(w)})`),
    (w) => w.at('$C.A', (o) => `(${o}.half = ${w.of('int')} % 100)`),
    (w) => w.at('float[]', (l) => `(${l}[0] = ${small(w)})`),
    (w) => `(${json(`{"x": ${digit(w)}}`, '{ x: int }')}.x / 2)`,
    (w) =>
      `(${json(`{"x": ${digit(w)}}`, '{ x: float }')}.x / ${w.random.pick(['2', '4'])})`,
    (w) => `$C.same<float>(${w.of('int')} / 2 + ${w.of('int')} / 4)`,
  ],
  string: [
    (w) =>
      w.on('string[]', (l) => `(${l}[${w.of('int')}] ?? ${w.of('string')})`),
    (w) => w.on('Shape', (s) => `(${s}.tag ${either(w)} ${w.of('string')})`),
    (w) =>
      w.on(
        'Shape',
        (s) =>
          `((${s}.tag as string | undefined)?.to_upper() ?? ${w.of('string')})`,
      ),
    (w) => w.at('Shape', (s) => `(${s}.tag ??= ${short(w)})`),
    (w) => w.at('Shape', (s) => `(${s}.tag = ${short(w)})`),
    (w) =>
      w.on(
        'Dictionary<int, string>',
        (d) => `(${d}[${w.of('int')}] ${either(w)} ${w.of('string')})`,
      ),
    (w) =>
      w.at(
        'Dictionary<int, string>',
        (d) => `(${d}[${w.random.pick([1, 9])}] ??= ${short(w)})`,
      ),
    (w) =>
      w.on(
        '$C.A | null',
        (o) => `(${there(w, o)}?.me().tag() ?? ${w.of('string')})`,
      ),
    (w) => `(${w.traced('string')} && ${w.of('string')})`,
    (w) => w.to('string', (p) => `(${p} ||= ${short(w)})`),
    (w) => w.at('[int, string]', (t) => `(${t}[1] = ${short(w)})`),
    (w) => w.on('$C.A | null', (o) => `\`\${${there(w, o)}?.n ?? null}\``),
    (w) => w.on('int | null', (m) => `\`\${${m}}\``),
  ],
  bool: [
    (w) => w.on('int[]', (l) => `(!${l}[${w.of('int')} - 1])`),
    (w) =>
      w.on('float[]', (l) =>
        `[...[${l}[0]!, 2, 0.5]].has(${w.of('int')})`
          .replace('[...[', '[')
          .replace(']].has', '].has'),
      ),
    (w) =>
      `($C.same<${MIXED}>(${mixed(w)}) ${w.random.pick(['===', '!=='])} $C.same<${MIXED}>(${mixed(w)}))`,
    (w) => `($C.same<${MIXED}>(${mixed(w)}) === ${w.of('int')})`,
    (w) => `($C.same<int | string>(${w.of('string')}) !== ${w.of('string')})`,
    (w) => w.on('$C.A | null', (o) => `(${there(w, o)}?.n === ${w.of('int')})`),
    (w) => w.on('$C.A | null', (o) => `(${o} === ${w.of('$C.A | null')})`),
    (w) => w.on('$C.A | null', (o) => `(!${there(w, o)}?.n)`),
    (w) =>
      w.on(
        'Record<string, int>',
        (d) => `(${d}['${key(w)}'] === ${w.of('int')})`,
      ),
    (w) => w.on('int[]', (l) => `is_same(${l}, ${w.of('int[]')})`),
    (w) => w.on('Shape', (s) => `is_same(${w.of('int[]')}, ${s}.list)`),
    (w) => w.to('bool', (p) => `(${p} ||= ${w.of('bool')})`),
    (w) => w.at('$C.A', (o) => `((${o}.n += ${digit(w)}) > ${w.of('int')})`),
  ],
  'int[]': [
    (w) => w.on('int[] | null', (l) => `(${l} ${either(w)} ${w.of('int[]')})`),
    (w) =>
      w.on(
        'Record<string, int[]>',
        (d) => `(${d}['${key(w)}'] ?? ${w.of('int[]')})`,
      ),
    (w) =>
      w.at(
        'Record<string, int[]>',
        (d) => `(${d}['${key(w)}'] ??= ${w.of('int[]')})`,
      ),
    (w) => w.at('Shape', (s) => `(${s}.list = ${w.of('int[]')})`),
    (w) => w.to('int[]', (p) => `(${p} = ${w.of('int[]')})`),
    (w) => json(`[${digit(w)}, ${digit(w)}]`, 'int[]'),
  ],
  'float[]': [
    (w) => json(`[${digit(w)}, 0.5]`, 'float[]'),
    (w) => w.to('float[]', (p) => `(${p} = ${w.of('float[]')})`),
  ],
  'string[]': [(w) => w.to('string[]', (p) => `(${p} = ${w.of('string[]')})`)],
  'int[][]': [(w) => json(`[[${digit(w)}], [1, 2]]`, 'int[][]')],
  '$C.A': [
    (w) => w.on('$C.A | null', (o) => `(${o} ${either(w)} ${w.of('$C.A')})`),
    (w) =>
      w.on('$C.A | null', (o) => `(${there(w, o)}?.me() ?? ${w.of('$C.A')})`),
    (w) => w.to('$C.A | null', (p) => `(${p} ??= ${w.of('$C.A')})`),
    (w) => w.to('$C.A', (p) => `(${p} = ${w.of('$C.A')})`),
    (w) => w.at('$C.A[]', (l) => `(${l}[0] = ${w.of('$C.A')})`),
  ],
  Shape: [
    (w) =>
      json(`{"n": ${digit(w)}, "x": 1, "size": 2, "list": [3, 4]}`, 'Shape'),
    (w) => w.to('Shape', (p) => `(${p} = ${w.of('Shape')})`),
  ],
  'Record<string, int>': [
    (w) => json(`{"a": ${digit(w)}, "b": 3}`, 'Record<string, int>'),
    (w) =>
      w.to(
        'Record<string, int>',
        (p) => `(${p} = ${w.of('Record<string, int>')})`,
      ),
  ],
  'Record<string, int[]>': [
    (w) => json(`{"a": [${digit(w)}], "b": []}`, 'Record<string, int[]>'),
  ],
  '[int, string]': [(w) => json(`[${digit(w)}, "j"]`, '[int, string]')],
  'int | null': [
    (w) => w.on('$C.A | null', (o) => `(${there(w, o)}?.n ?? null)`),
    (w) => w.to('int | null', (p) => `(${p} = ${w.of('int | null')})`),
  ],
  '$C.A | null': [
    (w) => w.on('$C.A | null', (o) => `(${there(w, o)}?.me() ?? null)`),
  ],
};
