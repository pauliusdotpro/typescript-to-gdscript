import type { Feature } from '../feature.ts';
import { LOGGED_INT } from './operators-traps.ts';

type Cases = Feature['cases'];

/** An object that may be missing, whose methods log. `t` logs its first argument. */
const LINKED = `${LOGGED_INT}
  hp: int = 3;
  next: $C | null = null;
  list: int[] = [4, 5];
  bag: { a?: int; b?: { c: int } } = { b: { c: 6 } };
  cb: ((n: int) => int) | null = null;
  find(name: string): $C | null {
    this.log.append(name);
    return this.next;
  }
  hit(n: int): $C {
    this.log.append('hit');
    this.hp -= n;
    return this;
  }
  link(): $C {
    const other = new $C();
    other.log = this.log;
    this.next = other;
    return other;
  }`;

/** More uses of `a?.b`, with and without something there. */
export const optionalChains: Cases = {
  there_and_not: {
    run: `
const read = (): unknown => [
  this.next?.hp ?? 'none', this.next?.next?.hp ?? 'none', this.next?.list[1] ?? 'none', this.next?.bag.a ?? 'none',
  this.next?.bag.b?.c ?? 'none', this.next?.['hp'] ?? 'none', this.next?.list?.[0] ?? 'none',
];
const before = read();
this.link();
return [before, read()];`,
    members: LINKED,
  },
  calls_run_once: {
    run: `
this.find('a')?.hit(this.t('no', 1));
this.link();
this.find('b')?.hit(this.t('one', 1)).hit(this.t('two', 2));
const hp = this.find('c')?.hit(this.t('three', 0)).hp;
return [hp, this.log];`,
    members: LINKED,
  },
  function_values: {
    run: `
const r: unknown[] = [this.cb?.(this.t('no', 1)) ?? 'none'];
this.cb = (n) => n * 2;
r.append(this.cb?.(this.t('yes', 4)) ?? 'none');
const any: any = { f: (n: int) => n + 1 };
r.append([any.f?.(1), any.g?.(1) ?? 'none', any.h?.i.j ?? 'none']);
return [r, this.log];`,
    members: LINKED,
  },
  conditions: {
    run: `
const r: string[] = [];
if (this.next?.hp) r.append('no');
if (!this.next?.hp) r.append('missing');
const next = this.link();
if (this.next?.hp) r.append('hp');
if (this.next?.list) r.append('list');
next.hp = 0; next.list = [];
if (this.next?.hp) r.append('zero');
if (this.next?.list) r.append('empty list');
if (this.next?.hp === 0 && this.next?.next == null) r.append('both');
while (this.next?.hp !== 2) next.hp += 1;
return [r, next.hp];`,
    members: LINKED,
  },
  in_every_place: {
    run: `
const later = () => this.next?.hp ?? -1;
const out: unknown[] = [later(), this.first, this.with_default(), \`\${this.next?.hp ?? 'none'}\`];
this.link();
for (const x of this.next?.list ?? []) out.append(x);
switch (this.next?.hp) { case 3: out.append('three'); break; default: out.append('other'); }
out.append(later()); out.append(this.with_default());
return out;`,
    members: `${LINKED}
  first: int = this.next?.hp ?? 7;
  with_default(n: int = this.next?.hp ?? 8): int {
    return n;
  }`,
  },
  awaited: {
    async: true,
    run: `
await this.next?.wait(1);
const none = await this.next?.wait(2);
const next = this.link();
await this.next?.wait(3);
const four = await this.next?.wait(4);
return [none == null, four, (await this.next?.wait(5)) ?? 0, next.log];`,
    members: `${LINKED}
  async wait(n: int): Promise<int> {
    this.log.append('w' + str(n));
    return n;
  }`,
  },
  deleted: {
    run: `
const bags: Record<string, { a?: int; b: int }> = { x: { a: 1, b: 2 } };
delete bags['x']?.a; delete bags['y']?.a;
return bags;`,
  },
  freed_object: {
    js: false,
    expect: ['gone', 'gone', true],
    run: `
const node: Node = new Node();
this.kept = node;
node.free();
return [this.kept?.name ?? 'gone', this.kept == null ? 'gone' : 'there', (this.kept ?? null) == null];`,
    members: '  kept: Node | null = null;',
  },
};

