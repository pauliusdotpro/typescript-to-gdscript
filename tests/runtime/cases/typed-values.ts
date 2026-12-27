import type { CaseSource } from '../case.ts';

export const typedValues: Record<string, CaseSource> = {
  tv_json_member: {
    run: `
const data = JSON.parse_string('{"s": {"x": 1}}') as { s: Dictionary<string, int> };
this.scores = data.s;
return this.scores.size();`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: 1,
  },
  tv_shape_member: {
    run: `
const o: { s: Dictionary<string, int> } = { s: { a: 1 } };
this.scores = o.s;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: { a: 1 },
  },
  tv_shape_member_argument: {
    run: `
const o: { s: Dictionary<string, int> } = { s: { a: 1 } };
return this.take(o.s);`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: 1,
  },
  tv_nested_dictionary: {
    run: `
const all: Dictionary<string, Dictionary<string, int>> = { x: { a: 1 } };
this.scores = all['x']!;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: { a: 1 },
  },
  tv_signal_method: {
    run: `
const t: Dictionary<string, int> = { a: 1 };
this.sig.connect(this.h);
this.sig.emit(t);
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }  sig = gd.signal<[d: Dictionary<string, int>]>();
h(d: Dictionary<string, int>): void { this.scores = d; }`,
    js: false,
    expect: { a: 1 },
  },
  tv_signal_lambda: {
    run: `
const t: Dictionary<string, int> = { a: 1 };
this.sig.connect((d) => { this.scores = d; });
this.sig.emit(t);
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }  sig = gd.signal<[d: Dictionary<string, int>]>();`,
    js: false,
    expect: { a: 1 },
  },
  tv_callable_field_dictionary: {
    run: `return [this.cb({ a: 1 }), [{ a: 1 }].map(this.take)];`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }  cb: (d: Dictionary<string, int>) => int = this.take;`,
    js: false,
    expect: [1, [1]],
  },
  tv_loop_and_pop: {
    run: `
const l: Dictionary<string, int>[] = [{ a: 1 }];
for (const d of l) this.take(d);
this.scores = l.pop_back()!;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: { a: 1 },
  },
  tv_any_literal: {
    run: `
const d: any = { a: 1 };
this.scores = d;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    reported: 'converter',
  },
  tv_interface_param: {
    run: `
this.restore({ scores: { a: 1 }, name: 'x' });
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }  restore(s: Saved): void { this.scores = s.scores; }`,
    top: `import type { Saved } from './DjI';`,
    files: {
      DjI: `
export interface Saved { scores: Dictionary<string, int>; name: string } export type Loader = () => Saved;`,
    },
    js: false,
    expect: { a: 1 },
  },
  tv_optional_and_nullable: {
    run: `
this.fn = { a: 1 };
this.scores = this.fn;
this.nn = this.scores;
this.scores = this.nn;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }  fn?: Dictionary<string, int>;
nn: Dictionary<string, int> | null = null;`,
    js: false,
    expect: { a: 1 },
  },
  tv_lambda_param: {
    run: `
