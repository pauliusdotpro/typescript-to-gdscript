import type { CaseSource } from '../case.ts';

export const classes: Record<string, CaseSource> = {
  ca_ctor: {
    run: `
let p = new $C.P(3);
return [p.hp, p.name];`,
    namespace: `
  export class P extends RefCounted {
    hp: int;
    name: string = 'n';
    constructor(h: int) {
      super();
      this.hp = h;
    }
  }`,
    reported: 'godot',
  },
  ca_ctor_nosuper: {
    run: `
let p = new $C.P(3);
return [p.hp, p.name];`,
    namespace: `
  export class P extends RefCounted {
    hp: int = 0;
    name: string = 'n';
    constructor(h: int) {
      this.hp = h;
    }
  }`,
    js: false,
    expect: [3, 'n'],
  },
  ca_super: {
    run: `
let b = new $C.B(1);
return [b.log, b.hi(), b.other()];`,
    namespace: `
  export class A extends RefCounted {
    log: string[] = [];
    constructor(x: int) {
      this.log.append('A' + str(x));
    }
    who(): string {
      return 'A';
    }
    hi(): string {
      return 'hi ' + this.who();
    }
  }
  export class B extends A {
    constructor(x: int) {
      super(x + 1);
      this.log.append('B');
    }
    who(): string {
      return 'B' + super.who();
    }
    other(): string {
      return super.hi() + '!';
    }
  }`,
    js: false,
    expect: [['A2', 'B'], 'hi BA', 'hi BA!'],
  },
  ca_super_in_lambda: {
    run: `
let b = new $C.B();
return b.f();`,
    namespace: `
  export class A extends RefCounted {
    w(): string {
      return 'A';
    }
  }
  export class B extends A {
    w(): string {
      return 'B';
    }
    f(): string {
      let g = () => super.w();
      return g();
    }
  }`,
    js: false,
    expect: 'A',
  },
  ca_inherit_ctor: {
    run: 'return new $C.B(4).x;',
    namespace: `
  export class A extends RefCounted {
    x: int = 0;
    constructor(x: int) {
      this.x = x;
    }
  }
  export class B extends A {}`,
    js: false,
    expect: 4,
  },
  ca_missing_super: {
    run: 'return new $C.B().x;',
    namespace: `
  export class A extends RefCounted {
    x: int = 0;
    constructor() {
      this.x = 5;
    }
  }
  export class B extends A {
    constructor() {
      this.x += 0;
    }
  }`,
    js: false,
    expect: 0,
    doc: 'caveats: a constructor runs the parent only through super()',
  },
  ca_base_ctor_calls_virtual: {
    run: 'return new $C_B().n;',
    top: "import { $C_B } from './ca_bv_b';",
    files: {
      ca_bv_b: `
import { $C_A } from './ca_bv_a';
export class $C_B extends $C_A {
  n: int = 0;
  constructor() {
    super();
  }
  setup(): void {
    this.n = 5;
  }
}
`,
      ca_bv_a: `
export class $C_A extends RefCounted {
  constructor() {
    this.setup();
  }
  setup(): void {}
}
`,
    },
    js: false,
    expect: 5,
  },
  ca_field_init_order: {
    run: 'return [this.a, this.b, this.d];',
    members: `
  a: int = 1;
  b: int = this.a + 1;
  d: int[] = [this.b];`,
  },
  ca_field_fresh: {
    run: `
let x = new $C(); let y = new $C();
x.l.append(1); x.o.k = 2;
return [y.l.size(), y.o.k];`,
    members: `
  l: int[] = [];
  o = { k: 1 };`,
  },
  ca_uninit_field: {
    run: 'return [this.n, this.s, this.o];',
    members: `
  n!: int;
  s!: string;
  o!: RefCounted;`,
    js: false,
    expect: [0, '', null],
  },
  ca_optional_field: {
    run: 'return [this.n == null, this.n === null];',
    members: '  n?: int;',
    js: false,
    expect: [true, true],
  },
  ca_implements: {
    run: 'return new $C.P().go();',
    namespace: `
  export interface I { go(): int }
  export class P extends RefCounted implements I {
    go(): int {
      return 1;
    }
  }`,
    js: false,
    expect: 1,
  },
  ca_abstract: {
    run: 'return new $C.B().area() + 1;',
    namespace: `
  export abstract class S extends RefCounted {
    abstract side(): int;
    area(): int {
      return this.side() ** 2;
    }
  }
  export class B extends S {
    side(): int {
      return 2;
    }
  }`,
    js: false,
    expect: 5,
  },
  ca_private_kw: {
    run: 'return this.p + this.q;',
    members: `
  private p: int = 1;
  protected readonly q: int = 2;`,
  },
  ca_hash_private: {
    run: 'return this.#p + 1;',
    members: '  #p: int = 1;',
    reported: 'godot',
  },
  ca_this_chain: {
    run: 'return this.a().b().n;',
    members: `
  n: int = 0;
  a(): $C {
    this.n += 1;
    return this;
  }
  b(): $C {
    this.n *= 5;
    return this;
  }`,
  },
  ca_ns_const: {
    run: 'return [$C.MAX, $C.LIST[1], $C.SUM];',
    namespace: `
  export const MAX = 10;
  export const LIST = [1, 2];
  export const SUM = MAX + 2;`,
    js: false,
    expect: [10, 2, 12],
  },
  ca_ns_const_div: {
    run: 'return $C.HALF;',
    namespace: '  export const HALF = 1 / 2;',
    js: false,
    expect: 0,
    doc: 'caveats: integer division',
  },
  ca_method_vs_callable_field: {
    run: `
this.cb = this.m;
return [this.cb(1), this.m(2)];`,
    members: `
  cb: (x: int) => int = (x) => x;
  m(x: int): int {
    return x * 10;
  }`,
  },
};

