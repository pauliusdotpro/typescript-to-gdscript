import type { Inner } from './forms.ts';

export interface Around extends Inner {
  /** Statements around one more level, with these locals to read. */
  block(...locals: string[]): string;
  note(value: string): string;
}

export type Snippet = (w: Around) => string;

const int = (w: Around) => w.of('int');
const digit = (w: Around) => w.random.below(9);

/** Closures that share variables with the code around them, or call themselves. */
const SHARED: readonly Snippet[] = [
  (
    w,
  ) => `const counter = (from: int) => { const by = ${digit(w)}; return () => { from += by; return from; }; };
const one = counter(${int(w)}), two = counter(${digit(w)});
one();
${w.note('[one(), two(), one()]')}`,
  (w) => `const fs: (() => int)[] = [];
for (let i: int = 0, k: int = ${digit(w)}; i < 5; i++) {
if (i === ${w.random.below(5)}) continue;
fs.append(() => { i += ${digit(w)}; k++; return i * 100 + k; });
if (i % 2 === ${w.random.below(2)}) k += ${digit(w)};
${w.random.chance(0.5) ? `if (k > ${10 + digit(w)}) break;` : ''}
}
for (const f of fs) ${w.note('f() + f()')}`,
  (w) => `let sum: int = 0, last = '';
for (const x of ${w.of('int[]')}.duplicate()) {
let own = x % 100;
const add = () => { own += 1; sum = (sum + own) % 1000; last = str(own); };
add();
if (own > ${digit(w)}) add();
}
${w.note('[sum, last]')}`,
  (w) => `const read = () => late + ${digit(w)};
const write = (x: int) => { late = x % 1000; };
let late: int = ${digit(w)};
write(${int(w)});
${w.note('[read(), late]')}`,
  (
    w,
  ) => `const down = (n: int, by: int = 1): int => n <= 0 ? ${digit(w)} : 1 + down(n - by${w.random.chance(0.5) ? ', by' : ''});
${w.note(`[down(${digit(w)}), down(${digit(w)}, 2)]`)}`,
  (w) => `let visits: int = 0;
const even = (n: int): bool => { visits++; return n === 0 ? true : odd(n - 1); };
const odd = (n: int): bool => n === 0 ? false : even(n - 1);
${w.note(`[even(${digit(w)}), odd(${digit(w)}), visits]`)}`,
  (w) => `let step: (n: int) => int = (n) => n + 1;
const twice = (n: int) => step(step(n));
${w.note(`twice(${digit(w)})`)}
step = (n) => n * ${digit(w)};
${w.note(`twice(${digit(w)})`)}`,
  (w) => `let best: int | null = null;
let list = ${w.of('int[]')}.duplicate();
const see = (x: int) => { if (best === null || x > best) best = x; };
for (const x of list) see(x);
const size = () => list.size();
list = [${digit(w)}, ${digit(w)}, ${digit(w)}, ${digit(w)}];
${w.note('[best, size()]')}`,
];

