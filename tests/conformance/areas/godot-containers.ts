import type { Area } from '../feature.ts';
import {
  godot,
  NO_TWIN,
  refused,
  fractionIntoInt,
  likeJavaScript,
} from './godot-shared.ts';
import { valueTypes } from './godot-value-types.ts';

const BOX = {
  U_gd_box: `
export class U_gd_box extends RefCounted {
  ints: int[] = [];
  floats: float[] = [];
  scores: Dictionary<string, float> = {};
  static total(list: float[]): float {
    let sum: float = 0;
    for (let x of list) sum += x / 2;
    return sum;
  }
  give(): float[] {
    return [1, 2];
  }
}`,
};
const USE_BOX = "import { U_gd_box } from './U_gd_box';";

export const godotContainers: Area = {
  title: 'GDScript: arrays, dictionaries and value types',
  section: 'godot',
  features: {
    gd_array: {
      name: '`Array`',
      note: "Godot's methods: `append`, `size()`, `has`, `find`, `sort_custom`, ... An array is shared, `duplicate()` copies it.",
      cases: {
        use: godot(
          [[1, 'a', [2]], 3, 'a', 2, true, -1],
          {
            run: "let a: Array<unknown> = [1, 'a', [2]];\nreturn [a, a.size(), a[1], (a[-1] as int[])[0], a.has('a'), a.find('b')];",
          },
          "var a = [1, 'a', [2]]\nreturn [a, a.size(), a[1], a[-1][0], a.has('a'), a.find('b')]",
        ),
        shared: godot(
          [[1, 2], [1], [[1, 9]], [[1]]],
          {
            run: 'let a: int[] = [1]; let b = a; let c = a.duplicate();\nb.append(2);\nlet deep: int[][] = [[1]]; let flat = deep.duplicate(); let full = deep.duplicate(true);\ndeep[0]!.append(9);\nreturn [a, c, flat, full];',
          },
          'var a = [1]\nvar b = a\nvar c = a.duplicate()\nb.append(2)\nvar deep = [[1]]\nvar flat = deep.duplicate()\nvar full = deep.duplicate(true)\ndeep[0].append(9)\nreturn [a, c, flat, full]',
        ),
        sort_and_functions: godot(
          [[3, 2, 1], [2, 4, 6], [2], 6, [1, 2, 3], ['a', 'b', 'c']],
          {
            run: "let l: int[] = [1, 3, 2]; let m: int[] = [1, 2, 3]; let s: string[] = ['c', 'a', 'b'];\nl.sort_custom((a, b) => a > b); s.sort();\nreturn [l, m.map((x) => x * 2), m.filter((x) => x % 2 === 0), m.reduce((sum, x) => sum + x, 0), m, s];",
          },
          "var l = [1, 3, 2]\nvar m = [1, 2, 3]\nvar s = ['c', 'a', 'b']\nl.sort_custom(func(a, b): return a > b)\ns.sort()\nreturn [l, m.map(func(x): return x * 2), m.filter(func(x): return x % 2 == 0), m.reduce(func(sum, x): return sum + x, 0), m, s]",
        ),
        empty: godot(
          [true, true, true],
          {
            run: 'let a: int[] = [];\nreturn [a.max() === null, a.is_empty(), a.min() === null];',
          },
          'var a = []\nreturn [a.max() == null, a.is_empty(), a.min() == null]',
        ),
        empty_reduce: {
          ...godot(
            3,
            {
              run: 'let a: int[] = [];\nreturn a.reduce((sum, x) => sum + x) + 3;',
            },
            { none: 'GDScript stops as well' },
          ),
          status: 'refused',
          by: 'typescript',
          says: "TS2531: Object is possibly 'null'.",
        },
        front_of_empty: {
          ...godot(
            null,
            { run: 'let a: int[] = [];\nreturn a.front();' },
            { none: 'GDScript reports it as well' },
          ),
          status: 'fails',
          says: 'empty array',
          why: '`front()`, `back()` and an index past the end report an error, where JavaScript gives `undefined`',
        },
        compared_by_content: godot(
          [true, false, true, -1],
          {
            run: 'let a: int[] = [1, 2]; let b: int[] = [1, 2]; let l: int[][] = [a];\nlet f: Array<unknown> = [1.5];\nreturn [gd.ops.eq(a, b), is_same(a, b), l.has(b), f.find(1)];',
          },
          'var a = [1, 2]\nvar b = [1, 2]\nvar l = [a]\nvar f = [1.5]\nreturn [a == b, is_same(a, b), l.has(b), f.find(1)]',
        ),
        whole_number_in_mixed_list: {
          ...godot(
            0.5,
            {
              run: 'let a: Array<number> = [0.5, 1]; let u = [0.5, 1];\nreturn u[1]! / 2;',
            },
            NO_TWIN.numbers,
          ),
        },
        size_divided: likeJavaScript(1.5, {
          run: 'let l: int[] = [1, 2, 3];\nreturn l.size() / 2;',
        }),
        whole_float_not_found: {
          ...godot(
            [true, 0],
            {
              run: 'let l: any[] = [5]; let f: float = 5;\nreturn [l.has(f), l.find(f)];',
            },
            NO_TWIN.numbers,
          ),
        },
      },
    },
    gd_typed_array: {
      name: 'Typed arrays: `Array[int]`',
      note: 'Write the type: `const list: int[] = [1, 2]`.',
      cases: {
        elements: godot(
          ['int', 'float', 'Object', '', true],
          {
            run: `
let i: int[] = [1]; let f: float[] = [1]; let n: Node[] = []; let u: Array<unknown> = [1];
let kind = (a: any): string => a.is_typed() ? type_string(a.get_typed_builtin()) : '';
return [kind(i), kind(f), kind(n), kind(u), str(n.get_typed_class_name()) === 'Node'];`,
          },
          "var i: Array[int] = [1]\nvar f: Array[float] = [1]\nvar n: Array[Node] = []\nvar u = [1]\nvar kind = func(a): return type_string(a.get_typed_builtin()) if a.is_typed() else ''\nreturn [kind.call(i), kind.call(f), kind.call(n), kind.call(u), str(n.get_typed_class_name()) == 'Node']",
        ),
        own_class_and_enum: godot(
          [true, 'int'],
          {
            run: `
let list: $C.Part[] = [new $C.Part()]; let states: $C.State[] = [$C.State.A];
return [list.get_typed_script() !== null, type_string(states.get_typed_builtin())];`,
            namespace:
              '  export class Part extends RefCounted {}\n  export enum State {\n    A,\n  }',
          },
          'var list: Array[Part] = [Part.new()]\nvar states: Array[State] = [State.A]\nreturn [list.get_typed_script() != null, type_string(states.get_typed_builtin())]',
          'class Part extends RefCounted:\n  pass\nenum State {A}',
        ),
        whole_numbers_in_floats: godot(
          [0.5, 1, 1.5, 2.5],
          {
            run: 'let f: float[] = [1, 2]; let n: int = 3;\nf.append(n);\nf.insert(0, 5);\nreturn [f[1]! / 2, f[2]! / 2, f[3]! / 2, f[0]! / 2];',
          },
          'var f: Array[float] = [1, 2]\nvar n = 3\nf.append(n)\nf.insert(0, 5)\nreturn [f[1] / 2, f[2] / 2, f[3] / 2, f[0] / 2]',
        ),
        between_scripts: godot(
          [1.5, [1, 2], 'float', 0.5, true],
          {
            run: `
let b = new U_gd_box(); let own: int[] = [1, 2]; let own_f: float[] = [1, 2];
b.ints = own;
b.floats = b.give();
own.append(3); b.ints.erase(3);
return [U_gd_box.total(own_f), own, type_string(b.floats.get_typed_builtin()), b.floats[0]! / 2, is_same(b.ints, own)];`,
            top: USE_BOX,
            files: BOX,
          },
          NO_TWIN.files,
        ),
        literal_as_argument: godot(
          [1.5, 1.5],
          {
            run: 'let n: int = 1;\nreturn [U_gd_box.total([1, 2]), U_gd_box.total([n, 2])];',
            top: USE_BOX,
            files: BOX,
          },
          NO_TWIN.files,
        ),
        nested: godot(
          [[[1, 2], [3]], 3],
          {
            run: 'let grid: int[][] = [[1, 2], [3]];\nreturn [grid, grid[1]![0]];',
          },
          'var grid: Array[Array] = [[1, 2], [3]]\nreturn [grid, grid[1][0]]',
        ),
        nested_floats: godot(
          0.5,
          {
            run: 'let grid: float[][] = [[1, 2], [3]];\nreturn grid[0]![0]! / 2;',
          },
          NO_TWIN.numbers,
        ),
        parsed_json: godot(
          [
            [1, 2],
            ['int', 'int'],
          ],
          {
            run: "let list: int[] = [];\nlist.assign(JSON.parse_string('[1, 2]') as any);\nreturn [list, list.map((x: any) => type_string(gd.typeof(x)))];",
          },
          "var list: Array[int] = []\nlist.assign(JSON.parse_string('[1, 2]'))\nreturn [list, list.map(func(x): return type_string(typeof(x)))]",
        ),
        assign_converts_class: godot(
          [2, 'Node'],
          {
            run: 'let a: Node2D[] = [];\na.resize(2);\nlet b: Node[] = [];\nb.assign(a);\nreturn [b.size(), str(b.get_typed_class_name())];',
          },
          'var a: Array[Node2D] = []\na.resize(2)\nvar b: Array[Node] = []\nb.assign(a)\nreturn [b.size(), str(b.get_typed_class_name())]',
        ),
        list_of_subclass: refused('godot', 'Array[Node2D]', {
          run: 'let a: Node2D[] = [];\nlet b: Node[] = a;\nreturn b.size();',
        }),
        list_of_names: godot(
          ['a', 'b'],
          {
            base: 'Node',
            run: "this.add_to_group('a');\nlet groups: string[] = this.get_groups();\ngroups.append('b');\nreturn groups;",
          },
          "add_to_group('a')\nvar groups: Array[String] = Array(get_groups(), TYPE_STRING, '', null)\ngroups.append('b')\nreturn groups",
        ),
        list_given_as_names: godot(
          1,
          {
            run: "let names: string[] = ['a'];\nlet s = new Skeleton3D();\ns.physical_bones_start_simulation(names);\ns.free();\nreturn names.size();",
          },
          "var names: Array[String] = ['a']\nvar s = Skeleton3D.new()\ns.physical_bones_start_simulation(Array(names, TYPE_STRING_NAME, '', null))\ns.free()\nreturn names.size()",
        ),
        list_of_names_as_argument: refused(
          'typescript',
          "'String[]' is not assignable to parameter of type 'string[]'",
          {
            run: "let names: StringName[] = ['a'];\nnew Skeleton3D().physical_bones_start_simulation(names);\nreturn 1;",
          },
        ),
        list_of_string_names: godot(
          ['a'],
          {
            base: 'Node',
            run: "this.add_to_group('a');\nlet groups: StringName[] = this.get_groups();\nreturn groups;",
          },
          "add_to_group('a')\nvar groups: Array[StringName] = get_groups()\nreturn groups",
        ),
        fraction_into_int: fractionIntoInt([1.5, 1.5], [1, 1], {
          run: 'let l: int[] = []; let f: float = 1.5;\nl.append(f);\nlet m: int[] = [f];\nreturn [l[0], m[0]];',
        }),
      },
    },
    gd_packed_array: {
      name: 'Packed arrays',
      cases: {
        kinds: godot(
          [[1, 2], [0.5], ['a'], 255, 2],
          {
            run: `
let i = PackedInt32Array([1, 2]); let f = PackedFloat32Array([0.5]); let s = PackedStringArray(['a']);
let b = PackedByteArray([255]); let v = PackedVector2Array([Vector2.ONE, Vector2(1, 2)]);
return [i, f, s, b[0], v[1]!.y];`,
          },
          "var i = PackedInt32Array([1, 2])\nvar f = PackedFloat32Array([0.5])\nvar s = PackedStringArray(['a'])\nvar b = PackedByteArray([255])\nvar v = PackedVector2Array([Vector2.ONE, Vector2(1, 2)])\nreturn [i, f, s, b[0], v[1].y]",
        ),
        field_and_reference: godot(
          [
            [1, 2, 3],
            [1, 2, 3],
          ],
          {
            run: 'this.list.append(1);\nthis.list.append(2);\nlet same = this.list;\nsame.append(3);\nreturn [this.list, same];',
            members: '  list: PackedInt64Array = PackedInt64Array();',
          },
          'list.append(1)\nlist.append(2)\nvar same = list\nsame.append(3)\nreturn [list, same]',
          'var list: PackedInt64Array',
        ),
        whole_numbers: godot(
          [0.5, 1.5],
          {
            run: 'let n: int = 3; let f = PackedFloat64Array([1]);\nf.append(n);\nreturn [f[0]! / 2, f[1]! / 2];',
          },
          'var n = 3\nvar f = PackedFloat64Array([1])\nf.append(n)\nreturn [f[0] / 2, f[1] / 2]',
        ),
        limits: godot(
          [0, 255, -2147483648, 0.10000000149011612],
          {
            run: 'let b = PackedByteArray([256, -1]); let i = PackedInt32Array([2147483648]); let f = PackedFloat32Array([0.1]);\nreturn [b[0], b[1], i[0], f[0]];',
          },
          'var b = PackedByteArray([256, -1])\nvar i = PackedInt32Array([2147483648])\nvar f = PackedFloat32Array([0.1])\nreturn [b[0], b[1], i[0], f[0]]',
        ),
        to_array: godot(
          [[3, 4], true, [0.5, 1]],
          {
            run: 'let a: int[] = Array(PackedInt32Array([3, 4])); let f: float[] = Array(PackedFloat32Array([1, 2]));\nreturn [a, a.is_typed(), f.map((x) => x / 2)];',
          },
          'var a: Array[int] = []\na.assign(PackedInt32Array([3, 4]))\nvar f: Array[float] = []\nf.assign(PackedFloat32Array([1, 2]))\nreturn [a, a.is_typed(), f.map(func(x): return x / 2)]',
        ),
        loop: godot(
          ['a', 'b'],
          {
            run: "let r: string[] = [];\nfor (let s of 'a,b'.split(',')) r.append(s);\nreturn r;",
          },
          "var r = []\nfor s in 'a,b'.split(','): r.append(s)\nreturn r",
        ),
        divided: likeJavaScript(2.5, {
          run: 'let l = PackedInt32Array([5]);\nreturn l[0]! / 2;',
        }),
        fraction_into_int: fractionIntoInt(1.5, 1, {
          run: 'let l = PackedInt32Array([1.5]);\nreturn l[0];',
        }),
        through_a_parameter_and_getter: godot(
          [3, 3],
          {
            run: 'this.add(this.inner);\nthis.l.append(3);\nreturn [this.inner.size(), this.l.size()];',
            members:
              '  inner: PackedInt32Array = PackedInt32Array([1]);\n  get l(): PackedInt32Array {\n    return this.inner;\n  }\n  add(l: PackedInt32Array): void {\n    l.append(2);\n  }',
          },
          'add(inner)\nl.append(3)\nreturn [inner.size(), l.size()]',
          'var inner = PackedInt32Array([1])\nvar l:\n  get: return inner\nfunc add(p):\n  p.append(2)',
        ),
      },
    },
    gd_dictionary: {
      name: '`Dictionary`',
      note: 'Write and read keys as `d["key"]`. A missing key reads as `null`.',
      cases: {
        literal: godot(
          [5, 'A value', [1, 2], null, 3],
          {
            run: "let d: Dictionary = { a: 5, 'A key': 'A value', list: [1, 2] };\nreturn [d['a'], d['A key'], d['list'], d['none'], d.size()];",
          },
          "var d = {'a': 5, 'A key': 'A value', 'list': [1, 2]}\nreturn [d['a'], d['A key'], d['list'], d.get('none'), d.size()]",
        ),
        add_and_erase: godot(
          [14, 'x', false, true, true, false],
          {
            run: "let d: Dictionary = {};\nd['waiting'] = 14;\nd[4] = 'x';\nlet r: unknown[] = [d['waiting'], d[4]];\nlet gone = d.erase(4);\nr.append(d.has(4));\nr.append(d.has('waiting'));\nr.append(gone);\nr.append(d.erase('none'));\nreturn r;",
          },
          "var d = {}\nd['waiting'] = 14\nd[4] = 'x'\nvar r = [d['waiting'], d[4]]\nvar gone = d.erase(4)\nr.append(d.has(4))\nr.append(d.has('waiting'))\nr.append(gone)\nr.append(d.erase('none'))\nreturn r",
        ),
        iterate: godot(
          [
            ['b', 'a', '10', '2'],
            [1, 2, 3, 4],
          ],
          {
            run: "let d: Record<string, int> = { b: 1, a: 2 };\nd['10'] = 3; d['2'] = 4;\nlet k: string[] = []; let v: int[] = [];\nfor (let key of d.keys()) { k.append(key); v.append(d[key]!); }\nreturn [k, v];",
          },
          "var d = {'b': 1, 'a': 2}\nd['10'] = 3\nd['2'] = 4\nvar k = []\nvar v = []\nfor key in d:\n  k.append(key)\n  v.append(d[key])\nreturn [k, v]",
        ),
        iterate_directly: refused('typescript', 'Symbol.iterator', {
          run: 'let d: Dictionary = { a: 1 };\nfor (let k of d) print(k);\nreturn 1;',
        }),
        shared_and_copied: godot(
          [2, 1, 9, 1],
          {
            run: "let d: Dictionary = { a: 1, l: [1] }; let e = d; let c = d.duplicate(); let deep = d.duplicate(true);\ne['a'] = 2; (d['l'] as int[])[0] = 9;\nreturn [d['a'], c['a'], (c['l'] as int[])[0], (deep['l'] as int[])[0]];",
          },
          "var d = {'a': 1, 'l': [1]}\nvar e = d\nvar c = d.duplicate()\nvar deep = d.duplicate(true)\ne['a'] = 2\nd['l'][0] = 9\nreturn [d['a'], c['a'], c['l'][0], deep['l'][0]]",
        ),
        merge: godot(
          [
            { a: 1, b: 2 },
            { a: 9, b: 2 },
          ],
          {
            run: 'let d: Dictionary = { a: 1 }; let e: Dictionary = { a: 9, b: 2 };\nlet m = d.merged(e); let o = d.merged(e, true);\nreturn [m, o];',
          },
          "var d = {'a': 1}\nvar e = {'a': 9, 'b': 2}\nreturn [d.merged(e), d.merged(e, true)]",
        ),
        whole_numbers: {
          ...godot(
            [2.5, 2.5],
            {
              run: "let r: Record<string, float> = { hp: 5 }; let d = { hp: 5 };\nreturn [r['hp']! / 2, d.hp / 2];",
            },
            NO_TWIN.numbers,
          ),
        },
        int_and_float_keys: godot(
          [2, 'i', 'f'],
          {
            run: "let d: Dictionary = {};\nd[1] = 'i';\nd[1.5 - 0.5] = 'f';\nreturn [d.size(), d.get(1), d.get(1.5 - 0.5)];",
          },
          "var d = {}\nd[1] = 'i'\nd[1.0] = 'f'\nreturn [d.size(), d.get(1), d.get(1.0)]",
        ),
        written_with_a_dot: {
          ...godot(
            ['a', 'b'],
            {
              run: "let d: Record<string, int> = {};\nd.b = 1;\nd['a'] = 2;\nlet keys = d.keys();\nkeys.sort();\nreturn keys;",
            },
            "var d = {}\nd['b'] = 1\nd['a'] = 2\nvar keys = d.keys()\nkeys.sort()\nreturn keys",
          ),
        },
      },
    },
    gd_typed_dictionary: {
      name: 'Typed dictionaries: `Dictionary[String, int]`',
      note: '`Dictionary<string, int>`. Other keys than text and numbers need `gd.dict`.',
      cases: {
        types: godot(
          ['String', 'int', 'Vector2i', 'Object'],
          {
            run: `
let a: Dictionary<string, int> = { x: 1 };
let b: Dictionary<Vector2i, Node> = Dictionary<Vector2i, Node>();
return [a.get_typed_key_builtin(), a.get_typed_value_builtin(), b.get_typed_key_builtin(), b.get_typed_value_builtin()].map((t: int) => type_string(t));`,
          },
          "var a: Dictionary[String, int] = {'x': 1}\nvar b: Dictionary[Vector2i, Node] = {}\nreturn [a.get_typed_key_builtin(), a.get_typed_value_builtin(), b.get_typed_key_builtin(), b.get_typed_value_builtin()].map(func(t): return type_string(t))",
        ),
        float_values: godot(
          [0.5, 1.5, 2.5],
          {
            run: "let d: Dictionary<string, float> = { a: 1 }; let n: int = 3;\nd['b'] = n;\nd.c = 5;\nreturn [d['a']! / 2, d['b']! / 2, d['c']! / 2];",
          },
          "var d: Dictionary[String, float] = {'a': 1}\nvar n = 3\nd['b'] = n\nd.c = 5\nreturn [d['a'] / 2, d['b'] / 2, d['c'] / 2]",
        ),
        int_keys: godot(
          ['ten', ['int'], 'ten'],
          {
            run: "let d: Dictionary<int, string> = { 10: 'ten' }; let k: int = 10;\nreturn [d[10], d.keys().map((x: any) => type_string(gd.typeof(x))), d[k]];",
          },
          "var d: Dictionary[int, String] = {10: 'ten'}\nvar k = 10\nreturn [d[10], d.keys().map(func(x): return type_string(typeof(x))), d[k]]",
        ),
        enum_keys: godot(
          [3, 1],
          {
            run: 'let d = gd.dict<$C.State, int>([[$C.State.B, 3]]);\nreturn [d.get($C.State.B), d.keys()[0]];',
            namespace: '  export enum State {\n    A,\n    B,\n  }',
          },
          'var d: Dictionary[State, int] = {State.B: 3}\nreturn [d.get(State.B), d.keys()[0]]',
          'enum State {A, B}',
        ),
        vector_and_object_keys: godot(
          ['down', 5, null, 1],
          {
            run: "let d: Dictionary<Vector2i, string> = gd.dict([[Vector2i.DOWN, 'down']]);\nlet o: Dictionary<RefCounted, int> = gd.dict([]);\no.set(this, 5);\nreturn [d.get(Vector2i(0, 1)), o.get(this), d.get(Vector2i.UP), o.size()];",
          },
          "var d: Dictionary[Vector2i, String] = {Vector2i.DOWN: 'down'}\nvar o: Dictionary[RefCounted, int] = {}\no.set(self, 5)\nreturn [d.get(Vector2i(0, 1)), o.get(self), d.get(Vector2i.UP), o.size()]",
        ),
        between_scripts: godot(
          [2.5, true, 'float', 1.5],
          {
            run: `
let b = new U_gd_box(); let own: Dictionary<string, float> = { a: 5 };
b.scores = own;
b.scores['n'] = 3;
return [b.scores['a']! / 2, is_same(b.scores, own), type_string(own.get_typed_value_builtin()), own['n']! / 2];`,
            top: USE_BOX,
            files: BOX,
          },
          NO_TWIN.files,
        ),
        parsed_json: godot(
          [2.5, 'int', 5],
          {
            run: "let f: Dictionary<string, float> = {}; let i: Dictionary<string, int> = {};\nlet data = JSON.parse_string('{\"a\": 5}') as Dictionary;\nf.assign(data); i.assign(data);\nreturn [f['a']! / 2, type_string(gd.typeof(i['a']!)), i['a']];",
          },
          "var f: Dictionary[String, float] = {}\nvar i: Dictionary[String, int] = {}\nvar data = JSON.parse_string('{\"a\": 5}')\nf.assign(data)\ni.assign(data)\nreturn [f['a'] / 2, type_string(typeof(i['a'])), i['a']]",
        ),
        array_values: godot(
          [0.5, 'Array'],
          {
            run: "let d: Dictionary<string, float[]> = { a: [1, 2] };\nreturn [d['a']![0]! / 2, type_string(d.get_typed_value_builtin())];",
          },
          NO_TWIN.numbers,
        ),
        nested: godot(
          2.5,
          {
            run: "let d: Dictionary<string, Dictionary<string, float>> = { a: { b: 5 } };\nreturn d['a']!['b']! / 2;",
          },
          NO_TWIN.numbers,
        ),
        default_value: godot(
          [2.5, 3.5],
          {
            run: "let d: Dictionary<string, float> = {};\nreturn [d.get('a', 5) / 2, d.get_or_add('b', 7) / 2];",
          },
          NO_TWIN.numbers,
        ),
        fraction_into_int: fractionIntoInt(1.5, 1, {
          run: "let d: Dictionary<string, int> = {}; let f: float = 1.5;\nd['a'] = f;\nreturn d['a'];",
        }),
      },
    },
    ...valueTypes,
  },
};
