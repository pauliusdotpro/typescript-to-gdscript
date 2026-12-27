import type { FeatureCase } from '../feature.ts';

const TRACED = `
log: string[] = [];
list_: int[] = [4, 5];
get list(): int[] { this.log.append('list'); return this.list_; }
bag_: Record<string, int> = { a: 1 };
get bag(): Record<string, int> { this.log.append('bag'); return this.bag_; }
named_: Dictionary<int, string> = { 1: 'a' };
get named(): Dictionary<int, string> { this.log.append('named'); return this.named_; }
get at(): int { this.log.append('at'); return 1; }
get key(): string { this.log.append('key'); return 'a'; }`;

/** Where two features meet that work on their own. */
export const found: { feature: string; name: string; case: FeatureCase }[] = [
  // ─── Values that go into a variable or a lambda first ──────
  {
    feature: 'op_nullish_assignment',
    name: 'cb_list_goes_on_typed',
    case: {
      members: `
size(l: int[]) { return l.size(); }
words(d: Dictionary<int, string>) { return d.size(); }
lists: Record<string, int[]> = { a: [1] };
list: int[] | null = null;
by_number: Dictionary<int, string> | null = null;`,
      run: `
const g: int = 2;
let local: int[] | null = null;
this.lists['b'] ??= [g, 1];
return [
  this.size(this.lists['b']!), this.size(this.lists['c'] ??= [g, 3]), this.size(this.lists['c']!),
  this.size(this.list ??= [g, 3]), this.size(local ??= [g]), this.size(this.lists['d'] ||= [g]),
  this.words(this.by_number ??= { 1: 'a' }),
];`,
    },
  },
  {
    feature: 'op_nullish_assignment',
    name: 'cb_whole_number_into_a_float',
    case: {
      members: `f: float | null = null;`,
      run: `
let x: float | null = null;
x ??= 3;
this.f ??= 5;
const o: { k?: float } = {};
o.k ??= 7;
const d: Record<string, float> = {};
d['q'] ||= 9;
let y = 1.5;
y &&= 3;
return [x / 2, this.f / 2, o.k / 2, d['q']! / 2, y / 2];`,
    },
  },
  {
    feature: 'cl_field',
    name: 'cb_typed_value_behind_a_prelude',
    case: {
      members: `
static maybe(n: int): string | null { return n > 1 ? null : 'x'; }
words: string[] = [$C.maybe(1) ?? 'none', $C.maybe(2) ?? 'none'];
by_number: Dictionary<int, string> = { 1: $C.maybe(2) ?? 'two' };
take(list: int[] = [len($C.maybe(1) ?? ''), 2]) { return list; }`,
      run: `return [this.words, this.by_number[1]!, this.take()];`,
    },
  },
  {
    // Godot looks for `self` in the class behind it when nothing is in between.
    feature: 'st_default_parameter',
    name: 'cb_lambda_next_to_an_inner_class',
    case: {
      js: false,
      namespace: `
export class Inner extends RefCounted { n: int = 1; get t(): int { return 5; } }
export class Child extends Inner { m(f: () => int = () => this.t) { return f(); } }
export class Last extends Child { z: int = 1; m(f: () => int = () => this.z) { return f(); } }
export class Other extends Inner { y: int = 1; }`,
      members: `
q: int | null = null;
twice(n: int) { return n * 2; }
m(f: () => int = () => this.twice(4)) { return f(); }
sum(n: int | null = null, x: int = n ?? this.twice(this.twice(1) + (this.q ?? 3))) { return x; }`,
      run: `return [this.m(), this.sum(), new $C.Child().m(), new $C.Last().m()];`,
      expect: [8, 10, 5, 1],
    },
  },
  // ─── Order ─────────────────────────────────────────────────
  {
    feature: 'op_property_access',
    name: 'cb_object_before_the_index',
    case: {
      members: TRACED,
      run: `
const a = [this.list[this.at]!, this.bag[this.key]!];
const b = this.named[this.at];
this.bag[this.key];
this.list[this.at] = this.at;
return [a, b, this.log];`,
    },
  },
  {
    feature: 'st_switch',
    name: 'cb_case_with_a_sign_before_a_variable',
    case: {
      members: `n: int = 2;`,
      run: `
const out: string[] = [];
for (const x of [-2, -3, 1]) {
  switch (x) { case -this.n: out.append('minus'); break; case ~this.n: out.append('bits'); break; default: out.append('other'); }
}
return out;`,
    },
  },
  {
    feature: 'st_switch',
    name: 'cb_case_of_a_shared_variable',
    case: {
      run: `
let n: int = 2;
const more = () => { n += 1; return n; };
const out: any[] = [];
switch (more()) { case n: out.append('n'); break; default: out.append('other'); }
switch (n - 1) { case n: out.append('n'); break; case more() - 2: out.append(n); }
return out;`,
    },
  },
  {
    feature: 'st_switch',
    name: 'cb_case_of_a_text_with_a_number',
    case: {
      run: `
const out: string[] = [];
for (const s of ['a1', 'btrue', 'c']) {
  switch (s) { case 'a' + 1: out.append('number'); break; case 'b' + (1 < 2): out.append('bool'); break; default: out.append(s); }
}
return out;`,
    },
  },
  {
    feature: 'st_default_parameter',
    name: 'cb_lambda_with_the_name_of_a_parameter',
    case: {
      members: `m(Node: int, x: int, f: int = ((n: int) => { const Node = n * 2; const x = Node + 1; return x; })(Node)): int { return f + x; }`,
      run: `return this.m(3, 1);`,
    },
  },
  {
    feature: 'op_division',
    name: 'cb_division_beside_a_float',
    case: {
      members: `static same<T>(value: T): T { return value; }
list: float[] = [5];`,
      run: `
const one: int = 1;
return [int(one / 2 - $C.same<float>(5.0)), int(one / 2 - this.list[0]!)];`,
    },
  },
  {
    feature: 'op_assignment',
    name: 'cb_whole_number_from_an_assignment',
    case: {
      members: `
n_: int = 4;
get n(): int { return this.n_; }
set n(v: int) { this.n_ = v; }
m: int = 2;
list: int[] = [5, 6, 7];`,
      run: `
const texts = [str((this.n = this.n % 10) % 10), str((this.m &&= this.n % 3) % 5), str((this.m += 1) % 2), str(this.m++ % 2)];
return [texts, this.list[(this.n = this.n = this.m + 1) % 2]!, (this.m -= 1) / 2];`,
    },
  },
  {
    feature: 'li_array_reduce',
    name: 'cb_kind_of_the_result',
    case: {
      members: `d: Record<string, int> = { a: 1 };
list: int[] = [1, 2];
index: int = 3;`,
      run: `
const x = this.list.reduce((p, q) => (p * 2 + q) % 100, this.index * 3);
const half = this.list.reduce((p, q) => p / 2 + q, 1);
return [
  x % 5, str(x), half / 2, this.list[this.list.reduce((p, q) => (p + q) % 2, 1)]!,
  (this.d['c'] ?? this.list.reduce((p, q) => (p * 2 + q) % 100, this.index * 3)) % 5,
];`,
    },
  },
  {
    feature: 'st_for',
    name: 'cb_same_name_in_the_body_and_in_the_step',
    case: {
      run: `
const out: int[] = [];
let sum: int = 0;
for (let i: int = 0; i < 3; i += ((n: int) => { const value = n * 1; return value; })(1)) {
  const value = i * 10;
  sum += value;
  out.append(sum);
}
return out;`,
    },
  },
  {
    feature: 'st_switch',
    name: 'cb_case_that_changes_a_local',
    case: {
      run: `
let x: int = 1;
switch (3) { case (x += 2): break; default: x = 9; }
return x;`,
      status: 'refused',
      by: 'converter',
      says: "`x` can't be changed here",
    },
  },
  {
    feature: 'st_default_parameter',
    name: 'cb_default_that_changes_a_parameter',
    case: {
      members: `f(a: int, b: int = a++): int { return a * 10 + b; }`,
      run: `return this.f(1);`,
      status: 'refused',
      by: 'converter',
      says: "`a` can't be changed here",
    },
  },
  {
    feature: 'st_switch',
    name: 'cb_second_of_two_cases_needs_statements',
    case: {
      members: `log: any[] = [];
t(n: string) { this.log.append(n); return n; }`,
      run: `
const e: string = '';
switch (e) { case '': case this.t('') || 'x': this.log.append(1); }
switch (e) { case 'q': case this.t('') || 'x': case this.t(''): this.log.append(2); break; default: this.log.append(3); }
return this.log;`,
    },
  },
  {
    feature: 'op_nullish_coalescing',
    name: 'cb_empty_list_beside_a_typed_one',
    case: {
      members: `
walk(n: int, seen: int[] | null = null): int[] { const list = seen ?? []; if (n > 0) list.append(n); return list; }
choose(n: int, seen: int[]): int[] { const list = n > 1 ? seen : [n]; return list; }
words(seen: Dictionary<int, string> | null): Dictionary<int, string> { const d = seen || { 1: 'a' }; return d; }
other(n: int, seen: int[]) { const list = n > 1 ? seen : ['a']; return list; }`,
      run: `
return [this.walk(1), this.walk(2, [5]), this.choose(1, []), this.choose(2, [5]), this.words(null)[1]!, this.other(1, [])];`,
    },
  },
  {
    feature: 'op_conditional',
    name: 'cb_whole_number_or_a_fraction_with_remainder',
    case: {
      run: `
const n: int = 5;
return (n > 9 ? n : [1, 2].reduce((p, q) => (p * 2 + q) % 100, ~n)) % 4;`,
    },
  },
  {
    feature: 'op_division',
    name: 'cb_division_in_a_text_that_may_be_an_int',
    case: {
      members: `static same<T>(value: T): T { return value; }`,
      run: `
const n: int = 3, s = 'x';
const m: int | string = n / 2 + s;
return [$C.same<int | string>(n / 2 + s), m, $C.same<int | string>(s + n / 2)];`,
    },
  },
  // ─── Numbers ───────────────────────────────────────────────
  {
    feature: 'op_unsigned_right_shift',
    name: 'co_count_is_a_float',
    case: {
      run: `
const s: float = 3.0, n: int = 255, m: number = 2;
let q: number = 1024.0;
q >>>= s;
return [n >>> s, n >>> m, -1 >>> 28.0, n >>> (s / 3), q];`,
    },
  },
  {
    feature: 'op_remainder',
    name: 'co_any_and_a_float',
    case: {
      run: `
const a: any = 5, b: any = 2, c: any = 7;
const f: float = 2.5;
let z: any = 9;
z %= f;
return [a % f, f % b, a / 2 % b, c % b, z, (a % f) % c];`,
    },
  },
  {
    feature: 'st_for',
    name: 'co_number_that_takes_whole_steps',
    case: {
      run: `
const list: int[] = [4, 5, 6];
let sum: int = 0;
for (let i: number = 0; i < 3; i++) sum += list[i]!;
for (let i: number = 2; i >= 0; i -= 1) sum += list[i]!;
let k: number = 0;
while (k < 2) { sum += list[k]!; k = k + 1; }
return sum;`,
    },
  },
  {
    feature: 'st_for',
    name: 'co_number_that_takes_half_steps',
    case: {
      js: false,
      run: `
const list: int[] = [4, 5, 6];
let sum: int = 0;
for (let i: number = 0; i < 2; i += 0.5) sum += list[i]!;
return sum;`,
      expect: null,
      status: 'warned',
      says: 'This index may have a fraction',
      gives: 18,
    },
  },
  {
    feature: 'op_bitwise_not',
    name: 'co_not_a_number',
    case: {
      run: `
const x: float = 1e300 * 1e10;
const n: float = x - x;
return [(x | 0) < 0, ~~n < 0];`,
      status: 'differs',
      gives: [true, true],
      doc: 'caveats: Other number arithmetic',
    },
  },
  {
    feature: 'op_unary_minus',
    name: 'co_both_zeros_in_a_function',
    case: {
      run: `
const a: float = -0.0;
const b: float = 0.0;
return [1 / a < 0, 1 / b < 0];`,
      status: 'differs',
      gives: [true, true],
      doc: 'caveats: Other number arithmetic',
    },
  },
  // ─── Numbers in lists, and elements that are not there ─────
  {
    feature: 'ty_array',
    name: 'rv_whole_number_in_a_list_of_fractions',
    case: {
      js: false,
      members: `
speeds = [0.5, 1.0, 2.0];
d: Record<string, float> = { a: 1, b: 2.5 };
list() { return [1.0, 3.0]; }`,
      run: `
const i: int = 2, x: float = 2;
const some = [this.speeds.has(1), this.speeds.find(2), this.speeds.count(i), this.speeds.rfind(i)];
this.speeds.erase(1);
const whole = [1, 2], any: any = [1.0, 2];
return [
  some, this.speeds.size(), whole.has(x), whole.has(1), any.has(1), any.find(x),
  this.d.values().has(1), this.list().find(3), this.d.find_key(1), [[1.0], [2.0]].map((l) => l.has(2)),
];`,
      expect: [
        [true, 2, 1, 2],
        ...[2, true, true, true, 1, true, 1, 'a', [false, true]],
      ],
    },
  },
  {
    feature: 'op_nullish_coalescing',
    name: 'rv_element_outside_of_the_list',
    case: {
      members: `
list: int[] = [4, 5, 6];
nodes: $C[] = [];
n: int = 7;`,
      run: `
const out: any[] = [];
for (let i: int = 0; i < 5; i++) out.append([this.list[i - 1] ?? 0, this.list[i] || -1, !this.list[i - 1], this.nodes[i]?.n ?? 1]);
const last = this.list[this.list.size()];
const first = this.nodes[0];
if (!first) out.append('no first');
if (this.nodes[0 - 1] == null) out.append('none before');
const d: Record<string, int> = { a: 0 };
return [out, last == null, 'ab'[2] ?? 'end', d['a'] ?? 5, d['b'] ?? 6, this.list[0]! / 2];`,
    },
  },
  {
    feature: 'op_nullish_coalescing',
    name: 'rv_missing_whole_number_for_a_float',
    case: {
      members: `d: Record<string, int> = { a: 1 };
l: int[] = [1];
x: float = 0;`,
      run: `
const o: { v: float } = { v: this.d['q'] ?? 3 };
this.x = this.l[1] || 5;
const i: int | null = null;
return [o.v / 2, this.x / 2, this.l[i || 9] || 7];`,
    },
  },
  {
    feature: 'st_switch',
    name: 'rv_case_that_waits',
    case: {
      async: true,
      members: `async one(): Promise<int> { return 1; }
none: int | null = null;`,
      run: `
const out: string[] = [];
switch (1 as int) { case (await this.one()) + (this.none ?? 0): out.append('one'); break; default: out.append('other'); }
return out;`,
    },
  },
  {
    feature: 'op_property_access',
    name: 'rv_property_of_an_object_before_a_call_changes_it',
    case: {
      members: `hurt(o: { hp: int }): int { o.hp -= 1; return o.hp; }`,
      run: `
const o: { hp: int; at?: int } = { hp: 5 };
return [o.hp, this.hurt(o), o.hp, o.hp * 10 + this.hurt(o)];`,
    },
  },
  {
    feature: 'st_switch',
    name: 'rv_enum_field_without_a_type',
    case: {
      namespace: 'export enum S { A, B }',
      members: `state = $C.S.A;
other = $C.S.A;
raw: any = 1.0;
set_both() { this.state = $C.S.B; this.other = this.raw; }`,
      js: false,
      run: `
const out: string[] = [];
this.set_both();
switch (this.state) { case $C.S.A: out.append('A'); break; case $C.S.B: out.append('B'); }
switch (this.other) { case $C.S.A: out.append('A'); break; case $C.S.B: out.append('B'); }
return out;`,
      expect: ['B', 'B'],
    },
  },
  // ─── What a report tells ───────────────────────────────────
  ...(
    [
      [
        'signal',
        'const b = new Button(); if (b.pressed) return 1; return 2;',
        'Did you mean `b.button_pressed`?',
      ],
      [
        'signal_without_a_property',
        'const b = new Timer(); if (b.timeout) return 1; return 2;',
        'Connect a function to it',
      ],
      [
        'rid',
        'const b = new Button(); const rid = b.get_canvas_item(); if (rid) return 1; return 2;',
        '`rid.is_valid()`',
      ],
      [
        'vector',
        'const b = new Node3D(); if (!b.position) return 1; return 2;',
        '`b.position !== Vector3.ZERO`',
      ],
      [
        'color',
        'const c = Color(1, 1, 1); if (c) return 1; return 2;',
        '`c !== Color()`',
      ],
    ] as const
  ).map(([name, run, says]) => ({
    feature: 'st_if_else',
    name: `rv_always_true_${name}`,
    case: {
      js: false as const,
      run,
      expect: null,
      status: 'refused' as const,
      by: 'converter' as const,
      says,
    },
  })),
  ...(
    [
      [
        'st_try_catch',
        'try { return 1; } catch { return 2; }',
        'GDScript has no exceptions. Check before the call',
      ],
      ['st_throw', "throw new Error('x');", '`push_error(...)`'],
      [
        'st_do_while',
        'let i: int = 0; do { i++; } while (i < 3); return i;',
        '`while (true) {',
      ],
      [
        'st_function_declaration',
        'function f() { return 1; } return f();',
        '`const name = (...) => { ... }`',
      ],
    ] as const
  ).map(([feature, run, says]) => ({
    feature,
    name: 'rv_what_to_write_instead',
    case: {
      js: false as const,
      run,
      status: 'refused' as const,
      by: 'converter' as const,
      says,
    },
  })),
  // ─── Members by their name in a text ───────────────────────
  ...(
    [
      ['constant_text', `const s = ''; return s['length'] ? 1 : 2;`],
      [
        'constant_key',
        `const k = 'length', s = 'abc'; const n: any = s[k]; return n;`,
      ],
      [
        'optional',
        `const s: string | null = $C.text(); const n: any = s?.['length']; return n;`,
      ],
      [
        'optional_dot',
        `const s: string | null = $C.text(); const n: any = s?.length; return n;`,
      ],
      [
        'other_method',
        `const s: string = 'abc'; const f: any = s['to_upper']; return f == null;`,
      ],
      ['of_a_list', `const l: int[] = [1]; return l['size'] ? 1 : 2;`],
    ] as const
  ).map(([name, run]) => ({
    feature: 'op_property_access',
    name: `co_method_as_value_${name}`,
    case: {
      members: `static text(): string | null { return 'a'; }`,
      run,
      status: 'refused' as const,
      by: 'converter' as const,
      says: 'is the method itself, not its result',
    },
  })),
  {
    feature: 'op_property_access',
    name: 'co_key_named_like_a_method',
    case: {
      run: `
const d: Record<string, int> = { length: 3, size: 4 };
return [d['length'], d['size'], d.length];`,
    },
  },
  {
    feature: 'op_property_access',
    name: 'co_object_as_a_key',
    case: {
      js: false,
      run: `const k: any = { a: 1 }; const o: any = { [k]: 1 }; return o.has('[object Object]');`,
      expect: true,
      status: 'differs',
      gives: false,
      doc: 'caveats: Number keys',
    },
  },
  {
    feature: 'op_typeof',
    name: 'co_json',
    case: {
      run: `return [typeof JSON, typeof JSON === 'object', typeof JSON === 'function'];`,
    },
  },
  {
    feature: 'cl_ts_definite',
    name: 'co_never_set',
    case: {
      members: `x!: int;`,
      run: `return this.x == null;`,
      status: 'differs',
      gives: false,
      doc: 'caveats: Fields that were never set',
    },
  },
  {
    feature: 'ty_type_alias',
    name: 'co_promise_in_an_alias',
    case: {
      async: true,
      top: `
type P<T> = Promise<T>;
type Loader = { later?: Promise<int> };
declare const later: Promise<int>;`,
      members: `async load_it(): P<int> { return 3; }`,
      run: `return await this.load_it();`,
    },
  },
];