/** Things people write that take several statements to show. */
export const SNIPPETS: readonly Snippet[] = [
  // Whole numbers where a fraction comes out.
  (w) => `const whole: int = ${int(w)} % 50;
const loose = ${1 + 2 * w.random.below(9)};
let half = whole / 2;
half += loose / 4;
${w.note('half')}
${w.note('[whole / 4, loose / whole === whole / loose, 2 ** -(whole & 3), loose % 4]')}
const floored: int = int(whole / 3);
${w.note('[floored, int(whole / -3) * 2]')}`,
  (
    w,
  ) => `const maybe: float | null = $C.maybe(${digit(w)}) == null ? null : 2.5;
${w.note(`(maybe != null ? maybe : ${1 + 2 * w.random.below(4)}) / 2`)}
const floats: float[] = [];
${w.note(`floats.reduce((p, q) => p + q, ${1 + 2 * w.random.below(4)}) / 2`)}`,
  (w) => `const give: () => float = (): int => ${digit(w)};
const ints: Record<string, int> = { a: ${digit(w)} };
const loose: Record<string, float> = ints;
const kept = { n: ${digit(w)}, x: 0.5 };
kept.x = kept.n;
${w.note("[give() / 2, loose['a']! / 2, kept.n / 4, kept.x / 4]")}`,
  (
    w,
  ) => `const box = new $C.Box<float>(${digit(w)}), other: any = [5, ${digit(w)}];
const n: int = -${1 + digit(w)};
const asked: float = n;
${w.note('[box.held / 2, other[1] / 2, n / 2, 2 ** n, other.has(-asked), [0.5, 1, 2].has(-n)]')}`,
  (w) => `const small: Record<int, string> = { 1: 'a', 2: 'b' };
const two: float = 4;
let bits = ${digit(w)};
bits |= 1 << int(two / 2);
${w.note('[small[int(two / 2)], bits & 7, bits]')}`,
  ...SHARED,
  // Closures.
  (w) => `const held: int[] = [${int(w)}];
const bump = (by: int): int => { held[0]! += by; return held[0]!; };
bump(${int(w)});
${w.note(`bump(${digit(w)})`)}
${w.note('held[0]!')}`,
  (
    w,
  ) => `const adder = (p: int) => (q: int): int => { const r = p * 10; return r + q; };
const three = adder(${int(w)});
${w.note(`three(${int(w)})`)}`,
  (w) => `const later: (() => int)[] = [];
for (let i: int = 0; i < 3; i++) { const j = i * ${digit(w)}; if (i === ${w.random.below(3)}) continue; later.append(() => i + j); }
for (const f of later) ${w.note('f()')}`,
  (
    w,
  ) => `const outer = (a: int): int => { const inner = (a: int) => a * 2; return inner(a + 1) + a; };
${w.note(`outer(${int(w)})`)}`,
  (
    w,
  ) => `const kit = { f: (a: int): int => a + ${digit(w)}, name: 'kit', g: (a: string) => a + '!' };
${w.note(`kit.f(${int(w)})`)}
${w.note(`kit.g(kit.name)`)}`,
  (w) => `const seen: int[] = [];
$C.each(${1 + w.random.below(4)}, (i) => { if (i === ${w.random.below(3)}) return; seen.append(i); });
${w.note('seen')}`,
  (
    w,
  ) => `const first = (list: int[]): int => { for (const x of list) { for (const y of list) { if (x + y > ${digit(w)}) return x * 10 + y; } } return -1; };
${w.note(`first(${w.of('int[]')})`)}`,
  // Signals.
  (w) => `const bell = new $C.Bell();
bell.rung.connect((n, s) => { $C.LOG.append([n, s]); });
const again = (n: int, _s: string) => { $C.LOG.append(n * ${digit(w)}); };
bell.rung.connect(again);
bell.ring(${int(w)});
bell.rung.disconnect(again);
bell.ring(${int(w)});
${w.note('bell.count')}`,
  // Order and number of calls in loop heads.
  (
    w,
  ) => `for (let i: int = $C.t(${900 + digit(w)}, 0); i < $C.t(950, 3); i += $C.t(951, ${1 + w.random.below(2)})) {
if (i === 1) continue;
${w.block('i')}
}`,
  (w) => `let turns: int = 0;
while (turns < 6 && $C.next() % ${2 + w.random.below(4)} !== 0) {
turns++;
${w.block()}
if ($C.next() % 3 === 0) continue;
$C.LOG.append('odd');
}`,
  (w) => `for (const zx of $C.t(960, ${w.of('int[]')}).duplicate()) {
${w.block('zx')}
}`,
  (w) => `const grown: int[] = [1, 2];
for (const x of grown) { if (grown.size() < ${3 + w.random.below(4)}) grown.append(x * 2); }
${w.note('grown')}`,
  // Calls.
  (w) => `${w.note(`$C.defaults(${int(w)})`)}
${w.note(`$C.defaults(${int(w)}, ${int(w)})`)}`,
  (w) => `${w.note(`$C.gather('r', ${int(w)}, ${int(w)})`)}
${w.note(`$C.gather('')`)}`,
  (w) => `${w.note(`$C.fact(${w.random.below(6)})`)}
${w.note(`$C.even(${w.random.below(7)})`)}`,
  (w) => `$C.grade = ${int(w)};
$C.grade += ${digit(w)};
${w.note('$C.grade')}`,
  // Objects.
  (w) => `const one = ${w.of('$C.A')};
const two = one;
two.n = ${digit(w)};
const three = new $C.Holder(one);
three.held.n += 1;
${w.note('[one.n, two.n, three.held === two, three.read()]')}`,
  (w) => `const root = new $C.Branch(${digit(w)});
root.add(${digit(w)}).add(${digit(w)});
root.add(${digit(w)});
${w.note('root.sum()')}
${w.note('root.depth()')}`,
  (w) => `const box = new $C.Box<int>(${int(w)});
box.held += 1;
const words = box.map((v) => 'v' + str(v));
words.all.append(words.held + ${w.of('string')});
${w.note("[box.held, box.all, words.held, words.all, words.swap('z'), words.held]")}`,
  (w) => `const boxed = new $C.Box<$C.A>(${w.of('$C.A')});
boxed.held.n = ${int(w)} % 100;
${w.note('[boxed.all[0]!.n, boxed.map((v) => v.look(2)).held]')}`,
  (
    w,
  ) => `const animals: $C.Shape2[] = [new $C.Square(${digit(w)}), new $C.Line(${digit(w)})];
for (const one of animals) ${w.note('[one.area(), one.text()]')}`,
  (
    w,
  ) => `const nested: { a: { b: { c: int }[]; d?: string } } = { a: { b: [{ c: ${int(w)} }, { c: 2 }] } };
nested.a.b[1]!.c += ${int(w)};
const part = nested.a.b[0]!;
part.c -= 1;
nested.a.b.append({ c: part.c });
${w.note('nested')}
${w.note('nested.a.d == null')}`,
  (w) => `const n: int = ${digit(w)};
const x: float = ${digit(w)};
const both = { n, x, ['k' + str(${digit(w)})]: n };
${w.note('both')}
${w.note('both.x / 2')}`,
  (
    w,
  ) => `const held = { sum: 0 as int, add: (x: int): void => { $C.LOG.append(x); } };
for (;;) { held.sum += 2; held.add(held.sum); if (held.sum > ${digit(w)}) break; }
let low: int = 0, high: int = ${digit(w)};
while (low < high) { const mid: int = (low + high) >> 1; if (mid * mid < ${int(w)}) low = mid + 1; else high = mid; }
${w.note('[low, high, held.sum]')}`,
  (w) => `const counter = new $C.Counted(${digit(w)});
const other: $C.Counted = new $C.Special(${digit(w)});
counter.step().step();
other.step();
${w.note('[$C.Counted.made, counter.value, other.value, other.name(), counter.name()]')}
${w.note('other instanceof $C.Special ? other.extra(1) : -1')}`,
  // Values that come and go.
  (w) => `let maybe: int | null = null;
for (const i of range(${1 + w.random.below(4)})) { if (maybe == null) maybe = i + ${digit(w)}; else if (maybe > 4) maybe = null; else maybe += 2; ${w.note('maybe')} }`,
  (w) => `let text = '';
for (const part of ['a', 'b', ${w.of('string')}]) { text += part; if (len(text) > 4) break; text = part + text; }
${w.note('text')}`,
  (
    w,
  ) => `const pick = (n: int): string => n > 6 ? n > 8 ? 'x' : 'y' : n > 3 ? 'z' : 'w';
${w.note(`pick(${int(w)})`)}`,
  (
    w,
  ) => `const kind = (n: int): string => { switch (n % 3) { case 0: return 'zero'; case 1: case 2: { if (n > 4) return 'big'; } } return 'end'; };
${w.note(`kind(${int(w)})`)}`,
  (w) => `const total = $C.sum_of(new $C.A(${digit(w)}), new $C.B(${digit(w)}));
${w.note('total')}`,
  // Numbers of either kind, and text of anything.
  (w) => `const whole: float = ${digit(w)};
const half: float = whole / 2, nothing: string | null = null, o: { a?: int } = {};
${w.note('[`${whole} ${half} ${half * 2 + 0.1}`, String(half + 1), `${nothing} ${o.a}`, `${whole / 3}`]')}
switch (half) {
case 0: case 1: case 2: case 3: case 4: { ${w.block()} ${w.note("'whole'")} break; }
case whole - half: { if (whole > 5) break; ${w.note("'half'")} break; }
default: ${w.note("'neither'")}
}
switch (half * 2) { case whole: ${w.note("'same'")} }`,
  (
    w,
  ) => `const save = JSON.parse_string('{"n": ${digit(w)}, "e": 1}') as { n: int; e: $C.E };
switch (save.n) { case ${digit(w)}: ${w.note("'found'")} break; case ${digit(w)}: ${w.note("'other'")} }
switch (save.e) { case $C.E.P: ${w.note("'P'")} break; default: ${w.note("'not P'")} }
${w.note('`${save.n}`')}`,
  (
    w,
  ) => `const text = '{"n": ${digit(w)}, "l": [1, ${digit(w)}], "d": {"a": 2}, "o": [{"i": ${digit(w)}}], "t": [1, "x", null], "v": ${1 + w.random.below(2)}, "x": 4}';
const raw: any = JSON.parse_string(text);
const got = ${w.random.pick(['raw', 'JSON.parse_string(text)', 'JSON.parse_string(JSON.stringify(raw))'])} as { n: int; l: int[]; d: Record<string, int>; o: { i: int; none?: int }[]; t: [int, string, int | null] } & ({ v: 1; x: int } | { v: 2; x: string | int });
const list: int[] = got.l;
list.append(${int(w)});
got.o[0]!.i += ${digit(w)};
${w.note("[str(got.n), list.has(1), str(got.d['a']), str(got.o[0]!.i), str(got.t[0]), got.t[2], str(got.x)]")}
${w.note('[list, got.l.size(), got.n / 2, str((raw.o as { i: int }[])[0]!.i), str(raw.n as int)]')}`,
  // Keys are text, and whole numbers have one kind.
  (
    w,
  ) => `const bag: Record<string, int> = {}, by_number: Record<number, string> = { 1: 'a', 2: 'b', 4: 'c' };
const at: float = ${digit(w)};
bag.zed = ${digit(w)}; bag['alpha'] = 2; bag[at] = 3; bag.zed += 1;
const keys = bag.keys(); keys.sort();
${w.note("[keys, bag[at], by_number[at / 2] ?? 'none', at / 2 in by_number]".replace("by_number[at / 2] ?? 'none'", 'at / 2 in by_number ? by_number[at / 2] : null'))}`,
  // Values of several types.
  (
    w,
  ) => `const mixed: (int | string | bool | null)[] = [${digit(w)}, '${digit(w)}', true, null, ${int(w)}];
const wanted: int | string = ${w.random.pick(["'3'", '3'])};
for (const one of mixed) ${w.note(`[one === wanted, one === 3, one !== '3', one === true, one === null]`)}`,
  (
    w,
  ) => `const one: int[] = [${digit(w)}], two: int[] = one.duplicate(), same = one;
switch (one) { case two: ${w.note("'two'")} break; case same: ${w.note("'same'")} }
switch ($C.t(960, ${digit(w)})) {}`,
  // Ways out of a case.
  (w) => `for (const i of range(5)) {
switch (i) {
case 0: { if (${w.of('bool')}) { ${w.block('i')} break; } ${w.note("'kept'")} break; }
case 1: { if (i > ${digit(w)}) { ${w.note("'a'")} } else if (${w.of('bool')}) { break; } else { break; } ${w.note("'b'")} break; }
case 2: { if (${w.of('bool')}) continue; else { ${w.block('i')} } break; }
case ${3 + w.random.below(2)}: break;
default: { if (i === 3) { break; } $C.LOG.append(i); }
}
$C.LOG.append('next');
}`,
];

