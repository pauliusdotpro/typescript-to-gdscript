import { KEYS, type Inner } from './forms.ts';
import type { Type } from './types.ts';

export interface Changing extends Inner {
  /** An expression that may change anything, the place as well. */
  act(type: Type): string;
}

type Change = (w: Changing, place: string) => string;

const int = (w: Inner) => w.of('int');
const act = (w: Changing) => w.act('int');
const short = (w: Changing) => `$C.short(${w.act('string')})`;
const small = (w: Changing) => `$C.small(${w.act('float')})`;

/** Ways to change what a place holds, which others may hold, too. */
export const CHANGES: Partial<Record<Type, readonly Change[]>> = {
  'int[]': [
    (w, l) => `if (${l}.size() < 8) ${l}.append(${int(w)});`,
    (w, l) => `if (${l}.size() < 8) ${l}.insert(0, ${int(w)});`,
    (w, l) =>
      `if (!${l}.is_empty()) ${l}.${w.random.pick(['pop_back()', 'pop_front()', 'remove_at(0)'])};`,
    (w, l) =>
      `if (${l}.size() > 1) {\n${l}[1]! ${w.random.pick(['+=', '-=', '^=', '|=', '*='])} ${int(w)} % 100;\n}`,
    (w, l) => `if (${l}.size() > 0) ${l}[${l}.size() - 1] = ${int(w)};`,
    (w, l) => `if (${l}.size() > 0) ${l}[0]!${w.random.pick(['++', '--'])};`,
    (w, l) => `${l}.sort_custom((p, q) => p ${w.random.pick(['<', '>'])} q);`,
    (w, l) =>
      `${l}.sort_custom((p, q): bool => { if (p % 3 === q % 3) return p < q; return p % 3 < q % 3; });`,
    (_, l) =>
      `if (${l}.size() > 1) {\nconst swap = ${l}[0]!;\n${l}[0] = ${l}[1]!;\n${l}[1] = swap;\n}`,
    (_, l) => `${l}.clear();`,
  ],
  'float[]': [
    (w, l) => `${l}[0] = ${small(w)};`,
    (w, l) => `${l}[0]! *= ${w.random.pick(['0.5', '1', '-1'])};`,
  ],
  'string[]': [
    (w, l) => `if (${l}.size() < 6) ${l}.append($C.short(${w.of('string')}));`,
  ],
  'int[][]': [
    (w, l) => `if (${l}[0]!.size() < 6) ${l}[0]!.append(${int(w)});`,
    (w, l) =>
      `if (${l}[${l}.size() - 1]!.size() > 0) ${l}[${l}.size() - 1]![0]! += ${w.random.below(9)};`,
    (w, l) => `if (${l}.size() < 5) ${l}.append(${w.of('int[]')});`,
    (w, l) => `${l}[0] = ${w.of('int[]')};`,
  ],
  '$C.A[]': [
    (w, l) => `${l}[0]!.n = ${act(w)} % 1000;`,
    (w, l) => `if (${l}.size() < 5) ${l}.append(${w.act('$C.A')});`,
    (w, l) => `${l}[0] = ${w.act('$C.A')};`,
    (w, l) => `for (const each of ${l}) each.n += ${w.random.below(5)};`,
  ],
  'Record<string, int>': [
    (w, d) => `${d}['${w.random.pick(KEYS)}'] = ${act(w)};`,
    (w, d) =>
      `${d}['a']! ${w.random.pick(['+=', '-=', '^='])} ${act(w)} % 100;`,
    (_, d) => `${d}['a']!--;`,
    (w, d) => `${d}.a = ${act(w)};`,
    (w, d) => `delete ${d}['${w.random.pick(KEYS.slice(2))}'];`,
    (w, d) => `${d}['c'] ??= ${act(w)};`,
    (w, d) => `${d}.erase('${w.random.pick(KEYS.slice(2))}');`,
    (w, d) =>
      `for (const k of ['a', 'zz', 'b']) ${d}[k] = (k in ${d} ? ${d}[k]! % 100 : 0) + ${w.random.below(5)};`,
  ],
  'Record<string, int[]>': [
    (w, d) => `if (${d}['a']!.size() < 6) ${d}['a']!.append(${int(w)});`,
    (w, d) => `${d}['b'] = ${w.act('int[]')};`,
    (_, d) => `${d}['b'] = ${d}['a']!;`,
  ],
  'Dictionary<int, string>': [
    (w, d) => `${d}[1] = ${short(w)};`,
    (w, d) => `${d}[${w.random.pick(['1', '9'])}] = ${short(w)};`,
  ],
  '[int, string]': [
    (w, t) => `${t}[0] = ${act(w)};`,
    (w, t) => `${t}[1] = ${short(w)};`,
  ],
  Shape: [
    (w, s) => `${s}.n = ${act(w)} % 1000;`,
    (w, s) => `${s}.n += ${w.random.below(9)};`,
    (w, s) => `${s}['n'] -= ${w.random.below(9)};`,
    (w, s) => `${s}.x = ${small(w)};`,
    (w, s) => `${s}.size = ${w.random.below(9)};`,
    (w, s) => `${s}.list = ${w.act('int[]')};`,
    (w, s) => `if (${s}.list.size() < 6) ${s}.list.append(${int(w)});`,
    (w, s) => `${s}.tag = ${short(w)};`,
  ],
  '$C.A': [
    (w, o) => `${o}.n = ${act(w)} % 1000;`,
    (w, o) => `${o}.twice = ${act(w)} % 1000;`,
    (w, o) => `${o}.twice += ${w.random.below(9)};`,
    (_, o) => `${o}.twice++;`,
    (w, o) => `${o}.half = ${small(w)};`,
    (w, o) => `${o}.hit(${act(w)});`,
    (w, o) => `${o}.me().me().n = ${act(w)} % 1000;`,
    (w, o) =>
      `if (${o} instanceof $C.D) ${o}.extra = str(${act(w)});\nelse ${o}.n = 1;`,
  ],
  '$C.A | null': [
    (w, o) => `if (${o} != null) ${o}.n = ${act(w)} % 1000;`,
    (w, o) =>
      `if (${o} != null && ${o}.n > ${w.random.below(5)}) ${o}.n = ${act(w)} % 1000;`,
    (w, o) => `if (${o}) ${o}.hit(${act(w)});`,
    (w, o) => `${o}?.hit(${act(w)});`,
  ],
};