export const statics: Record<string, CaseSource> = {
  sm_basic: {
    run: `
$C.n += 2; $C.inc(); $C.inc();
return [$C.n, $C.get_n()];`,
    members: `
  static n: int = 1;
  static inc(): void {
    this.n += 1;
  }
  static get_n(): int {
    return $C.n;
  }`,
  },
  sm_new_this_sub: {
    run: 'return $C.B.make().who();',
    namespace: `
  export class A extends RefCounted {
    static make(): A {
      return new this();
    }
    who(): string {
      return 'A';
    }
  }
  export class B extends A {
    who(): string {
      return 'B';
    }
  }`,
    reported: 'converter',
  },
  sm_this_virtual: {
    run: 'return $C.B.label();',
    namespace: `
  export class A extends RefCounted {
    static tag(): string {
      return 'A';
    }
    static label(): string {
      return this.tag();
    }
  }
  export class B extends A {
    static tag(): string {
      return 'B';
    }
  }`,
    reported: 'converter',
  },
  sm_lambda: {
    run: 'return $C.f();',
    members: `
  static n: int = 4;
  static f(): int {
    let g = () => this.n + 1;
    return g();
  }`,
  },
  sm_static_accessor: {
    run: 'return $C.dbl;',
    members: `
  static n: int = 4;
  static get dbl(): int {
    return this.n * 2;
  }`,
  },
  sm_static_init_order: {
    run: 'return [$C.a, $C.b];',
    members: `
  static a: int = 2;
  static b: int = $C.a * 3;`,
  },
  sm_shadowed: {
    run: 'return $C.f(9);',
    members: `
  static n: int = 4;
  static f(n: int): int {
    return this.n + n;
  }`,
  },
  sm_field_static_this: {
    run: 'return $C.B.make_n();',
    namespace: `
  export class A extends RefCounted {
    static n: int = 1;
    static make_n(): int {
      this.n += 1;
      return $C.B.n;
    }
  }
  export class B extends A {}`,
    js: false,
    expect: 2,
  },
};

export const enums: Record<string, CaseSource> = {
  en_values: {
    run: 'return [$C.S.IDLE, $C.S.RUN, $C.S.JUMP, $C.S.FALL, $C.S.BIT, $C.S.MIX];',
    namespace:
      '  export enum S { IDLE, RUN = 5, JUMP, FALL = -2, BIT = 1 << 3, MIX = RUN | BIT }',
    js: false,
    expect: [0, 5, 6, -2, 8, 13],
  },
  en_string: {
    run: 'return $C.S.A;',
    namespace: "  export enum S { A = 'a' }",
    reported: 'converter',
  },
  en_reverse: {
    run: 'return $C.S[5];',
    namespace:
      '  export enum S { IDLE, RUN = 5, JUMP, FALL = -2, BIT = 1 << 3, MIX = RUN | BIT }',
    reported: 'godot',
  },
  en_const: {
    run: 'return $C.K.B;',
    namespace: '  export const enum K { A, B }',
    js: false,
    expect: 1,
  },
  en_qualified_ref: {
    run: 'return $C.T.B;',
    namespace: `
  export enum S { IDLE, RUN = 5, JUMP, FALL = -2, BIT = 1 << 3, MIX = RUN | BIT }
  export enum T { A, B = S.JUMP }`,
    js: false,
    expect: 6,
  },
  en_compare: {
    run: `
let s: $C.S = $C.S.RUN;
return [s === $C.S.RUN, s === $C.S.IDLE, s + 1];`,
    namespace:
      '  export enum S { IDLE, RUN = 5, JUMP, FALL = -2, BIT = 1 << 3, MIX = RUN | BIT }',
    reported: 'typescript',
  },
  en_merged: {
    run: 'return [$C.M.A, $C.M.B];',
    namespace: `
  export enum M { A }
  export enum M { B = 1 }`,
    reported: 'godot',
  },
  en_div: {
    run: 'return $C.M.A;',
    namespace: '  export enum M { A = 7 / 2 }',
    js: false,
    expect: 3,
    doc: 'caveats: integer division',
  },
};