const f = (d: Dictionary<string, int>): Dictionary<string, int> => d;
this.scores = f({ a: 1 });
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: { a: 1 },
  },
  tv_record: {
    run: `
const r: Record<string, int> = { a: 1 };
this.scores = r;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    reported: 'converter',
  },
  tv_late_let: {
    run: `
let d: Dictionary<string, int>;
d = { a: 1 };
this.scores = d;
const e: Dictionary<string, int> = this.scores.duplicate();
e.b = 2;
this.scores = e;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: { a: 1, b: 2 },
  },
  tv_config_file: {
    run: `
const cfg = new ConfigFile();
cfg.set_value('a', 'b', this.scores);
this.scores = cfg.get_value('a', 'b') as Dictionary<string, int>;
return this.scores;`,
    members: `
scores: Dictionary<string, int> = {};
take(d: Dictionary<string, int>): int { return d.size(); }`,
    js: false,
    expect: {},
  },
  tv_hero_infer: {
    run: `
const a = new GHero();
a.stats = { x: 1 };
return [a.stats, a.give({ y: 1 })];`,
    members: `
h = new GHero();
mk(): GHero { return new GHero(); }`,
    top: `import { GHero } from './GHero';`,
    files: {
      GHero: `
export class GHero extends RefCounted { stats: Dictionary<string, int> = {}; tags: string[] = []; pos: Vector2 = Vector2(0, 0); static defaults: Dictionary<string, int> = {}; give(d: Dictionary<string, int>): int { return d.size(); } }`,
    },
    js: false,
    expect: [{ x: 1 }, 1],
  },
  tv_hero_ret: {
    run: `
const a = this.mk();
a.tags = ['x'];
this.mk().tags = ['y'];
const n = this.mk().give({ y: 1 });
return [a.tags, n];`,
    members: `mk(): GHero { return new GHero(); }`,
    top: `import { GHero } from './GHero';`,
    files: {
      GHero: `
export class GHero extends RefCounted { stats: Dictionary<string, int> = {}; tags: string[] = []; pos: Vector2 = Vector2(0, 0); static defaults: Dictionary<string, int> = {}; give(d: Dictionary<string, int>): int { return d.size(); } }`,
    },
    js: false,
    expect: [['x'], 1],
  },
  tv_hero_ret2: {
    run: `
GHero.defaults = { q: 1 };
this.l[0]!.stats = { x: 1 };
for (const h of this.l) { h.stats = { z: 2 }; h.tags = ['k']; h.give({}); } this.d['a']!.stats = { x: 3 };
return [this.l[0]!.stats, this.d['a']!.stats, GHero.defaults];`,
    members: `
mk(): GHero { return new GHero(); } l: GHero[] = [new GHero()];
d: Dictionary<string, GHero> = { a: new GHero() };`,
    top: `import { GHero } from './GHero';`,
    files: {
      GHero: `
export class GHero extends RefCounted { stats: Dictionary<string, int> = {}; tags: string[] = []; pos: Vector2 = Vector2(0, 0); static defaults: Dictionary<string, int> = {}; give(d: Dictionary<string, int>): int { return d.size(); } }`,
    },
    js: false,
    expect: [{ z: 2 }, { x: 3 }, { q: 1 }],
  },
  tv_hero_give: {
    run: `
const h = this.l[0]!;
const n = h.give({ z: 2 });
return n;`,
    members: `l: GHero[] = [new GHero()];`,
    top: `import { GHero } from './GHero';`,
    files: {
      GHero: `
export class GHero extends RefCounted { stats: Dictionary<string, int> = {}; tags: string[] = []; pos: Vector2 = Vector2(0, 0); static defaults: Dictionary<string, int> = {}; give(d: Dictionary<string, int>): int { return d.size(); } }`,
    },
    js: false,
    expect: 1,
  },
  tv_hero_arr_arg: {
    run: `
const h = this.l[0]!;
h.tags = ['a'];
h.tags = [];
const g = this.l.filter((x) => x !== null);
g[0]!.tags = ['c'];
return h.tags;`,
    members: `l: GHero[] = [new GHero()];`,
    top: `import { GHero } from './GHero';`,
    files: {
      GHero: `
export class GHero extends RefCounted { stats: Dictionary<string, int> = {}; tags: string[] = []; pos: Vector2 = Vector2(0, 0); static defaults: Dictionary<string, int> = {}; give(d: Dictionary<string, int>): int { return d.size(); } }`,
    },
    js: false,
    expect: ['c'],
  },
  tv_unannotated2: {
    run: `
const f = [1, 2, 3];
return this.take(f);`,
    members: `
a: int[] = [3, 1];
take(x: int[]): int { return x.size(); }`,
    reported: 'converter',
  },
  tv_field_inferred: {
    run: `return this.take(this.plain_ints);`,
    members: `
plain_ints = [3, 1];
b = ['x'];
take(x: int[]): int { return x.size(); }`,
    reported: 'converter',
  },
  tv_shape_arr: {
    run: `
const o: { l: int[] } = { l: [1, 2] };
return this.take(o.l);`,
    members: `take(x: int[]): int { return x.size(); }`,
    js: false,
    expect: 2,
  },
  tv_shape_arr2: {
    run: `
const o = { l: [1, 2] };
for (const v of o.l) print(v);
const l: int[] = o.l;
return l.size();`,
    members: `take(x: int[]): int { return x.size(); }`,
    reported: 'converter',
  },
  tv_signal: {
    run: `
this.s.connect((l: int[]) => { this.got = l; });
this.s.emit([1, 2]);
return this.got;`,
    members: `
s = gd.signal<[l: int[]]>();
got: int[] = [];`,
    js: false,
    expect: [1, 2],
  },
  tv_callable_field: {
    run: `
return [this.f([1, 2]), this.g([1, 2, 3]), [[1], [2, 3]].map(this.h)];`,
    members: `
f: (l: int[]) => int = (l) => l.size();
g: (l: int[]) => int = this.h;
h(l: int[]): int { return l.size(); }`,
    js: false,
    expect: [2, 3, [1, 2]],
  },
  tv_method_arrow: {
    run: `
const d: Dictionary<string, string[]> = { a: ['x'] };
const o = { l: ['q', 'r'] };
const l: string[] = d['a']!;
return [this.h(['a']), l.size()];`,
    members: `h(l: string[]): int { return l.size(); }`,
    js: false,
    expect: [1, 1],
  },
};
