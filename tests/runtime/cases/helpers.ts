import type { CaseSource } from '../case.ts';

export const gdHelpers: Record<string, CaseSource> = {
  gd_ops_group: {
    run: `
let v = Vector2(1, 2);
return [gd.ops.mul(gd.ops.add(v, v), 2).x, gd.ops.sub(v, gd.ops.sub(v, v)).x, gd.ops.minus(v).x, gd.ops.div(v, 2).y];`,
    js: false,
    expect: [4, 1, -1, 1],
  },
  gd_ops_ternary: {
    run: `
let v = Vector2(1, 2); let f = bool(1);
return gd.ops.add(f ? v : Vector2.ZERO, v).x;`,
    js: false,
    expect: 2,
  },
  gd_ops_nested_ternary: {
    run: `
let a = bool(0); let b = bool(1);
return gd.ops.mul(a ? b ? Vector2.ONE : Vector2.ZERO : Vector2(5, 5), 2).x;`,
    js: false,
    expect: 10,
  },
  gd_ops_array: {
    run: 'return gd.ops.add([1, 2], [3]);',
    js: false,
    expect: [1, 2, 3],
  },
  gd_ops_receiver: {
    run: 'return gd.ops.add(Vector2(3, 0), Vector2(0, 4)).length();',
    js: false,
    expect: 5,
  },
  gd_ops_cmp: {
    run: 'return [gd.ops.eq(1, 1), gd.ops.lt(1, 2), gd.ops.gte(1, 2)];',
    js: false,
    expect: [true, true, false],
  },
  gd_as: {
    run: `
let n: RefCounted = this;
return [gd.as(n, $C) !== null, gd.as(3.7, int), gd.as(Vector2(1.5, 2), Vector2i).x, 1 / gd.as(2, float)];`,
    js: false,
    expect: [true, 3, 1, 0.5],
  },
  gd_as_fail: {
    run: `
let n: any = new RefCounted();
return gd.as(n, Node) === null;`,
    js: false,
    expect: true,
  },
  gd_is: {
    run: `
let x: unknown = 5;
return [gd.is(x, int), gd.is(x, float), !gd.is(x, int), gd.is(x, int) && true, gd.is(x, String)];`,
    js: false,
    expect: [true, false, false, true, false],
  },
  gd_typeof: {
    run: `
let x: unknown = 5;
return gd.typeof(x) === Variant.Type.TYPE_INT;`,
    js: false,
    expect: true,
  },
  gd_eval: {
    run: `
gd.eval('var q = 4');
let z = gd.eval<int>('q * 2');
return z;`,
    js: false,
    expect: 8,
  },
  gd_eval_block: {
    run: `
let r: int = 0;
gd.eval(\`
for i in 3:
  if i > 0:
    r += i
  r += 10
\`);
return r;`,
    js: false,
    expect: 33,
  },
  gd_eval_expr_pos: {
    run: "return gd.eval<int>('1 + 2');",
    js: false,
    expect: 3,
  },
  gd_eval_arg: {
    run: "return str(gd.eval<int>('1 + 2'));",
    js: false,
    expect: '3',
  },
  gd_eval_template: {
    run: `
let n: int = 1;
gd.eval(\`print(\${n})\`);
return 1;`,
    reported: 'converter',
  },
  gd_match_basic: {
    run: "return [this.f([1, 5]), this.f([2, 2]), this.f({ name: 'Bo', age: 3 }), this.f(7), this.f([42, 1, 2])];",
    members: `
  f(v: any): string {
    let r = 'none';
    gd.match(v, [
      (x) => ({ match: [1, x], do: () => { r = 'one' + str(x); } }),
      (x, y) => ({ match: [x, y], when: x === y, do: () => { r = 'same'; } }),
      (a) => ({ match: { name: 'Bo', age: a }, do: () => { r = 'age' + str(a); } }),
      { match: [42, ...[]], do: () => { r = '42..'; } },
      { matchMany: [7, 8], do: () => { r = 'big'; } },
    ]);
    return r;
  }`,
    js: false,
    expect: ['one5', 'same', 'age3', 'big', '42..'],
  },
  gd_match_return: {
    run: 'return [this.f(1), this.f(9)];',
    members: `
  f(v: int): string {
    gd.match(v, [
      { match: 1, do: () => { return 'one'; } },
    ]);
    return 'end';
  }`,
    js: false,
    expect: ['one', 'end'],
  },
  gd_match_wild: {
    run: `
let r = '';
gd.match(5 as any, [{ match: undefined, do: () => { r = 'w'; } }]);
return r;`,
    js: false,
    expect: 'w',
  },
  gd_match_num_key: {
    run: `
let r = 'no';
gd.match(gd.dict([[1, 'a']]) as any, [{ match: { 1: 'a' }, do: () => { r = 'yes'; } }]);
return r;`,
    js: false,
    expect: 'yes',
  },
  gd_ornull: {
    run: 'return [gd.orNull(this.o) === null];',
    members: '  o?: RefCounted;',
    js: false,
    expect: [true],
  },
  gd_sname: {
    run: "return [StringName('a') === 'a', str(NodePath('A/B'))];",
    js: false,
    expect: [true, 'A/B'],
  },
  gd_string_cast: {
    run: "return [int('5'), float('1.5'), int(3.9), int(-3.9), bool(0), String('x')];",
    js: false,
    expect: [5, 1.5, 3, -3, false, 'x'],
  },
  gd_string_cast_num: { run: 'return String(5);', js: false, expect: '5' },
  gd_or_arith: {
    run: `
let v = gd.ops.mul(Vector2(1, 1), 2 + 3).x;
return v;`,
    js: false,
    expect: 5,
  },
  gd_match_field_shadow: {
    run: `
let lim: int = 9; let r = 'none';
gd.match(3, [{ match: this.lim, do: () => { r = 'field'; } }]);
return r + str(lim);`,
    members: '  lim: int = 3;',
    reported: 'converter',
  },
};

