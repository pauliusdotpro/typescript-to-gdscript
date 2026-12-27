import type { Snippet, Around } from './snippets.ts';

const digit = (w: Around) => w.random.below(9);
const int = (w: Around) => w.of('int');

/** Features that need statements in front of a line, one inside of another. */
export const MIXED_SNIPPETS: readonly Snippet[] = [
  // A captured variable in a loop condition, a chain, a `switch`.
  (w) => `let n: int = ${1 + digit(w)}, o: $C.A | null = ${w.of('$C.A | null')};
const less = (by: int) => { n -= by; if (n < 3) o = ${w.of('$C.A | null')}; return n; };
while ((n -= 1) > 0 && less(${1 + w.random.below(2)}) >= 0) {
${w.note('[n, o?.look(less(1)) ?? n, (o ?? new $C.A(n)).n]')}
}
switch (o?.me().n ?? less(1)) { case n: ${w.note("'n'")} break; case less(2) + n: ${w.note("'less'")} break; default: ${w.note('(n += 5) / 2')} }`,
  (w) => `let half: float = ${digit(w)};
const by = (x: float) => { half /= x; return half; };
for (let i: int = 0; (half += i) < ${10 + digit(w)} && i < 4; i++) { half *= 1.5; if (by(2) > 3) continue; ${w.note('half')} }
${w.note('[half / 2, by(4) + half]')}`,
  // Parsed JSON.
  (
    w,
  ) => `const save = JSON.parse_string('{"n": ${digit(w)}, "l": [${digit(w)}, 2], "o": {"i": ${digit(w)}}, "k": null}') as { n: int; l: int[]; o: { i: int; j?: int } | null; k: int[] | null };
switch (save.n / 2) { case 0: case 1: case ${digit(w)} / 2: ${w.note('save.n / 2')} break; default: ${w.note('(save.n + 1) / 4')} }
save.k ??= save.l;
save.o!.j ??= save.k.size() + (save.o?.i ?? 1);
const grow = (by: int) => { save.n += by; save.l.append(save.n); return save.l; };
${w.note('[grow(1).size(), save.n, save.k === null, save.o?.j, save.o!.i / 2, grow(2)[save.n % 2]! / 2]')}`,
  (
    w,
  ) => `const all = JSON.parse_string('[{"id": 1, "tags": ["a"]}, {"id": ${digit(w)}}]') as { id: int; tags?: string[] }[];
let total: int = 0;
for (const one of all) { const add = () => { total += one.id; one.tags ??= []; one.tags.append(str(total)); }; add(); if (one.id > ${digit(w)}) add(); }
${w.note('[total, total / 2, all.map((one) => (one.tags ?? []).size() + one.id), all[1]!.tags?.[0] ?? null]')}`,
  // Functions that call themselves, with what is around them.
  (w) => `let steps: int = 0;
const walk = (n: int, seen: int[] | null = null): int[] => { steps++; const list = seen ?? []; if (n <= 0) return list; list.append(n % 3 === 0 ? steps : n); return walk(n - ${1 + w.random.below(2)}, list); };
${w.note(`[walk(${digit(w)}), steps, walk(${digit(w)}, [${int(w)}]).size() / 2]`)}`,
  (w) => `const memo: Record<string, int> = {};
let misses: int = 0;
const fib = (n: int): int => memo[str(n)] ??= (misses += 1, n < 2 ? n : fib(n - 1) + fib(n - 2));
${w.note(`[fib(${digit(w)}), misses, fib(${digit(w)}), misses]`)}`,
  // Fields and defaults with a prelude, in classes that extend one another.
  (w) => `const late = new $C.Late(${w.random.pick(['', digit(w).toString()])});
${w.note('[late.list, late.first, late.second, late.third / 2, late.read(), $C.Late.made]')}
const early: $C.Early = late;
${w.note(`[early.read(), early.sum(${digit(w)}), early.sum(1, 2), (early as $C.Late).second]`)}`,
  // Values of several types.
  (
    w,
  ) => `const mixed: (int | string | null)[] = [${int(w)}, '${digit(w)}', null, ''];
let hits: int = 0;
const same = (a: int | string | null, b: int | string | null) => { if (a === b) hits += 1; return a === b; };
for (const a of mixed) { const b = a || ${digit(w)}, c = a ?? '${digit(w)}'; ${w.note("[same(a, b), same(a, c), typeof a === 'number' ? a / 2 : a && a + '!']")} }
${w.note('hits')}`,
  (w) => `const table: Record<string, Record<string, int>> = {};
for (const name of ['a', 'b', 'a', 'c']) { const row = table[name] ??= { n: 0 }; row['n']! += ${1 + digit(w)}; (table['b'] ??= { n: 1 })['last'] = row['n']!; }
${w.note("[table['a']?.['n'], table['b'], table['c']?.['x'] ?? -1, table['d']?.['n'] ?? null]")}`,
];

/** The same, in a function that may wait. */
export const MIXED_ASYNC_SNIPPETS: readonly Snippet[] = [
  (w) => `let n: int = ${digit(w)}, o: $C.A | null = ${w.of('$C.A | null')};
const go = async (by: int): Promise<int> => { n += by; const got = (o?.look(await $C.wait(n % 5)) ?? n) + n++; if (n > ${digit(w)}) o = null; return got; };
${w.note(`[await go(${digit(w)}) + n, n, o == null, (await go(1)) / 2]`)}`,
  (w) => `const list: int[] = [];
let turn: int = 0;
while ((turn += await $C.wait(${1 + w.random.below(3)})) < 7) { const add = async (x: int) => { list.append(x + turn); await $C.frame(); return list.size(); }; if ((await add(turn)) > 2) break; }
${w.note('[list, turn]')}`,
  (
    w,
  ) => `const save = JSON.parse_string('{"n": ${digit(w)}, "o": null}') as { n: int; o: int[] | null };
save.o ??= [await $C.wait(save.n % 3), save.n];
switch ((await $C.wait(save.o.size())) / 2) { case 1: ${w.note('save.o[0]! / 2')} break; default: ${w.note("'other'")} }
${w.note('save.o?.map((x) => x + save.n) ?? null')}`,
  (w) => `let depth: int = 0;
const down = async (n: int): Promise<int> => { depth += 1; if (n <= 0) return await $C.wait(depth % 4); return (await down(n - 1)) + depth; };
${w.note(`[await down(${w.random.below(4)}), depth, await down(1)]`)}`,
];

export const MIXED_CLASSES = `
export class Early extends RefCounted {
static made: int = 0;
static next(): int | null { $C.Early.made += 1; return $C.Early.made % 2 === 0 ? $C.Early.made : null; }
first: int = $C.Early.next() ?? 5;
list: int[] = [this.first++, this.first];
constructor(by: int = $C.Early.next() ?? 7) { super(); this.first += by; }
read(): int { return this.first; }
sum(a: int, b: int = a + (this.list[0] ?? 1), c: int | null = null): int { return a * 100 + b * 10 + (c ??= this.read()); }
}
export class Late extends Early {
second: int = ($C.Early.next() ?? 2) + this.first;
third: float = this.second;
constructor(by?: int) { super(by ?? 3); this.third = this.second += 1; }
read(): int { return super.read() + (this.second ||= 4); }
}`;
