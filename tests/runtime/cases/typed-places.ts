import type { CaseSource } from '../case.ts';

export const typedPlaces: Record<string, CaseSource> = {
  tp_quoted_key: {
    run: `
const h: Dictionary<string, int> = { 'a': 5, 'b-c': 6 };
const r: Record<string, int> = { 'x': 1 };
return [h, r];`,
    js: false,
    expect: [{ a: 5, 'b-c': 6 }, { x: 1 }],
  },
  tp_quoted_key_float: {
    run: `
const h: Dictionary<string, float> = { 'fire': 1.5 };
return h['fire'];`,
    js: false,
    expect: 1.5,
  },
  tp_computed_str_key_int: {
    run: `
const k = 'zz';
const h: Dictionary<string, int> = { [k]: 5, ['q']: 6 };
return h;`,
    js: false,
    expect: { zz: 5, q: 6 },
  },
  tp_typed_ret_literal: {
    run: `
const d: Dictionary<string, float> = this.f();
return [d.a! / 2, this.g(true)];`,
    members: `
f(): Dictionary<string, float> { return { a: 1 }; } g(c: boolean): Dictionary<string, int> { return c ? { a: 1 } : {}; }`,
    js: false,
    expect: [0.5, { a: 1 }],
  },
  tp_typed_cond_assign: {
    run: `
const c = this.d.is_empty();
this.d = c ? { a: 1 } : { b: 2 };
return this.d;`,
    members: `d: Dictionary<string, int> = {};`,
    js: false,
    expect: { a: 1 },
  },
  tp_gd_dict_any: {
    run: `
const x: any = 1;
const d: Dictionary<$C.E, int> = gd.dict([[$C.E.A, x], [$C.E.B, 2]]);
return d;`,
    namespace: `export enum E { A, B }`,
    js: false,
    expect: { '0': 1, '1': 2 },
  },
  tp_alias: {
    run: `
this.t = this.st;
const s: Stats = { b: 1, c: 2 };
const r: Row = [1];
this.g.append(r);
return [this.t, this.td(s), this.td(this.st), this.take(this.g[0]), this.take(this.g[1]), this.take(r)];`,
    members: `
st: Stats = { a: 1 };
t: Dictionary<string, int> = {};
g: G = [[1, 2]];
take(r: int[]): int { return r.size(); } td(d: Dictionary<string, int>): int { return d.size(); }`,
    top: `
type Stats = Dictionary<string, int>; type Row = int[]; type G = Row[];`,
    js: false,
    expect: [{ a: 1 }, 2, 1, 2, 1, 1],
  },
  tp_class_el: {
    run: `
this.hs['a'] = [new XHero()];
const t: Dictionary<string, XHero> = this.o.m;
return [this.take(this.hs['a']!), this.take(this.o.l), t.size(), this.an(this.o.a)];`,
    members: `
hs: Dictionary<string, XHero[]> = {};
take(h: XHero[]): int { return h.size(); } an(h: _XAnon[]): int { return h.size(); } o: { l: XHero[]; m: Dictionary<string, XHero>; a: _XAnon[] } = { l: [new XHero()], m: { a: new XHero() }, a: [new _XAnon()] };`,
    top: `
import { XHero } from './XHero'; import { _XAnon } from './x_anon';`,
    files: {
      XHero: `export class XHero extends RefCounted { n: int = 1; }`,
      x_anon: `export class _XAnon extends RefCounted { n: int = 2; }`,
    },
    js: false,
    expect: [1, 1, 1, 1],
  },
  tp_inner: {
    run: `
this.ks = this.o.ks;
this.its = this.o.its;
this.d = this.o.d;
this.d[$C.K.B] = new $C.It();
return [this.ks, this.its.size(), this.o.d.size()];`,
    members: `
o: { ks: $C.K[]; its: $C.It[]; d: Dictionary<$C.K, $C.It> } = { ks: [$C.K.A], its: [new $C.It()], d: {} };
ks: $C.K[] = [];
its: $C.It[] = [];
d: Dictionary<$C.K, $C.It> = {};`,
    namespace: `
export enum K { A, B } export class It extends RefCounted { q: int = 1; }`,
    js: false,
    expect: [[0], 1, 1],
  },
  tp_ns_const: {
    run: `
const l: float[] = $C.W[0].l;
return [this.take($C.L['a']!), $C.W[0].f / 2, l[0] / 2, this.take($C.T[1])];`,
    members: `take(x: int[]): int { return x.size(); }`,
    namespace: `
export const L: Dictionary<string, int[]> = { a: [1, 2] }; export const W: { f: float; l: float[] }[] = [{ f: 1, l: [3] }]; export const T: int[][] = [[1], [2]];`,
    js: false,
    expect: [2, 0.5, 1.5, 1],
  },
  tp_optional: {
    run: `
this.a = [1];
this.b = [1, 2];
const n = this.take(this.a) + this.take(this.b);
this.a = this.b;
return [n, this.take(this.a)];`,
    members: `
a?: int[];
b: int[] | null = null;
take(x: int[]): int { return x.size(); }`,
    js: false,
    expect: [3, 2],
  },
  tp_cb_arr: {
    run: `
this.run_it((l) => { this.got.append(l); });
const a: int[] = this.got[1];
const g = (l: int[]): int[] => l;
const b: int[] = g([5]);
return [a, b];`,
    members: `
got: int[][] = [];
run_it(f: (l: int[]) => void): void { f([1]); f(range(2)); }`,
    js: false,
    expect: [[0, 1], [5]],
  },
  tp_ret_shape: {
    run: `
const m = this.mk();
this.l = m.l;
this.d = m.d;
this.l.append(2);
return [m, this.l];`,
    members: `
mk(): { l: int[]; d: Dictionary<string, int> } { return { l: [1], d: { a: 1 } }; } l: int[] = [];
d: Dictionary<string, int> = {};`,
    js: false,
    expect: [{ l: [1, 2], d: { a: 1 } }, [1, 2]],
  },
  tp_map_shape: {
    run: `
const xs: int[] = [1, 2];
const o = xs.map((x): { l: int[] } => ({ l: [x] }));
this.l = o[1].l;
const p: { l: int[] }[] = xs.map((x) => ({ l: [x] }));
this.l = p[0].l;
return this.l;`,
    members: `l: int[] = [];`,
    js: false,
    expect: [1],
  },
  tp_json_load: {
    run: `
const d = this.load();
this.s = d.s;
return this.s;`,
    members: `
s: Dictionary<string, int> = {};
load(): { s: Dictionary<string, int> } { return JSON.parse_string('{"s":{"a":1}}') as { s: Dictionary<string, int> }; }`,
    js: false,
    expect: { a: 1 },
  },
  tp_json_ok: {
    run: `
const d = JSON.parse_string('{"s":{"a":1},"n":4}') as { s: Dictionary<string, int>; n: int };
this.s.assign(d.s);
this.n = d.n;
for (const k of d.s.keys()) this.n += d.s[k]!;
return [this.s, this.n];`,
    members: `
s: Dictionary<string, int> = {};
n: int = 0;`,
    js: false,
    expect: [{ a: 1 }, 5],
  },
  tp_var_file: {
    run: `
const b = var_to_bytes({ s: this.s });
const d = bytes_to_var(b) as { s: Dictionary<string, int> };
this.s = d.s;
return this.s;`,
    members: `s: Dictionary<string, int> = { a: 1 };`,
    js: false,
    expect: { a: 1 },
  },
  tp_for_type: {
    run: `
const out: string[] = [];
const c = new Node();
c.name = 'Q';
this.es.append(c);
for (const e of this.es.filter((x) => x !== null)) out.append(e.name);
const d: Dictionary<string, int> = { a: 1 };
for (const k of d.keys()) out.append(k);
for (const v of d.values()) out.append(str(v));
for (const e of this.es.duplicate()) e.free();
return out;`,
    members: `es: Node[] = [];`,
    base: 'Node',
    js: false,
    expect: ['Q', 'a', '1'],
  },
  tp_join: {
    run: `
const p = PackedStringArray(['x']);
return [', '.join(this.names), ', '.join(p), ', '.join(this.names.map((n) => n + '!'))];`,
    members: `names: string[] = ['a', 'b'];`,
    js: false,
    expect: ['a, b', 'x', 'a!, b!'],
  },
  tp_size_shapes: {
    run: `
type It = { id: string; size?: int; keys?: string[]; has?: boolean };
const mk = (i: It): It => i;
const a: It[] = [{ id: 'a' }, { id: 'b', size: 2 }];
const b = mk({ id: 'c' });
a.append({ id: 'd' });
return [a.size(), b.size == null, a[1].size];`,
    js: false,
    expect: [3, true, 2],
  },
  tp_bind_opt: {
    run: `
const b = new Button();
b.pressed.connect(this.two.bind(4));
b.pressed.connect(this.three.bind(1));
b.pressed.emit();
b.free();
return this.n;`,
    members: `
n: int[] = [];
two(x: int, y?: int): void { this.n.append(y != null ? y : -x); } three(x: int, y: int = 7): void { this.n.append(x + y); }`,
    base: 'Node',
    js: false,
    expect: [-4, 8],
  },
  tp_keys_rec: {
    run: `
const c: Dictionary = { keys: { a: 1 }, size: 5 };
return c['size'];`,
    js: false,
    expect: 5,
  },
  tp_size_opt: {
    run: `
const mk = (o: { size?: int }): int => (o.size != null ? o.size : 3);
return [mk({}), mk({ size: 5 })];`,
    js: false,
    expect: [3, 5],
  },
};
