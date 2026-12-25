import type { CaseSource } from '../case.ts';

export const modernTs: Record<string, CaseSource> = {
  mo_optchain: {
    run: `
let o: { a: int } | null = null as any;
return o?.a ?? 1;`,
    reported: 'converter',
  },
  mo_optchain_only: {
    run: `
let o: { a: int } | null = null as any;
return o?.a == null;`,
    reported: 'converter',
  },
  mo_optcall: {
    run: `
let o: any = this;
return o.f?.();`,
    members: `
  f(): int {
    return 1;
  }`,
    reported: 'converter',
  },
  mo_optindex: {
    run: `
let o: int[] | null = null as any;
return o?.[0] == null;`,
    reported: 'converter',
  },
  mo_nullish: {
    run: `
let o: int | null = 5;
return o ?? 1;`,
    reported: 'converter',
  },
  mo_nullish_assign: {
    run: `
let o: int | null = null as any;
o ??= 1;
return o;`,
    reported: 'converter',
  },
  mo_or_assign: {
    run: `
let o: int = 0;
o ||= 1;
return o;`,
    reported: 'converter',
  },
  mo_and_assign: {
    run: `
let o: int = 1;
o &&= 2;
return o;`,
    reported: 'converter',
  },
  mo_destr_arr: {
    run: `
let [a, b] = [1, 2];
return a + b;`,
    reported: 'converter',
  },
  mo_destr_obj: {
    run: `
let { x } = { x: 1 };
return x;`,
    reported: 'converter',
  },
  mo_destr_assign: {
    run: `
let a: int = 1; let b: int = 2;
[a, b] = [b, a];
return [a, b];`,
    reported: 'converter',
  },
  mo_destr_for: {
    run: `
let r: int = 0;
for (let [a, b] of [[1, 2]]) r += a! + b!;
return r;`,
    reported: 'converter',
  },
  mo_destr_lambda: {
    run: `
let f = ({ a }: { a: int }) => a;
return f({ a: 1 });`,
    reported: 'converter',
  },
  mo_generator: {
    run: `
let r: int[] = [];
for (let x of this.g()) r.append(x);
return r;`,
    members: `
  *g(): any {
    yield 1;
  }`,
    reported: 'converter',
  },
  mo_using: {
    run: `
using r = this.mk();
return this.log;`,
    members: `
  log: string[] = [];
  mk(): any {
    return { [Symbol.dispose]: () => this.log.append("d") };
  }`,
    reported: 'converter',
  },
  mo_using_any: {
    run: `
using r = null as any;
return 1;`,
    reported: 'converter',
  },
  mo_await_using: {
    run: `
await using r = null as any;
return 1;`,
    async: true,
    reported: 'converter',
  },
  mo_satisfies: {
    run: `
let a = { x: 1 } satisfies { x: int };
return a.x;`,
  },
  mo_as_const: {
    run: `
let a = [1, 2] as const; let d = { k: 'v' } as const;
return [a[1], d.k];`,
  },
  mo_type_assert_angle: {
    run: `
let a = <int>(1 as any);
return a + 1;`,
    reported: 'converter',
  },
  mo_try: {
    run: `
let r: int = 0;
try { r = 1; } catch (e) { r = 2; } finally { r += 5; }
return r;`,
    reported: 'converter',
  },
  mo_throw: {
    run: `
if (this.n) throw 'x';
return 1;`,
    members: '  n: int = 0;',
    reported: 'converter',
  },
  mo_typeof: {
    run: `
let a: int = 1;
return typeof a;`,
    reported: 'converter',
  },
  mo_typeof_cmp: {
    run: `
let a: int | string = 1 as any;
return typeof a === 'number';`,
    reported: 'converter',
  },
  mo_delete: {
    run: `
let d: any = { a: 1 };
delete d.a;
return d;`,
    reported: 'converter',
  },
  mo_void: {
    run: `
void this.f();
return 1;`,
    members: `
  f(): int {
    return 1;
  }`,
    reported: 'converter',
  },
  mo_comma: {
    run: `
let a: int = 1; let b: int = 2;
return (a, b);`,
    reported: 'converter',
  },
  mo_ushr: {
    run: `
let a: int = -1;
return a >>> 28;`,
    reported: 'converter',
  },
  mo_chain_assign: {
    run: `
let a: int; let b: int;
a = b = 3;
return [a, b];`,
    reported: 'converter',
  },
  mo_assign_in_if: {
    run: `
let a: int = 0;
if ((a = 5)) return a;
return 0;`,
    reported: 'converter',
  },
  mo_regex: {
    run: `
let r = /a+/;
return 1;`,
    reported: 'converter',
  },
  mo_new_target: {
    run: 'return 1;',
    members: `
  q: any = null;
  constructor() {
    this.q = new.target;
  }`,
    reported: 'converter',
  },
  mo_nested_fn: {
    run: `
function f() { return 1; }
return f();`,
    reported: 'converter',
  },
  mo_local_class: {
    run: `
class Q extends RefCounted { v: int = 1; }
return new Q().v;`,
    reported: 'converter',
  },
  mo_local_enum: {
    run: `
enum Q { A, B }
return Q.B;`,
    reported: 'converter',
  },
  mo_class_expr: {
    run: `
let K = class extends RefCounted { v: int = 1; };
return new K().v;`,
    reported: 'converter',
  },
  mo_debugger: {
    run: `
debugger;
return 1;`,
  },
  mo_param_props: {
    run: 'return new $C.P(3).x;',
    namespace: `
  export class P extends RefCounted {
    constructor(public x: int) {}
  }`,
    reported: 'converter',
  },
  mo_static_block: {
    run: 'return $C.n;',
    members: `
  static n: int = 0;
  static { $C.n = 5; }`,
    reported: 'converter',
  },
  mo_accessor_kw: {
    run: `
this.n = 3;
return this.n;`,
    members: '  accessor n: int = 1;',
  },
  mo_computed_method: {
    run: "return (this as any)['go']();",
    members: `
  ['go'](): int {
    return 1;
  }`,
    reported: 'godot',
  },
  mo_computed_field: {
    run: "return (this as any)['go'];",
    members: "  ['go']: int = 1;",
    reported: 'godot',
  },
  mo_obj_method: {
    run: `
let o = { m() { return 1; } };
return o.m();`,
    reported: 'converter',
  },
  mo_obj_getter: {
    run: `
let o = { get g() { return 1; } };
return o.g;`,
    reported: 'converter',
  },
  mo_user_decorator: {
    run: 'return this.f();',
    top: 'declare function log(a: any, b: any): any;',
    members: `
  @log
  f(): int {
    return 1;
  }`,
    reported: 'godot',
  },
  mo_optional_method: {
    run: 'return this.f == null;',
    members: '  f?(): int;',
    reported: 'godot',
  },
  mo_arguments: {
    run: 'return this.f(1);',
    members: `
  f(a: int): any {
    return arguments;
  }`,
    reported: 'godot',
  },
  mo_ns_function: {
    run: 'return $C.h();',
    namespace: `
  export function h(): int {
    return 1;
  }`,
    reported: 'converter',
  },
  mo_ns_let: {
    run: `
$C.n += 1;
return $C.n;`,
    namespace: '  export let n = 1;',
    reported: 'converter',
  },
  mo_ns_stmt: {
    run: 'return 1;',
    namespace: `
  export const A = 1;
  print(A);`,
    reported: 'converter',
  },
  mo_top_level_const: {
    run: 'return K;',
    top: 'const K = 1;',
    reported: 'converter',
  },
  mo_top_level_fn: {
    run: 'return h();',
    top: 'function h() { return 1; }',
    reported: 'converter',
  },
  mo_top_level_call: {
    run: 'return 1;',
    top: "print('x');",
    reported: 'converter',
  },
  mo_two_classes: {
    run: 'return 1;',
    top: 'export class $C_Two extends RefCounted {}',
    reported: 'converter',
  },
  mo_no_extends: {
    file: `
export class $C {
  run(): unknown {
    return 1;
  }
}
`,
    reported: 'converter',
  },
  mo_math: { run: 'return Math.floor(1.5);', reported: 'typescript' },
  mo_json: {
    run: 'return JSON.stringify({ a: 1 });',
    js: false,
    expect: '{"a":1}',
  },
  mo_map: {
    run: `
let m = new Map(); m.set(1, 2);
return m.get(1);`,
    reported: 'typescript',
  },
  mo_set: {
    run: `
let m = new Set([1]);
return m.has(1);`,
    reported: 'typescript',
  },
  mo_array_push: {
    run: `
let a: int[] = [];
a.push(1);
return a;`,
    reported: 'typescript',
  },
  mo_new_array: {
    run: `
let a = new Array<int>();
return a.size();`,
    reported: 'typescript',
  },
  mo_console: {
    run: `
console.log(1);
return 1;`,
    reported: 'typescript',
  },
  mo_undefined: {
    run: `
let x: any = undefined;
return x;`,
    reported: 'converter',
  },
  mo_eq_undefined: {
    run: `
let x: any = null;
return x === undefined;`,
    reported: 'converter',
  },
  mo_undefined_type: {
    run: `
let x: int | undefined = 1;
return x;`,
  },
  mo_var: {
    run: `
var x: int = 1;
if (x) { var y: int = 2; }
return x;`,
  },
  mo_dynamic_import: {
    run: `
let m = import('./x');
return 1;`,
    reported: 'converter',
  },
  mo_import_meta: { run: 'return import.meta;', reported: 'converter' },
  mo_import_equals: {
    run: 'return 1;',
    top: "import x = require('./x');",
    reported: 'converter',
  },
  mo_export_default: {
    run: 'return 1;',
    top: 'export default 5;',
    js: false,
    expect: 1,
  },
  mo_in_this: {
    run: "return ['n' in this, 'zz' in this];",
    members: '  n: int = 1;',
  },
  mo_symbol_iter: {
    run: 'return 1;',
    members: `
  *[Symbol.iterator]() {
    yield 1;
  }`,
    reported: 'converter',
  },
  mo_declare_field: {
    run: 'return this.n;',
    members: '  declare n: int;',
    js: false,
    expect: 0,
  },
  mo_getter_in_iface: {
    run: `
let o: { readonly a: int } = { a: 1 };
return o.a;`,
  },
  mo_enum_ns_nested: {
    run: 'return $C.In.K;',
    namespace: `
  export namespace In {
    export const K = 5;
  }
  export class In extends RefCounted {}`,
    js: false,
    expect: 5,
  },
};