/** The same, in a function that may wait. */
export const ASYNC_SNIPPETS: readonly Snippet[] = [
  (
    w,
  ) => `const slow = async (n: int): Promise<int> => { $C.LOG.append(n); await $C.frame(); return n * 2; };
${w.note(`await slow(${int(w)})`)}
if ((await slow(${digit(w)})) > 5 && (await slow(3)) > 5) ${w.note('await slow(await slow(1))')}`,
  () => `let left: int = 3;
while ((await $C.wait(left)) > 1) { left -= 1; if (left === 2) continue; $C.LOG.append('after'); }`,
  (w) => `const bell = new $C.Bell();
bell.ring_soon(${digit(w)});
const got = await bell.done;
${w.note('got')}`,
  (w) =>
    `for (const x of [1, 2, 3]) { if ((await $C.wait(x)) === ${w.random.below(4)}) break; }`,
  (
    w,
  ) => `const list: int[] = [await $C.wait(${digit(w)}), await $C.wait(${digit(w)})];
${w.note('list')}
${w.note(`$C.defaults(await $C.wait(1), await $C.wait(2))`)}`,
  (w) => `const job = new $C.Job(${digit(w)});
${w.note(`await job.run(${digit(w)})`)}
${w.note('job.steps')}`,
  (w) => `switch (await $C.wait(${w.random.below(3)})) {
case 1: { $C.LOG.append(await $C.wait(5)); break; }
case 0: { ${w.block()} break; }
default: { $C.LOG.append('default'); break; }
}`,
];

