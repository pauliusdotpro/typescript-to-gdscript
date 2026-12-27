import type { Area } from '../feature.ts';

const ONLY_KEY_VALUE = 'Only `key: value` and shorthand properties';

export const literalsCollections: Area = {
  title: 'Array and object literals',
  section: 'syntax',
  features: {
    op_lit_array: {
      name: 'Array literals `[a, b]`',
      cases: {
        basic: {
          run: `
let n: int = 2;
return [[], [1], [n, n + 1], ['a', true, null, 1.5], [[1, 2], [3], []], [1, 2, 3].size()];`,
        },
        typed_places: {
          run: `
let a: int[] = [1, 2]; let b: string[][] = [['x'], []]; let c: float[] = [1, 2.5];
this.list = [4, 5];
return [a, b, c[0]! / 2, this.list, this.total([1, 2, 3]), this.make()];`,
          members: `
  list: int[] = [];
  total(xs: int[]): int {
    let sum: int = 0;
    for (let x of xs) sum += x;
    return sum;
  }
  make(): int[] {
    return [9, 8];
  }`,
        },
        new_every_time: {
          run: `
let r: int[][] = [];
for (let i of range(2)) {
  let row: int[] = [0];
  row.append(i);
  r.append(row);
}
let a = this.fresh(); a.append(5);
let other = new $C(); other.own.append(1); this.shared(); this.shared();
return [r, this.fresh(), this.own, other.own, this.shared()];`,
          members: `
  own: int[] = [];
  fresh(): int[] {
    return [1];
  }
  shared(list: int[] = []): int {
    list.append(1);
    return list.size();
  }`,
        },
        const_can_change: {
          run: `
const list: int[] = [1, 2]; const d = { a: 1 };
list.append(3); list[0] = 9; d.a = 2;
return [list, d];`,
        },
        element_order: {
          run: `
let list = [this.t(1), [this.t(2)], this.t(3)];
return [list, this.log];`,
          members: `
  log: int[] = [];
  t(n: int): int {
    this.log.append(n);
    return n * 10;
  }`,
        },
        several_lines: {
          run: `
let list = [
  1,
  [2,
    3],
  // four
  4 +
    1,
];
return list;`,
        },
        int_beside_float: {
          run: `
let list = [0.5, 1];
return list[1]! / 2;`,
        },
        whole_numbers: {
          run: `
let list = [1, 3];
return list[1]! / 2;`,
        },
        whole_into_float: {
          run: `
let i: int = 3; let a: float[] = [i, 1]; let b: float[][] = [[1], [i]]; let t: [int, float] = [1, 5]; let o: { list: float[] } = { list: [7] }; let f = (xs: float[]) => xs[0]! / 2; let u: float[] | null = [9];
a = [5, i]; a.append(i);
return [a[0]! / 2, a[1]! / 2, a[2]! / 2, b[0]![0]! / 2, b[1]![0]! / 2, t[1] / 2, o.list[0]! / 2, f([3]), f([i]), this.list[0]! / 2, this.made()[0]! / 2, u[0]! / 2];`,
          members: `
  list: number[] = [1];
  made(): float[] {
    return [5];
  }`,
        },
        fraction_into_int: {
          run: `
let list: int[] = [1.5, 2];
return list;`,
          status: 'warned',
          says: 'may have a fraction',
          gives: [1, 2],
        },
        untyped_into_typed: {
          run: `
let list = [1, 2];
let typed: int[] = list;
return typed;`,
          status: 'refused',
          by: 'converter',
          says: 'This goes into an `Array[int]`',
        },
      },
    },
    op_lit_array_hole: {
      name: 'Holes in arrays `[1, , 3]`',
      note: 'Write `null`.',
      cases: {
        middle: {
          run: `
let list = [1, , 3];
return list.size();`,
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: OmittedExpression',
        },
      },
    },
    op_lit_trailing_comma: {
      name: 'Trailing commas',
      cases: {
        places: {
          run: `
let list = [1, 2,]; let d = { a: 1, b: 2, }; let f = (a: int, b: int,) => a + b;
return [list, list.size(), d, f(1, 2,), this.g(3,), new $C().g(4,)];`,
          members: `
  g(
    n: int,
  ): int {
    return n;
  }`,
        },
      },
    },
    op_lit_object: {
      name: 'Object literals `{ a: 1 }`',
      note: 'An object without a class is a `Dictionary`.',
      cases: {
        basic: {
          run: `
let empty = {}; let d = { a: 1, 'b c': 2, in: { list: [1], deep: { x: null } }, f: 0.5 };
return [empty, d, d.a, d['b c'], d.in.deep.x == null, d.in.list[0], { x: 5 }.x];`,
        },
        key_names: {
          run: `
let d = { class: 1, func: 2, null: 3, 'q"': 4, '': 5, é: 6, $x: 7, _: 8, 'a\\nb': 9, self: 10 };
return [d, d.class, d.func, d.null, d['q"'], d[''], d.é, d.$x, d._, d.self];`,
        },
        functions: {
          run: `
let d = { add: (a: int, b: int) => a + b, in: { one: () => 1 }, self: this.twice };
return [d.add(1, 2), d.in.one(), d['add'](3, 4), d.self(5)];`,
          members: `
  twice(n: int): int {
    return n * 2;
  }`,
        },
        order: {
          run: `
let d = { b: this.t(1), a: this.t(2), c: { d: this.t(3) } };
d.b = 9;
return [d.keys(), d.values()[0], this.log];`,
          members: `
  log: int[] = [];
  t(n: int): int {
    this.log.append(n);
    return n;
  }`,
        },
        places: {
          run: `
let list = [{ n: 1 }, { n: 2 }]; let f = () => ({ n: 3 });
return [list[1]!.n, f().n, this.field.n, this.read({ n: 5 }), this.read(), (1 > 2 ? { n: 6 } : { n: 7 }).n];`,
          members: `
  field: { n: int } = { n: 4 };
  read(o: { n: int } = { n: 8 }): int {
    return o.n;
  }`,
        },
        new_every_time: {
          run: `
let a = this.make(); a.n = 5;
let other = new $C(); other.own.n = 1;
return [a, this.make(), this.own, other.own];`,
          members: `
  own: { n: int } = { n: 0 };
  make(): { n: int } {
    return { n: 0 };
  }`,
        },
        whole_numbers: {
          run: `
let d = { n: 5 };
return d.n / 2;`,
        },
        whole_into_float: {
          run: `
type Wave = { x: float; in: { y: float }; list: float[]; z?: float };
let i: int = 3; let w: Wave = { x: 1, in: { y: i }, list: [5] }; let d: Record<string, float> = { a: 1, b: i }; let list: Wave[] = [{ x: i, in: { y: 1 }, list: [], z: 7 }]; let f = (w: { x: float }) => w.x / 2; let u: Wave | null = { x: 9, in: { y: 1 }, list: [] };
w.z = 5;
return [w.x / 2, w.in.y / 2, w.list[0]! / 2, w.z / 2, d['a']! / 2, d['b']! / 2, list[0]!.x / 2, list[0]!.z! / 2, f({ x: 3 }), f({ x: i }), this.field.x / 2, this.made().x / 2, u.x / 2];`,
          members: `
  field: { x: float } = { x: 1 };
  made(): { x: float } {
    return { x: 3 };
  }`,
        },
        fraction_into_int: {
          run: `
let half: float = 2.5; let d: Dictionary<string, int> = { a: half }; let o: { a: int } = { a: half };
return [o.a, d['a']];`,
          status: 'warned',
          says: 'may have a fraction',
          gives: [2, 2],
        },
        variable_into_float: {
          run: `
let made = { x: 1 };
let w: { x: float } = made;
return w.x / 2;`,
        },
        undefined_value: {
          run: `
let d: { a: any } = { a: undefined };
return 'a' in d;`,
          status: 'refused',
          by: 'converter',
          says: '`undefined` is restricted',
        },
        order_with_numbers: {
          run: `
let d: any = { b: 1, '2': 2, a: 3, '1': 4 };
return d.keys();`,
          status: 'differs',
          gives: ['b', '2', 'a', '1'],
          doc: 'caveats: Number keys',
        },
      },
    },
    op_lit_shorthand: {
      name: 'Shorthand properties `{ a }`',
      cases: {
        places: {
          run: `
let a: int = 1; let name = 'n'; let str = 's'; let list = [1];
let d = { a, name, str, list, b: a };
a = 2; list.append(2);
return [d, this.pack(5), ((x: int) => ({ x }))(6)];`,
          members: `
  pack(size: int): { size: int; } {
    return { size };
  }`,
        },
        renamed_variable: {
          run: `
let r: any[] = [];
for (let i: int = 0; i < 1; i++) r.append({ i });
for (let i: int = 5; i < 6; i++) r.append({ i });
return r;`,
        },
        whole_into_float: {
          run: `
let x: int = 3; let o: { x: float } = { x }; let f = (o: { x: float }) => o.x / 2; let d: Record<string, float> = { x };
return [o.x / 2, f({ x }), d['x']! / 2];`,
        },
        without_a_type: {
          run: `
let x = 3; let o = { x };
return o.x / 2;`,
        },
      },
    },
    op_lit_computed_key: {
      name: 'Computed property names `{ [key]: 1 }`',
      test262: ['computed-property-names'],
      cases: {
        strings: {
          run: `
let key = 'a'; let n: int = 1;
let d = { [key]: 1, [key + 'b']: 2, [\`k\${n}\`]: 3, ['x']: 4, [this.name_of()]: 5 };
return [d, d['k1']];`,
          members: `
  name_of(): string {
    return 'made';
  }`,
        },
        order: {
          run: `
let d: Record<string, string> = { [this.t('k1')]: this.t('v1'), [this.t('k2')]: this.t('v2') };
return [d, this.log];`,
          members: `
  log: string[] = [];
  t(n: string): string {
    this.log.append(n);
    return n;
  }`,
        },
        repeated_key: {
          run: `
let a = 'k'; let b = 'k';
let d: Record<string, int> = { [a]: 1, x: 5, [b]: 2 };
return [d, d.keys()];`,
        },
        number: {
          run: `
let n: int = 2;
let d: Record<string, string> = { [n]: 'two' };
return d['2'];`,
        },
        whole_into_float: {
          run: `
let key = 'a'; let d: Record<string, float> = { [key]: 3 }; let o: { [k: string]: float } = { [key + 'b']: 5 };
return [d['a']! / 2, o['ab']! / 2];`,
        },
        number_key: {
          run: `
let n: int = 2; let d: Record<number, string> = { [n]: 'two', [n + 1]: 'three' };
return [d[2], d[3]];`,
        },
        key_of_any: {
          run: `
let n: any = 1; let none: any = null;
let d: any = { [n]: 'a', [none]: 'b' };
return ['1' in d, 'null' in d];`,
          status: 'differs',
          gives: [false, false],
          doc: 'caveats: Number keys',
        },
      },
    },
    op_lit_numeric_key: {
      name: 'Numeric property names `{ 1: a }`',
      note: 'The type of the dictionary decides whether a key is a number or a string.',
      cases: {
        typed: {
          run: `
let a: Record<number, string> = { 1: 'x', 20: 'y' }; let b: Record<string, string> = { 1: 'x' };
return [a[1], a[20], b['1'], b[1], a, b];`,
        },
        untyped: {
          run: `
let d = { 1: 'x', 0x10: 'y', 1_0: 'z', 1.5: 'f' };
return [d[1], d[16], d[10], d[1.5], d];`,
        },
        written_as_float: {
          run: `
let d: Record<number, string> = { 1e2: 'a', 1.0: 'b' };
return [d[100], d[1]];`,
        },
        order: {
          run: `
let d: Record<number, string> = { 3: 'c', 1: 'a', 2: 'b' };
return d.values();`,
          status: 'differs',
          gives: ['c', 'a', 'b'],
          doc: 'caveats: Number keys',
        },
        whole_into_float: {
          run: `
let d: Record<number, float> = { 1: 3 }; let o: { 1: float } = { 1: 5 };
return [d[1]! / 2, o[1] / 2];`,
        },
        json_number_as_key: {
          run: `
let d = JSON.parse_string('{"id": 1}') as { id: int }; let names: Dictionary<int, string> = { 1: 'one' }; let more: Record<number, string> = { 1: 'one' };
return [names[d.id] === 'one', more[d.id] === 'one'];`,
          js: false,
          expect: [true, true],
        },
      },
    },
    op_lit_method: {
      name: 'Methods in object literals `{ f() {} }`',
      note: 'Write `{ f: () => 1 }`.',
      cases: {
        method: {
          run: `
let o = { n: 2, twice(x: int) { return x * 2; } };
return o.twice(4);`,
          status: 'refused',
          by: 'converter',
          says: ONLY_KEY_VALUE,
        },
        async: {
          run: `
let o = { async later() { return 1; } };
return await o.later();`,
          async: true,
          status: 'refused',
          by: 'converter',
          says: ONLY_KEY_VALUE,
        },
        generator: {
          run: `
let o = { *items() { yield 1; } };
return 'items' in o;`,
          status: 'refused',
          by: 'converter',
          says: ONLY_KEY_VALUE,
        },
      },
    },
    op_lit_getter: {
      name: 'Getters in object literals `{ get a() {} }`',
      cases: {
        getter: {
          run: `
let o = { get a() { return 1; } };
return o.a;`,
          status: 'refused',
          by: 'converter',
          says: ONLY_KEY_VALUE,
        },
      },
    },
    op_lit_setter: {
      name: 'Setters in object literals `{ set a(x) {} }`',
      cases: {
        setter: {
          run: `
let o = { n: 1, set a(x: int) { this.n = x; } };
o.a = 5;
return o.n;`,
          status: 'refused',
          by: 'converter',
          says: ONLY_KEY_VALUE,
        },
      },
    },
    op_lit_proto: {
      name: '`__proto__` in object literals',
      cases: {
        sets_prototype: {
          run: `
let base = { a: 1 };
let o: any = { __proto__: base, b: 2 };
return ['a' in o, o['b'], o.keys()];`,
          status: 'refused',
          by: 'converter',
          says: 'means nothing in Godot: an object inherits only from its class.',
        },
        computed: {
          run: `
let o: any = { ['__proto__']: 1 };
return o.keys();`,
        },
      },
    },
  },
};
