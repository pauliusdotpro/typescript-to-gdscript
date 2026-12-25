import type { CaseSource } from '../case.ts';

export const accessors: Record<string, CaseSource> = {
  ac_basic: {
    run: `
this.hp = 500; let a = this.hp; this.hp = -4;
return [a, this.hp];`,
    members: `
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    this.hp = clampi(v, 0, 100);
  }`,
    js: false,
    expect: [100, 0],
  },
  ac_setter_param_same_name: {
    run: `
this.hp = 7;
return this.hp;`,
    members: `
  get hp(): int {
    return this.hp;
  }
  set hp(hp: int) {
    this.hp = hp;
  }`,
    js: false,
    expect: 7,
  },
  ac_setter_param_same_name_clamp: {
    run: `
this.hp = 500; let o = this.hp;
this.hp = 3;
return [o, this.hp];`,
    members: `
  get hp(): int {
    return this.hp;
  }
  set hp(hp: int) {
    this.hp = mini(hp, 100);
  }`,
    js: false,
    expect: [100, 3],
  },
  ac_getter_local_same_name: {
    run: 'return this.hp;',
    members: `
  get hp(): int {
    let hp: int = 5;
    return this.hp + hp + 6;
  }
  set hp(v: int) {
    this.hp = v;
  }`,
    js: false,
    expect: 11,
  },
  ac_getset_param_same_name: {
    run: `
this.mana = 7;
return this.mana;`,
    members: `
  mana: int = gd.getset({
    value: 1,
    get: null,
    set: (mana) => {
      this.mana = mana;
    },
  });`,
    js: false,
    expect: 7,
  },
  ac_getset: {
    run: `
let a = this.mana; this.mana = 700;
return [a, this.mana];`,
    members: `
  mana: int = gd.getset({
    value: 10,
    get: null,
    set: (v) => {
      this.mana = clampi(v, 0, 100);
    },
  });`,
    js: false,
    expect: [10, 100],
  },
  ac_getset_ref: {
    run: `
this.q = 4;
return this.q;`,
    members: `
  _q: int = 0;
  q: int = gd.getset({ get: this.g, set: this.s });
  g(): int {
    return this._q + 1;
  }
  s(v: int): void {
    this._q = v * 10;
  }`,
    js: false,
    expect: 41,
  },
  ac_computed: {
    run: `
this.n = 3; let a = this.dbl; this.dbl = 20;
return [a, this.n];`,
    members: `
  n: int = 0;
  get dbl(): int {
    return this.n * 2;
  }
  set dbl(v: int) {
    this.n = v / 2;
  }`,
    js: false,
    expect: [6, 10],
  },
  ac_getter_only: {
    run: `
this.n = 3;
return this.dbl + 1;`,
    members: `
  n: int = 0;
  get dbl(): int {
    return this.n * 2;
  }`,
  },
  ac_other_instance: {
    run: `
let o = new $C(); o.hp = 3; this.copy(o);
return [this.hp, o.hp];`,
    members: `
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    this.hp = v * 10 + 1;
  }
  copy(o: $C): void {
    this.hp = 0;
    this.set_raw(o);
  }
  set_raw(o: $C): void {
    this.hp = 3;
    this.hp = this.hp - 31 + 3;
  }`,
    js: false,
    expect: [31, 31],
  },
  ac_lambda_in_setter: {
    run: `
this.hp = 2;
return this.hp;`,
    members: `
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    let f = () => { this.hp = v + 3; };
    f();
  }`,
    reported: 'converter',
  },
  ac_lambda_in_getter: {
    run: `
this.hp = 2;
return this.hp;`,
    members: `
  get hp(): int {
    let f = () => this.hp + 1;
    return f();
  }
  set hp(v: int) {
    this.hp = v;
  }`,
    reported: 'converter',
  },
  ac_compound: {
    run: `
this.hp = 5; this.hp += 3; this.hp++;
return [this.hp, this.calls];`,
    members: `
  calls: int = 0;
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    this.calls += 1;
    this.hp = v;
  }`,
    js: false,
    expect: [9, 3],
  },
  ac_export_decorator: {
    run: `
for (let p of this.get_property_list()) { if ((p as any).name === 'hp') return ((p as any).usage & 4) !== 0; }
return 'none';`,
    base: 'Resource',
    members: `
  @exports
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    this.hp = v;
  }`,
    js: false,
    expect: true,
  },
  ac_export_range_decorator: {
    run: `
for (let p of this.get_property_list()) { if ((p as any).name === 'hp') return (p as any).hint_string; }
return 'none';`,
    base: 'Resource',
    members: `
  @export_range(0, 10)
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    this.hp = v;
  }`,
    js: false,
    expect: '0.0,10.0',
  },
  ac_export_getset: {
    run: `
for (let p of this.get_property_list()) { if ((p as any).name === 'hp') return ((p as any).usage & 4) !== 0; }
return 'none';`,
    base: 'Resource',
    members: `
  @exports
  hp: int = gd.getset({
    value: 1,
    get: null,
    set: (v) => {
      this.hp = v;
    },
  });`,
    js: false,
    expect: true,
  },
  ac_magic_comment: {
    run: `
for (let p of this.get_property_list()) { if ((p as any).name === 'hp') return ((p as any).usage & 4) !== 0; }
return 'none';`,
    base: 'Resource',
    members: `
  // @gd.eval: @export
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    this.hp = v;
  }`,
    js: false,
    expect: true,
  },
  ac_static_getset: {
    run: `
$C.n = 4;
return $C.n;`,
    members: `
  static n: int = gd.getset({
    value: 1,
    get: null,
    set: (v) => {
      $C.n = v * 2;
    },
  });`,
    js: false,
    expect: 8,
  },
  ac_override: {
    run: 'return new $C.B().v;',
    namespace: `
  export class A extends RefCounted {
    get v(): int {
      return 1;
    }
  }
  export class B extends A {
    get v(): int {
      return 2;
    }
  }`,
    reported: 'converter',
  },
  ac_export_range_getset: {
    run: `
for (let p of this.get_property_list()) { if ((p as any).name === 'hp') return ((p as any).usage & 4) !== 0; }
return 'none';`,
    base: 'Resource',
    members: `
  @export_range(0, 10) hp: int = gd.getset({
    value: 1,
    get: () => this.hp,
    set: (v) => {
      this.hp = v;
    },
  });`,
    js: false,
    expect: true,
  },
  ac_onready_getset: {
    run: `
let root = (Engine.get_main_loop() as SceneTree).root!;
let n = new $C(); n.tag = 5; root.add_child(n);
let r = n.kids; n.queue_free();
return r;`,
    base: 'Node',
    members: `
  tag: int = 0;
  @onready kids: int = gd.getset({
    value: this.tag,
    get: () => this.kids,
    set: null,
  });`,
    js: false,
    expect: 5,
  },
  ac_inner_param_same_name: {
    run: `
let p = new $C.P(); p.hp = 9;
return p.hp;`,
    namespace: `
  export class P extends RefCounted {
    get hp(): int {
      return this.hp;
    }
    set hp(hp: int) {
      this.hp = hp;
    }
  }`,
    js: false,
    expect: 9,
  },
  ac_setter_emit_old: {
    run: `
let log: int[] = []; this.changed.connect((a, b) => { log.append(a); log.append(b); });
this.hp = 4; this.hp = 6;
return log;`,
    members: `
  changed = gd.signal<[int, int]>();
  get hp(): int {
    return this.hp;
  }
  set hp(v: int) {
    let old = this.hp;
    this.hp = v;
    this.changed.emit(old, v);
  }`,
    js: false,
    expect: [0, 4, 4, 6],
  },
  ac_forof_var_same_name: {
    run: 'return this.total;',
    members: `
  get total(): int {
    let s: int = 0;
    for (let total of [1, 2, 3]) s += total;
    return s + this.total;
  }
  set total(v: int) {
    this.total = v;
  }`,
    js: false,
    expect: 6,
  },
  ac_abstract: {
    run: 'return new $C.B().v;',
    namespace: `
  export abstract class A extends RefCounted {
    abstract get v(): int;
  }
  export class B extends A {
    get v(): int {
      return 2;
    }
  }`,
    reported: 'converter',
  },
  rt_export_setter: {
    run: `
let on: int = 0;
for (let p of this.get_property_list()) { let q = p as any; if (q.name === 'speed' || q.name === 'armor') { if (q.usage & 4) on += 1; } }
return on;`,
    base: 'Node',
    members: `
  @exports speed: float = 1.0;
  @exports armor: int = gd.getset({
    value: 3,
    get: null,
    set: (value) => {
      this.armor = maxi(value, 0);
    },
  });`,
    js: false,
    expect: 2,
  },
};
