import type { CaseSource } from '../case.ts';

export const closures: Record<string, CaseSource> = {
  cl_capture_read: {
    run: `
let k: int = 3; let f = (x: int) => x * k;
return f(4);`,
  },
  cl_outer_mutation: {
    run: `
let n: int = 0; let f = () => { n += 1; };
f(); f();
return n;`,
    expect: 0,
    doc: 'caveats: lambdas copy locals',
  },
  cl_mutate_after: {
    run: `
let n: int = 1; let f = () => n;
n = 2;
return f();`,
    expect: 1,
    doc: 'caveats: lambdas copy locals',
  },
  cl_field_state: {
    run: `
let f = () => { this.n += 1; };
f(); f();
return this.n;`,
    members: '  n: int = 0;',
  },
  cl_array_state: {
    run: `
let a: int[] = []; let f = (x: int) => { a.append(x); };
f(1); f(2);
return a;`,
  },
  cl_loop_var: {
    run: `
let fs: (() => int)[] = [];
for (let i of range(3)) fs.append(() => i * 10);
return [fs[0]!(), fs[2]!()];`,
  },
  cl_nested: {
    run: `
let add = (a: int) => (b: int) => a + b;
return add(2)(5);`,
  },
  cl_this_nested: {
    run: `
let f = () => () => this.n;
return f()();`,
    members: '  n: int = 7;',
  },
  cl_recursion: {
    run: `
let fact: (n: int) => int = (n) => n <= 1 ? 1 : n * fact(n - 1);
return fact(5);`,
    reported: 'godot',
  },
  cl_iife: { run: 'return [(() => 5)(), ((x: int) => { return x + 1; })(1)];' },
  cl_field_fn: {
    run: 'return [this.op(2), this.op2(3)];',
    members: `
  n: int = 10;
  op = (x: int) => x + this.n;
  op2: (x: int) => int = (x) => { return x * this.n; };`,
  },
  cl_method_ref: {
    run: `
let f = this.dbl;
return f(4);`,
    members: `
  dbl(x: int): int {
    return x * 2;
  }`,
  },
  cl_method_as_arg: {
    run: 'return this.apply(this.dbl, 5);',
    members: `
  dbl(x: int): int {
    return x * 2;
  }
  apply(f: (x: int) => int, v: int): int {
    return f(v);
  }`,
    js: false,
    expect: 10,
  },
  cl_fn_expr: {
    run: `
let f = function (x: int): int { return x + 1; };
return f(1);`,
  },
  cl_ternary_lambda: {
    run: `
let c = true; let f = c ? () => 1 : () => 2;
return f();`,
  },
  cl_dict_fn: {
    run: `
let d = { go: (x: int) => x + 1 };
return d.go(1);`,
  },
  cl_typed_dict_method_sig: {
    run: `
let d: $C_H = { go: (x: int) => x + 1 };
return d.go(1);`,
    top: 'export type $C_H = { go(x: int): int };',
  },
  cl_arrow_obj: {
    run: `
let f = (x: int) => ({ a: x });
return f(3).a;`,
  },
  cl_arrow_assign: {
    run: `
let f = () => { this.n = 5; }; f();
let g = () => (this.n += 1);
g();
return this.n;`,
    members: '  n: int = 0;',
    reported: 'converter',
  },
  cl_param_reassign: {
    run: `
let f = (x: int) => { x += 1; return x; }; let v: int = 1;
return [f(v), v];`,
  },
  cl_block_in_args: {
    run: 'return this.two(() => { let a: int = 1; return a + 1; }, 5, () => { return 3; });',
    members: `
  two(a: () => int, m: int, b: () => int): int {
    return a() * m + b();
  }`,
  },
  cl_block_in_array: {
    run: `
let fs = [() => { return 1; }, () => { return 2; }];
return fs[0]!() * 10 + fs[1]!();`,
  },
  cl_block_in_binary: { run: 'return (() => { return 4; })() + 1;' },
  cl_map_filter: {
    run: `
let a: int[] = [1, 2, 3, 4];
return a.filter((x) => x % 2 === 0).map((x) => x * x);`,
  },
  cl_reduce: {
    run: `
let a: int[] = [1, 2, 3, 4];
return a.reduce((s: int, x: int) => s + x, 0);`,
  },
  cl_sort_custom: {
    run: `
let a: int[] = [3, 1, 2];
a.sort_custom((x, y) => x > y);
return a;`,
    js: false,
    expect: [3, 2, 1],
  },
  cl_block_elif: {
    run: `
let a: int[] = [1, 5]; let n: int = 0;
if (n) return 'z';
else if (a.any((x: int) => { return x > 3; })) return 'yes';
else return 'no';`,
    js: false,
    expect: 'yes',
  },
  cl_block_return_chain: {
    run: `
let a: int[] = [1, 5];
return a.map((x: int) => { return x + 1; }).filter((x: int) => { return x > 3; }).size();`,
  },
  cl_block_forof: {
    run: `
let a: int[] = [1, 5]; let r: int[] = [];
for (let y of a.map((x: int) => { return x + 1; })) { r.append(y); }
return r;`,
  },
  cl_block_switch: {
    run: `
let f = (g: () => int) => g();
switch (f(() => { return 2; })) {
  case 2:
    return 'two';
}
return 'no';`,
  },
  cl_block_nested_if: {
    run: `
let f = (x: int) => {
  if (x > 1) {
    let g = () => {
      return x * 2;
    };
    return g();
  } else {
    return 0;
  }
};
return [f(3), f(1)];`,
  },
  cl_default_param: {
    run: 'return [this.f(), this.f(() => 9)];',
    members: `
  f(g: () => int = () => { return 4; }): int {
    return g();
  }`,
  },
  cl_unary_of_iife: { run: 'return !(() => { return false as boolean; })();' },
};

