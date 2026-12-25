import type { CaseSource } from '../case.ts';

export const floatSlots: Record<string, CaseSource> = {
  fl_shape: {
    run: `
const o: { speed: float } = { speed: 3 };
return o.speed / 2;`,
    js: false,
    expect: 1.5,
  },
  fl_record: {
    run: `
const o: Record<string, float> = { a: 3 };
return o.a / 2;`,
    js: false,
    expect: 1.5,
  },
  fl_shape_num: {
    run: `
type W = { interval: number; list: number[] };
const w: W = { interval: 1, list: [1, 3] };
return [w.interval / 4, w.list[1]! / 2];`,
    js: false,
    expect: [0.25, 1.5],
  },
  fl_dict_arr: {
    run: `
const o: Dictionary<string, float[]> = { a: [3] };
return o['a']![0]! / 2;`,
    js: false,
    expect: 1.5,
  },
  fl_arr_shape: {
    run: `
const l: { w: float }[] = [{ w: 1 }, { w: 2.5 }];
let s = 0.0;
for (const x of l) s += x.w / 2;
return s;`,
    js: false,
    expect: 1.75,
  },
  fl_signal: {
    run: `
this.s.connect((v) => { this.r = v / 2; });
this.s.emit(3);
return this.r;`,
    members: `
s = gd.signal<[v: float]>();
r: float = 0;`,
    js: false,
    expect: 1.5,
  },
  fl_rest: {
    run: `return this.avg(1, 3);`,
    members: `
avg(...v: float[]): float { let s = 0.0; for (const x of v) s += x / 2; return s; }`,
    js: false,
    expect: 2,
  },
  fl_lambda_param: {
    run: `return this.ap((x) => x / 2);`,
    members: `ap(f: (x: float) => float): float { return f(3); }`,
    js: false,
    expect: 1.5,
  },
  fl_optional: {
    run: `
this.g = 3;
return [this.f(3), this.g / 2];`,
    members: `
f(x?: float): float { return x != null ? x / 2 : 0; } g?: float;`,
    js: false,
    expect: [1.5, 1.5],
  },
  fl_local_destr: {
    run: `
const a: [string, float] = ['x', 3];
return a[1] / 2;`,
    js: false,
    expect: 1.5,
  },
  fl_field_inferred: {
    run: `
this.speed = 5;
return this.speed / 2;`,
    members: `
speed = 200.0;
max = 3;`,
    js: false,
    expect: 2.5,
  },
  fl_static_inferred: {
    run: `
$C.speed = 5;
return $C.speed / 2;`,
    members: `
static speed = 200.0;
readonly r = 0.5;`,
    js: false,
    expect: 2.5,
  },
  fl_param_inferred: {
    run: `return this.f(5, 3);`,
    members: `f(speed = 1.5, n = -1.0) { return [speed / 2, n / 2]; }`,
    js: false,
    expect: [2.5, 1.5],
  },
  fl_lambda_default: {
    run: `
const f = (speed = 1.5) => speed / 2;
return f(5);`,
    js: false,
    expect: 2.5,
  },
  fl_module: {
    file: `
import { zoom, set_zoom } from './fl_mod'; export class $C extends RefCounted { run(): unknown { set_zoom(3); return zoom / 2; } }`,
    files: {
      fl_mod: `
export let zoom = 1.0; export function set_zoom(z: int): void { zoom = z; } export const half = (x = 2.0) => x / 2;`,
    },
    js: false,
    expect: 1.5,
  },
  // The `3` is in another file: read there, not at its offset in this one.
  fl_module_int: {
    file: `
import { count } from './fl_mod_int';
export class $C extends RefCounted { run(): unknown { const o: { v: float } = { v: count }; return o.v / 2; } }`,
    files: { fl_mod_int: 'export let count = 3;' },
    js: false,
    expect: 1.5,
  },
  // What this file has at the offsets of `1.5` and `0.5` there looks like ints.
  fl_other_file_offsets: {
    file: `/* ${'1'.repeat(120)} */
import { zoom } from './fl_mod_zoom';
import { FlBase } from './fl_base';
export class $C extends FlBase { run(): unknown {
  let a = this.speed + zoom; a = 5;
  let b = zoom; b = 3;
  return [a / 2, b / 2];
} }`,
    files: {
      fl_mod_zoom: 'export let zoom = 1.5;',
      fl_base: 'export class FlBase extends RefCounted { speed = 0.5; }',
    },
    js: false,
    expect: [2.5, 1.5],
  },
  fl_getset_exponent: {
    run: `return [this.eps * 1000, this.far / 3];`,
    members: `
eps = gd.getset({ value: 1e-3, get: (): float => { return this.eps; }, set: null });
far = gd.getset({ value: 0x10, get: (): int => { return this.far; }, set: null });`,
    js: false,
    expect: [1, 5],
  },
  fl_let_from_float_expr: {
    run: `
let v = this.spd;
v = 3;
let w = this.spd * 2;
w = 3;
let q = float(1);
q = 3;
let u = -this.spd;
u = 3;
let z = sqrt(4);
z = 3;
return [v / 2, w / 2, q / 2, u / 2, z / 2];`,
    members: `spd: float = 2;`,
    js: false,
    expect: [1.5, 1.5, 1.5, 1.5, 1.5],
  },
  fl_float_tern_let: {
    run: `
const c = true;
let t = c ? 0.5 : 1.0;
t = 3;
return t / 2;`,
    js: false,
    expect: 1.5,
  },
  fl_gen: {
    run: `
const b: Box<float> = { v: 1, l: [1] };
const c: FBox = { v: 3, l: [3] };
const d: Der = { a: 5, b: 5 };
const e: Box<int> = { v: 5, l: [5] };
return [b.v / 2, b.l[0] / 2, c.v / 2, c.l[0] / 2, d.a / 2, d.b / 2, e.v / 2];`,
    top: `
type Box<T> = { v: T; l: T[] }; type FBox = Box<float>; interface Base<T> { a: T } interface Der extends Base<float> { b: int }`,
    js: false,
    expect: [0.5, 0.5, 1.5, 1.5, 2.5, 2, 2],
  },
  fl_partial: {
    run: `
const p: Partial<W> = { f: 1 };
const r: Readonly<W> = { f: 3, n: 3 };
const q: Partial<Record<string, float>> = { a: 1 };
return [p.f! / 2, r.f / 2, r.n / 2, q.a! / 2];`,
    top: `type W = { f: float; n: int };`,
    js: false,
    expect: [0.5, 1.5, 1, 0.5],
  },
  fl_index_sig: {
    run: `
const a: { [k: string]: float } = { x: 1 };
a.y = 3;
a['z'] = 5;
const b: { [k: string]: { v: float } } = { x: { v: 1 } };
b.y = { v: 3 };
return [a.x / 2, a.y / 2, a.z / 2, b.x.v / 2, b.y.v / 2];`,
    js: false,
    expect: [0.5, 1.5, 2.5, 0.5, 1.5],
  },
  fl_union_float: {
    run: `
const a: { v: float | null; w: float | string } = { v: 1, w: 1 };
a.v = 3;
return [a.v / 2, a.w];`,
    js: false,
    expect: [1.5, 1],
  },
  fl_union_shape: {
    run: `
const l: Sh[] = [{ kind: 'c', r: 1 }, { kind: 's', w: 3 }];
let s = 0.0;
for (const x of l) { if (x.kind === 'c') s += x.r / 2; else s += x.w / 2; } return s;`,
    top: `type Sh = { kind: 'c'; r: float } | { kind: 's'; w: float };`,
    js: false,
    expect: 2,
  },
  fl_indexed: {
    run: `
const a: { x: W['f'] } = { x: 1 };
return a.x / 2;`,
    top: `type W = { f: float; n: int };`,
    js: false,
    expect: 0.5,
  },
  fl_neg_and_hex: {
    run: `
const a: float[][] = [[-1, 0x10], [+3]];
const o: { v: float } = { v: -(1) };
return [a[0][0] / 2, a[0][1] / 32, a[1][0] / 2, o.v / 2];`,
    js: false,
    expect: [-0.5, 0.5, 1.5, -0.5],
  },
  fl_enum_float: {
    run: `
const o: { v: float; e: $C.E } = { v: $C.E.B, e: $C.E.B };
return [o.v, o.e, o.v / 4];`,
    namespace: `export enum E { A = 1, B }`,
    js: false,
    expect: [2, 2, 0.5],
  },
  fl_lambda_ret: {
    run: `
return [this.ap((x) => x), this.ap((x) => 3), this.ap((x) => { return 5; })];`,
    members: `ap(f: (x: int) => float): float { return f(3) / 2; }`,
    js: false,
    expect: [1.5, 1.5, 2.5],
  },
  fl_nested: {
    run: `
const o: { a: { b: { c: float }[] } } = { a: { b: [{ c: 1 }] } };
o.a.b.append({ c: 3 });
o.a.b[0].c = 5;
return [o.a.b[0].c / 2, o.a.b[1].c / 2];`,
    js: false,
    expect: [2.5, 1.5],
  },
  fl_compound_inc: {
    run: `
const o: { v: float } = { v: 1 };
o.v++;
o.v += 1;
o.v -= 2;
return o.v / 2;`,
    js: false,
    expect: 0.5,
  },
  fl_default: {
    run: `return [this.f(), this.f({ v: 3 }, [3, 3])];`,
    members: `
f(o: { v: float } = { v: 1 }, t: [float, int] = [1, 1]): unknown { return [o.v / 2, t[0] / 2, t[1] / 2]; }`,
    js: false,
    expect: [
      [0.5, 0.5, 0],
      [1.5, 1.5, 1],
    ],
  },
  fl_field_shape: {
    run: `
this.cfg.speed = 5;
this.cfg.n = 5;
return [this.cfg.speed / 2, this.cfg.n / 2];`,
    members: `cfg = { speed: 200.0, n: 3 };`,
    js: false,
    expect: [2.5, 2],
  },
  fl_let_chain: {
    run: `
let a = this.sp;
let b = a;
b = 3;
let c = a * 2 + 1;
c = 5;
let d = maxf(1, 2);
d = 3;
let e = Vector2(1, 2).x;
e = 3;
let f = [1.5][0];
return [b / 2, c / 2, d / 2, e / 2, f];`,
    members: `sp: float = 2;`,
    js: false,
    expect: [1.5, 2.5, 1.5, 1.5, 1.5],
  },
  fl_max_int: {
    run: `
let i = max(0, 5);
i = 3;
const a = [1, 2, 3, 4];
return [a[i], i % 2];`,
    js: false,
    expect: [4, 1],
  },
  fl_set_get_default: {
    run: `
const d: Dictionary<string, float> = {};
const r: Record<string, float> = {};
d.set('a', 1);
r.set('a', 1);
return [d.a! / 2, r.a / 2, d.get('zz', 3) / 2, d.get_or_add('q', 5) / 2];`,
    js: false,
    expect: [0.5, 0.5, 1.5, 2.5],
  },
  fl_engine: {
    run: `
this.rotation = 3;
this.position.x = 3;
let r = this.rotation;
r = 5;
const t = new Timer();
t.wait_time = 3;
const w = t.wait_time / 2;
t.free();
return [this.rotation / 2, this.position.x / 2, r / 2, w];`,
    base: 'Node2D',
    js: false,
    expect: [1.5, 1.5, 2.5, 1.5],
  },
  fl_this_arr: {
    run: `
this.l.append(3);
this.o.l.append(3);
this.l.insert(0, 5);
this.l[1] = 7;
return [this.l[0] / 2, this.l[1] / 2, this.o.l[0] / 2];`,
    members: `
l: float[] = [];
o: { l: float[] } = { l: [] };`,
    js: false,
    expect: [2.5, 3.5, 1.5],
  },
  fl_plus_hex: {
    run: `return [+0x1f, 1 + +0b11, -0x1f];`,
    js: false,
    expect: [31, 4, -31],
  },
  // The first one is never assigned again, so it is as good as its value.
  fl_let_from_let: {
    run: `
let half = this.list[0]! / 2;
let next = half;
next = 5;
return next / 2;`,
    members: 'list: float[] = [3];',
    js: false,
    expect: 2.5,
  },
  // A cast is erased, for a literal in a declared place as well.
  fl_cast_is_erased: {
    run: `
const n: int = 7;
return [(n as float) / 2, (n as float) | 8];`,
    js: false,
    expect: [3, 15],
  },
  fl_reduce_counts_with_ints: {
    run: `
const ids: int[] = [1, 2, 4];
const all: float = ids.reduce((a, b) => a | b, 0);
return [all / 2, ids.reduce((a, b) => a / 2 + b, 1)];`,
    js: false,
    expect: [3.5, 5],
  },
};