export const typesNarrowing: Record<string, CaseSource> = {
  ty_instanceof: {
    run: `
let x: any = new $C.P();
if (x instanceof $C.P) return x.v;
return 0;`,
    namespace: `
  export class P extends RefCounted {
    v: int = 3;
  }`,
    js: false,
    expect: 3,
  },
  ty_not_instanceof: {
    run: `
let x: any = new $C.P();
if (!(x instanceof Node)) return 'no';
return 'yes';`,
    namespace: '  export class P extends RefCounted {}',
    js: false,
    expect: 'no',
  },
  ty_null_narrow: {
    run: `
let o: $C | null = this;
if (o === null) return 0;
return o.v;`,
    members: '  v: int = 4;',
    js: false,
    expect: 4,
  },
  ty_nonnull: {
    run: `
let o: $C | null = this;
return o!.v + o!.f()!;`,
    members: `
  v: int = 4;
  f(): int | null {
    return 5;
  }`,
    js: false,
    expect: 9,
  },
  ty_union_param: {
    run: "return [this.f(1), this.f('a')];",
    members: `
  f(x: int | string): string {
    if (gd.is(x, String)) return 'str';
    return 'int';
  }`,
    js: false,
    expect: ['int', 'str'],
  },
  ty_generic: {
    run: "return [this.id<int>(3), this.id('q')];",
    members: `
  id<T>(x: T): T {
    return x;
  }`,
    js: false,
    expect: [3, 'q'],
  },
  ty_as_noop: {
    run: `
let x: any = 3.7;
return x as int;`,
    js: false,
    expect: 3.7,
  },
  ty_float_to_int_var: {
    run: `
let f: float = 3.7; let i: int = f;
return i;`,
    js: false,
    expect: 3,
    doc: 'math-and-value-types: int and float',
  },
  ty_literal_union: {
    run: `
let d: 'l' | 'r' = 'l'; let k: 1 | 2 = 2;
return [d, k];`,
    js: false,
    expect: ['l', 2],
  },
};