/** More uses of `a ?? b`. */
export const nullishValues: Cases = {
  falsy_values_stay: {
    run: `
const n: int | null = 0; const s: string | null = ''; const b: boolean | null = false; const l: int[] | null = [];
return [n ?? 1, s ?? 'x', b ?? true, l ?? [1], this.none ?? 'x', this.none ?? this.none ?? 'y'];`,
    members: '  none: string | null = null;',
  },
  right_side_runs_when_needed: {
    run: `
const r = [this.maybe('a', 1) ?? this.t('b', 2), this.maybe('c', 0) ?? this.t('d', 3), this.maybe('e', 0) ?? this.maybe('f', 0) ?? this.t('g', 4)];
return [r, this.log];`,
    members: `${LOGGED_INT}
  maybe(name: string, n: int): int | null {
    this.log.append(name);
    return n === 0 ? null : n;
  }`,
  },
  in_every_place: {
    run: `
const pick = (n: int | null) => n ?? 5;
const d = { k: this.n ?? 1, l: [this.n ?? 2] };
let total: int = 0;
total += this.n ?? 3;
for (let i: int = this.n ?? 0; i < (this.n ?? 2); i++) total += 1;
return [pick(null), pick(1), d, total, -(this.n ?? 4), (this.n ?? 6) * 2, this.field, (this.n ?? 1) === 1 ? 'a' : 'b', \`\${this.n ?? 'x'}\`];`,
    members: '  n: int | null = null;\n  field: int = this.n ?? 9;',
  },
  statement: {
    run: `
this.n ?? this.t('a', 1);
this.m ?? this.t('b', 1);
return this.log;`,
    members: `${LOGGED_INT}\n  n: int | null = null;\n  m: int | null = 1;`,
  },
  array_of_the_right_type: {
    run: `
const list: int[] = this.list ?? [3, 4];
const wide: float[] = this.wide ?? [1];
return [this.sum(list), this.sum(this.list ?? [1]), wide[0]! / 2];`,
    members: `
  list: int[] | null = null;
  wide: float[] | null = null;
  sum(l: int[]): int {
    let n: int = 0;
    for (const x of l) n += x;
    return n;
  }`,
  },
};

/** `||` and `&&` that hand out an operand. */
export const logicalValues: Cases = {
  both_give_an_operand: {
    run: `
const n: int = 0; const m: int = 7; const s: string = ''; const o: $C | null = null;
return [n || m, m || n, n && m, m && n, s || 'x', s && 'x', (n || m) + 1, n || s || 'last', s && 'text', (o || this) === this];`,
  },
  objects_and_empty_ones: {
    run: `
const a: int[] | null = []; const b: Record<string, int> | null = {}; const c: int[] | null = null;
return [a || [1], b || { x: 1 }, c || [2], a && 1, c && 1];`,
  },
  stop_early: {
    run: `
const r = [this.t('a', 0) || this.t('b', 2), this.t('c', 1) || this.t('d', 2), this.t('e', 0) && this.t('f', 2), this.t('g', 1) && this.t('h', 2)];
return [r, this.log];`,
    members: LOGGED_INT,
  },
  needing_statements: {
    run: `
const r: unknown[] = [];
if (this.n++ && this.n++) r.append('no');
if (this.n++ || this.n++) r.append('yes');
while (this.n < 9 && (this.n += 3)) r.append(this.n);
r.append(this.n > 5 && (this.n = 1) === 1 ? this.n : 'none');
r.append(!(this.n && this.t('x', 0)));
return [r, this.log];`,
    members: `${LOGGED_INT}\n  n: int = 0;`,
  },
};

/** Assignments, `x++` and `,` where their value is used. */
export const assignedValues: Cases = {
  chains: {
    run: `
let a: int; let b: int; let c: int;
a = b = c = this.t('x', 4);
this.n = this.list[this.t('i', 0)] = a + 1;
return [a, b, c, this.n, this.list, this.log];`,
    members: `${LOGGED_INT}\n  n: int = 0;\n  list: int[] = [0];`,
  },
  setters_run_once: {
    run: `
const a = (this.v = 5); const b = (this.v += 2); const c = this.v++; const d = ++this.v;
return [a, b, c, d, this.log];`,
    members: `
  log: string[] = [];
  _v: int = 0;
  get v(): int {
    this.log.append('get');
    return this._v;
  }
  set v(x: int) {
    this.log.append('set ' + str(x));
    this._v = x;
  }`,
  },
  loops: {
    run: `
const seen: int[] = []; let x: int | null; let i: int = 0;
while ((x = this.next()) !== null) seen.append(x);
for (let a: int = 0, b: int = 5; a < b; a++, b--) { if (a === 1) continue; seen.append(b); }
while (i++ < 3) { if (i === 2) continue; seen.append(i); }
return seen;`,
    members: `
  left: int = 3;
  next(): int | null {
    return this.left-- > 0 ? this.left : null;
  }`,
  },
  indexes: {
    run: `
const list: int[] = [0, 0, 0, 0]; let i: int = 0;
list[i++] = i; list[i++] = i++; list[i] = i = 0;
return [list, i];`,
  },
  value_types_keep_the_owner: {
    js: false,
    expect: [3, 5, 5, 9],
    run: `
this.at.x = this.step(3);
const y = (this.at.y = this.step(5));
const o = { at: Vector2.ZERO };
o.at.x += this.step(9);
return [this.at.x, this.at.y, y, o.at.x];`,
    members: `
  at: Vector2 = Vector2.ZERO;
  n: int = 0;
  step(x: float): float {
    this.n += 1;
    return x;
  }`,
  },
};
