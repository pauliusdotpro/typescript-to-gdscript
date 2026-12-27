import type { CaseSource } from '../case.ts';

/** Cases with a local variable of each of these names. */
const locals = (names: string[]) =>
  Object.fromEntries(
    names.map((name): [string, CaseSource] => [
      `nm_local_${name}`,
      {
        run: `let ${name}: int = 4;\n${name} = ${name} + 1;\nlet add = (${name}: int) => ${name} + 1;\nreturn [${name}, add(1)];`,
      },
    ]),
  );

export const names: Record<string, CaseSource> = {
  ...locals([
    'match',
    'when',
    'PI',
    'Vector2',
    'str',
    'range',
    'print',
    'len',
    'extends_',
    'node',
    '_',
    'self',
    'func',
    'pass',
    'and',
    'or',
    'not',
    'elif',
    'signal',
    'preload',
    'assert',
    'is',
    'as',
    'namespace',
    'trait',
    'class_name',
    'breakpoint',
  ]),
  nm_local_hides_type: {
    run: `
let Vector2 = [3]; let r: int[] = [];
for (let k of range(2)) r.append(k);
for (let str: int = 0; str < 2; str++) r.append(str);
return [Vector2.size(), r, str(7)];`,
  },
  nm_param_self: {
    run: 'return this.f(3);',
    members: `
  f(self: int): int {
    return self + this.n;
  }
  n: int = 1;`,
  },
  nm_lambda_param_self: {
    run: `
let f = (self: $C) => self.n;
let o = new $C(); o.n = 9;
return f(o);`,
    members: '  n: int = 1;',
  },
  nm_member_kw: {
    run: 'return this.signal;',
    members: '  signal: int = 3;',
    reported: 'godot',
  },
  nm_member_func: {
    run: 'return this.func();',
    members: `
  func(): int {
    return 3;
  }`,
    reported: 'godot',
  },
  nm_own_method_vs_global_fn: {
    run: 'return this.go();',
    members: `
  absi(x: int): int {
    return -1000;
  }
  go(): int {
    return absi(-6);
  }`,
    js: false,
    expect: 6,
  },
  nm_own_method_vs_global_maxi: {
    run: 'return maxi(2, 6);',
    members: `
  maxi(a: int, b: int): int {
    return a - b;
  }`,
    js: false,
    expect: 6,
  },
  nm_own_method_load: {
    run: "return this.load('run_cases.gd');",
    members: `
  load(path: string): string {
    let r = load('res://' + path) as any;
    return r === null ? 'missing' : 'found';
  }`,
    js: false,
    expect: 'found',
  },
  nm_own_method_print: {
    run: `
this.print('q');
return this.n;`,
    members: `
  n: int = 0;
  print(x: string): void {
    this.n += 1;
    if (this.n < 5) print(x);
  }`,
    js: false,
    expect: 1,
  },
  nm_own_method_lerp: {
    run: 'return this.lerp(1);',
    members: `
  lerp(t: float): float {
    if (t > 5) return -1;
    return lerp(0, 10, t / 2) as float;
  }`,
    js: false,
    expect: 5,
  },
  nm_own_method_range: {
    run: `
let r: int[] = [];
for (let i of range(3)) r.append(i);
return r;`,
    members: `
  range(x: int): int[] {
    return [99];
  }`,
    js: false,
    expect: [0, 1, 2],
  },
  nm_own_method_str: {
    run: `
let n: int = 4;
return \`v\${n}\`;`,
    members: `
  str(x: any): string {
    return 'mine';
  }`,
    js: false,
    expect: 'v4',
  },
  nm_own_method_clamp_inherited: {
    run: 'return new $C.B().go();',
    namespace: `
  export class A extends RefCounted {
    clampi(a: int, b: int, c: int): int {
      return -1;
    }
  }
  export class B extends A {
    go(): int {
      return clampi(50, 0, 5);
    }
  }`,
    js: false,
    expect: 5,
  },
  nm_engine_method_vs_global: {
    run: 'return this.go();',
    base: 'RandomNumberGenerator',
    members: `
  go(): bool {
    seed(5); let a = randi(); seed(5); let b = randi();
    return a === b;
  }`,
    js: false,
    expect: true,
  },
  nm_field_vs_global_fn: {
    run: 'return absi(-3);',
    members: '  absi: int = 7;',
    js: false,
    expect: 3,
  },
  nm_field_vs_singleton: {
    run: 'return Engine.get_main_loop() !== null;',
    members: '  Engine: any = null;',
    reported: 'godot',
  },
  nm_field_vs_class: {
    run: 'return new Node() !== null;',
    members: '  Node: any = null;',
    reported: 'godot',
  },
  nm_field_vs_const: {
    run: 'return PI > 3;',
    members: '  TAU: float = 0;',
    js: false,
    expect: true,
  },
  nm_field_vs_global_enum: {
    run: 'return Key.KEY_A as int;',
    members: '  KEY_A: int = 1;',
    js: false,
    expect: 65,
  },
  nm_ns_const_vs_global: {
    run: 'return absi(-3);',
    namespace: '  export const absi = 9;',
    js: false,
    expect: 3,
  },
  nm_ns_enum_vs_global_class: {
    run: `
let k: $C.Key = $C.Key.A;
return [k, Key.KEY_B as int];`,
    namespace: '  export enum Key { A }',
    reported: 'godot',
  },
  nm_ns_class_vs_engine: {
    run: 'return [new $C.Timer().v, new Timer() instanceof Node];',
    namespace: `
  export class Timer extends RefCounted {
    v: int = 3;
  }`,
    reported: 'godot',
  },
  nm_local_vs_member: {
    run: `
let n: int = 5;
return [n, this.n];`,
    members: '  n: int = 1;',
  },
  nm_param_vs_member: {
    run: `
this.f(5);
return this.n;`,
    members: `
  n: int = 1;
  f(n: int): void {
    this.n = n;
  }`,
  },
  nm_dollar: {
    run: `
let $x: int = 1;
return $x;`,
    reported: 'godot',
  },
  nm_method_quoted: {
    run: "return this['do it']();",
    members: `
  'do it'(): int {
    return 1;
  }`,
    reported: 'godot',
  },
  nm_anon_class: {
    run: `
let o = new _NmAnon(); o.go();
return [_NmAnon.count, o.v];`,
    top: "import { _NmAnon } from './nm_anon';",
    files: {
      nm_anon: `
export class _NmAnon extends RefCounted {
  static count: int = 1;
  v: int = 0;
  go(): void {
    _NmAnon.count += 1;
    this.v = _NmAnon.count;
  }
}
`,
    },
    js: false,
    expect: [2, 2],
  },
  nm_anon_shadow: {
    run: 'return new _NmAnonb().go(5);',
    top: "import { _NmAnonb } from './nm_anonb';",
    files: {
      nm_anonb: `
export class _NmAnonb extends RefCounted {
  static count: int = 1;
  go(x: int): int {
    return _NmAnonb.s(x);
  }
  static s(count: int): int {
    return _NmAnonb.count + count;
  }
}
`,
    },
  },
  nm_after_a_loop: {
    run: 'return [a.looped(), a.blocked(), new _NmAfter().run()];',
    top: "import * as a from './nm_after_module';\nimport { _NmAfter } from './nm_after';",
    files: {
      nm_after_module: `
let i: int = 70;
let total: int = 80;
export function looped(): int {
  for (let i: int = 0; i < 3; i++) {}
  return i;
}
export function blocked(): int {
  { let total: int = 1; total += 1; }
  total += 1;
  return total;
}
`,
      nm_after: `
export class _NmAfter extends RefCounted {
  static count: int = 5;
  static later(): int {
    for (let count: int = 0; count < 3; count++) this.count += count;
    return this.count;
  }
  run(): int {
    return _NmAfter.later();
  }
}
`,
    },
  },
};