/** Members of the class that these use. */
export const SNIPPET_MEMBERS = `
static ticks: int = 0;
static _grade: int = 1;
static get grade(): int { return $C._grade * 2; }
static set grade(v: int) { $C._grade = v % 100; }
static next(): int { $C.ticks += 1; return $C.ticks; }
static each(count: int, f: (i: int) => void): void { for (const i of range(count)) f(i); }
static defaults(a: int, b: int = a * 2, c: int = $C.t(970, b + 1)): int { return a * 100 + b * 10 + c; }
static gather(name: string, ...all: int[]): string { let s = name; for (const x of all) s += str(x) + ','; return s + str(all.size()); }
static sum_of(...all: $C.A[]): int { let n: int = 0; for (const a of all) n = n * 10 + a.n; return n; }
static fact(n: int): int { return n <= 1 ? 1 : n * $C.fact(n - 1); }
static even(n: int): bool { return n === 0 ? true : $C.odd(n - 1); }
static odd(n: int): bool { return n === 0 ? false : $C.even(n - 1); }
static async frame() { await (Engine.get_main_loop() as SceneTree).process_frame; }
static async wait(n: int): Promise<int> { $C.LOG.append('wait'); if (n % 2 === 0) await $C.frame(); return n; }`;

export const SNIPPET_CLASSES = `
export class Bell extends RefCounted {
count: int = 0;
rung = gd.signal<[n: int, s: string]>();
done = gd.signal<[n: int]>();
ring(n: int): void { this.count += 1; this.rung.emit(n, 'r' + str(this.count)); }
async ring_soon(n: int) { await $C.frame(); this.count += 5; this.done.emit(n + this.count); }
}
export class Holder extends RefCounted {
held: $C.A;
constructor(held: $C.A) { /*super*/ this.held = held; }
read(): int { const held = this.held; return held.n; }
}
export class Branch extends RefCounted {
value: int;
children: Branch[] = [];
parent: Branch | null = null;
constructor(value: int) { /*super*/ this.value = value; }
add(value: int): Branch { const child = new $C.Branch(value); this.children.append(child); child.value += this.value; return child; }
sum(): int { let total: int = this.value; for (const child of this.children) total += child.sum(); return total; }
depth(): int { let most: int = 0; for (const child of this.children) most = maxi(most, child.depth()); return most + 1; }
}
export class Box<T> extends RefCounted {
held: T;
all: T[] = [];
constructor(held: T) { /*super*/ this.held = held; this.all.append(held); }
map<U>(f: (value: T) => U): Box<U> { return new $C.Box<U>(f(this.held)); }
swap(next: T): T { const before = this.held; this.held = next; return before; }
}
export class Counted extends RefCounted {
static made: int = 0;
value: int;
protected readonly by: int = 2;
constructor(value: int) { /*super*/ this.value = value; $C.Counted.made += 1; }
step(by: int = this.by): this { this.value += by; return this; }
name(): string { return 'counted ' + str(this.value); }
}
export class Special extends Counted {
private log: int[] = [];
step(by: int = 5): this { this.log.append(by); return super.step(by * 2); }
extra(n?: int): int { return this.log.size() + (n != null ? n : 7); }
name(): string { const text = super.name(); return text.to_upper() + str(this.extra()); }
}
export abstract class Shape2 extends RefCounted {
side: int = 0;
abstract area(): int;
text(): string { return 'area ' + str(this.area()); }
}
export class Square extends Shape2 {
constructor(side: int) { /*super*/ this.side = side; }
area(): int { return this.side * this.side; }
}
export class Line extends Shape2 {
constructor(side: int) { /*super*/ this.side = side; }
area(): int { return 0; }
text(): string { return super.text() + \`, side \${this.side}\`; }
}
export class Task extends RefCounted {
steps: string[] = [];
async run(n: int): Promise<int> { this.steps.append('start'); await $C.frame(); this.steps.append('end'); return n; }
}
export class Job extends Task {
by: int;
constructor(by: int) { /*super*/ this.by = by; }
async run(n: int): Promise<int> { const got = await super.run(n + 1); this.steps.append(str(got)); return got * this.by; }
}`;