export const params: Record<string, CaseSource> = {
  pa_default: {
    run: 'return [this.f(1), this.f(1, 5)];',
    members: `
  f(a: int, b: int = 2): int {
    return a * 10 + b;
  }`,
  },
  pa_default_expr: {
    run: 'return [this.f(3), this.f(3, 1)];',
    members: `
  f(a: int, b: int = a + this.n): int {
    return b;
  }
  n: int = 100;`,
  },
  pa_default_array_fresh: {
    run: `
this.f(); this.f();
return this.f();`,
    members: `
  f(a: int[] = []): int {
    a.append(1);
    return a.size();
  }`,
  },
  pa_optional: {
    run: 'return [this.f(), this.f(4)];',
    members: `
  f(a?: int): int {
    return a != null ? a : -1;
  }`,
  },
  pa_optional_obj: {
    run: 'return [this.f(), this.f(this)];',
    members: `
  f(a?: RefCounted): bool {
    return a == null;
  }`,
  },
  pa_rest: {
    run: 'return [this.f(1), this.f(1, 2, 3)];',
    members: `
  f(a: int, ...r: int[]): int {
    return a * 10 + r.size();
  }`,
  },
  pa_undef_arg: {
    run: `
let d: { a?: int } = {};
return this.f(d.a);`,
    members: `
  f(a: int = 5): int {
    return a;
  }`,
    reported: 'converter',
  },
  pa_null_default: {
    run: 'return this.f(null);',
    members: `
  f(a: int | null = 5): unknown {
    return a;
  }`,
  },
  pa_array_ref: {
    run: `
let a: int[] = [1]; this.f(a);
return a;`,
    members: `
  f(a: int[]): void {
    a.append(2);
  }`,
  },
  pa_destructured: {
    run: 'return this.f({ a: 1 });',
    members: `
  f({ a }: { a: int }): int {
    return a;
  }`,
    reported: 'converter',
  },
  pa_overloads: {
    run: 'return this.f(1);',
    members: `
  f(a: int): int;
  f(a: string): string;
  f(a: any): any {
    return a;
  }`,
  },
  pa_default_untyped_undef: {
    run: `
let d: { a?: int } = {};
return this.f(d.a!);`,
    members: `
  f(a: any = 5): any {
    return a;
  }`,
    expect: null,
    doc: 'SYNTAX: types',
  },
};
