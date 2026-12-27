import type { CaseSource } from '../case.ts';

export const collections: Record<string, CaseSource> = {
  co_ref: {
    run: `
let a: int[] = [1]; let b = a; b.append(2);
let d = { x: 1 }; let e = d; e.x = 5;
return [a, d.x];`,
  },
  co_nested: {
    run: `
let d = { a: { b: [1, { c: 7 }] as any[] }, 'k-1': 2 };
return [d.a.b[1].c, d['k-1'], d];`,
  },
  co_missing_key: {
    run: `
let d: { a?: int } = {};
return [d.a == null, d['a'] == null];`,
  },
  co_write: {
    run: `
let d: Record<string, int> = {};
d['a'] = 1; d.b = 2; d['a'] += 5; d.b++;
return d;`,
  },
  co_nested_write: {
    run: `
let d = { p: { q: 1 }, l: [1, 2] };
d.p.q = 4; d.p.q += 1; d.l[0] = 9; d.l[1]! += 1;
return d;`,
  },
  co_num_key_literal: {
    run: `
let d: Dictionary<int, string> = { 1: 'one', 2: 'two' };
return [d[1], d[2]];`,
  },
  co_num_key_has: {
    run: `
let d: Dictionary<int, string> = { 1: 'one' };
return d.has(1);`,
    js: false,
    expect: true,
  },
  co_num_key_record: {
    run: `
let price: Record<int, int> = { 10: 5, 20: 7 }; let lvl: int = 20;
return price[lvl];`,
  },
  co_num_key_get_default: {
    run: `
let d: Dictionary<int, int> = { 1: 50, 2: 90 };
return d.get(2, 0);`,
    js: false,
    expect: 90,
  },
  co_computed_key: {
    run: `
let k = 'z'; let n: int = 3; let d = { [k]: 1, [\`a\${n}\`]: 2 };
return [d['z'], d['a3']];`,
  },
  co_enum_key: {
    run: `
let d: Dictionary<int, string> = { [$C.E.B]: 'b' };
return d[$C.E.B];`,
    namespace: '  export enum E { A, B }',
    js: false,
    expect: 'b',
  },
  co_shorthand: {
    run: `
let a: int = 1; let b = 'x';
return { a, b, c: a };`,
  },
  co_quoted_keys: {
    run: "return { 'it\\'s': 1, \"q\\\"q\": 2, 'back\\\\s': 3 };",
  },
  co_reserved_keys: {
    run: `
let d = { class: 1, func: 2, self: 3, if: 4, var: 5 };
return [d.class, d.func, d.self, d.if, d.var];`,
  },
  co_reserved_keys_write: {
    run: `
let d = { func: 2, self: 3 };
d.func = 5; d.self += 1;
return [d.func, d.self];`,
  },
  co_method_named_key: {
    run: `
let d = { size: 3, count: 4 };
d.size = 9;
return [d.size, d.count];`,
  },
  co_order: {
    run: `
let d = { z: 1, a: 2, m: 3 };
return d.keys();`,
  },
  co_iface_instance: {
    run: 'return this.f(new $C.P());',
    namespace: `
  export class P extends RefCounted {
    hp: int = 5;
  }`,
    members: `
  f(x: { hp: int }): int {
    return x.hp;
  }`,
    js: false,
    expect: 5,
  },
  co_iface_getter: {
    run: 'return this.f(new $C.P());',
    namespace: `
  export class P extends RefCounted {
    base: int = 5;
    get hp(): int {
      return this.base * 10;
    }
  }`,
    members: `
  f(x: { hp: int }): int {
    return x.hp;
  }`,
    js: false,
    expect: 50,
  },
  co_iface_method_ref: {
    run: `
let f = this.g({ go: () => 3 });
return f;`,
    members: `
  g(x: { go: () => int }): int {
    let h = x.go;
    return h();
  }`,
  },
  co_iface_vec: {
    run: 'return this.f(Vector2(3, 4));',
    members: `
  f(p: { x: float; y: float }): float {
    return p.x + p.y;
  }`,
    reported: 'converter',
  },
  co_delete: {
    run: `
let d: Record<string, int> = { a: 1 };
delete d['a'];
return d;`,
  },
  co_in: {
    run: `
let d = { a: 1 };
return ['a' in d, 'b' in d];`,
  },
  co_in_array: {
    run: `
let a: int[] = [5];
return (0 as any) in a;`,
    reported: 'converter',
  },
  co_spread: {
    run: `
let a: int[] = [1];
return [...a, 2];`,
    reported: 'converter',
  },
  co_spread_obj: {
    run: `
let a = { x: 1 };
return { ...a, y: 2 };`,
    reported: 'converter',
  },
  co_spread_call: {
    run: `
let a: [int, int] = [1, 2];
return this.f(...a);`,
    members: `
  f(x: int, y: int): int {
    return x + y;
  }`,
    reported: 'converter',
  },
  co_hole: { run: 'return [1, , 2];', reported: 'converter' },
  co_neg_index: {
    run: `
let a: int[] = [1, 2, 3];
return a[-1];`,
    expect: 3,
    doc: 'arrays-and-dictionaries: arrays',
  },
  co_vec_copy: {
    run: `
let v = Vector2(1, 2); let w = v; w.x = 9;
return [v.x, w.x];`,
    js: false,
    expect: [1, 9],
    doc: 'caveats: value types are copied',
  },
  co_vec_copy_unread: {
    run: `
let v = Vector2(1, 2); let w = v; w.x = 9;
return v.x;`,
    reported: 'converter',
  },
  co_vec_in_array: {
    run: `
let a: Vector2[] = [Vector2(1, 2)];
a[0]!.x = 5; this.p.x += 3;
return [a[0]!.x, this.p.x];`,
    members: '  p: Vector2 = Vector2.ZERO;',
    js: false,
    expect: [5, 3],
  },
  co_array_2d: {
    run: `
let g: int[][] = [[1, 2], [3, 4]];
g[1]![0] = 9;
return g[1]![0]! + g[0]![1]!;`,
  },
  co_array_2d_row: {
    run: `
let g: int[][] = [[1, 2], [3, 4]]; let row: int[] = g[1]!;
return row;`,
  },
  co_int_to_float_array: {
    run: `
let a: int[] = [1, 2]; let b: float[] = a;
return b;`,
    reported: 'godot',
  },
  co_trailing_comma: {
    run: `
let a = [1, 2,]; let d = { x: 1, };
return [a, d];`,
  },
  co_len_js_style: {
    run: `
let a: int[] = [1, 2];
return (a as any).length;`,
    reported: 'godot',
  },
  co_get_call_result: {
    run: 'return [this.mk().a, this.mk().b[1]];',
    members: `
  mk(): { a: int; b: int[] } {
    return { a: 1, b: [2, 3] };
  }`,
  },
  co_gd_dict: {
    run: `
let k = StringName('q'); let d = gd.dict([[k, 1], ['s', 2]]);
return [d.get(k), d.get('s')];`,
    js: false,
    expect: [1, 2],
  },
  co_map_typed: {
    run: `
let a: int[] = [1, 2]; let b: int[] = a.map((x: int) => x * 2);
return b;`,
  },
  co_filter_typed: {
    run: `
let a: int[] = [1, 2]; let b: int[] = a.filter((x: int) => x > 1);
return b;`,
  },
  co_map_return_typed: {
    run: 'return this.f();',
    members: `
  f(): int[] {
    let a: int[] = [1, 2];
    return a.map((x: int) => x * 2);
  }`,
  },
  co_chain_method_named: {
    run: `
let o = { size: { x: 3 }, keys: [1, 2] };
return [o.size.x, o.keys[1]];`,
  },
  co_num_index_on_string_rec: {
    run: `
let d: Record<string, int> = { '1': 5 };
return d[1];`,
  },
  co_num_index_roundtrip: {
    run: `
let d: Record<string, int> = {};
d[1] = 5; d['1'] = 7;
return d[1];`,
  },
  co_num_key_keys: {
    run: `
let d: Dictionary<int, string> = { 1: 'a' }; let s: int = 0;
for (let k of d.keys()) s += k;
return s;`,
    js: false,
    expect: 1,
  },
  co_num_key_field: {
    run: 'return this.costs[2];',
    members: '  costs: Dictionary<int, int> = { 1: 10, 2: 20 };',
  },
  co_num_key_ns_const: {
    run: 'return $C.COST[2];',
    namespace: '  export const COST: Dictionary<int, int> = { 1: 10, 2: 20 };',
    js: false,
    expect: 20,
  },
  co_num_key_in: {
    run: `
let d: Dictionary<int, string> = { 1: 'a' };
return 1 in d;`,
  },
  co_deep_dict_lambda: {
    run: `
let d = { a: { f: () => { return 1; }, g: 2 }, h: [() => { let q: int = 3; return q; }] };
return [d.a.f(), d.a.g, d.h[0]!()];`,
  },
  co_compare_nested: {
    run: `
let d = { a: [1, 2] };
return d.a[0]! < d.a[1]!;`,
  },
};
