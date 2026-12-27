import type { Area } from '../feature.ts';
import {
  godot,
  NO_TWIN,
  refused,
  SOURCE,
  fractionIntoInt,
  likeJavaScript,
} from './godot-shared.ts';

export const godotHelpers: Area = {
  title: 'The `gd` helpers',
  section: 'godot',
  features: {
    gd_getset: {
      name: '`gd.getset`: properties with a default value or with `get = f, set = g`',
      note: 'To change it in a subclass, override the function: `gd.getset({ get: this.get_n, set: null })`.',
      cases: {
        inline: godot(
          [10, 0, 50, 5],
          {
            run: 'let first = this.hp;\nthis.hp = -5;\nlet low = this.hp;\nthis.hp = 50;\nthis.hp -= 45;\nreturn [first, low, 50, this.hp];',
            members: `
  hp: int = gd.getset({
    value: 10,
    get: () => this.hp,
    set: (v) => {
      this.hp = maxi(v, 0);
    },
  });`,
          },
          'var first = hp\nhp = -5\nvar low = hp\nhp = 50\nhp -= 45\nreturn [first, low, 50, hp]',
          'var hp: int = 10:\n  get: return hp\n  set(v): hp = maxi(v, 0)',
        ),
        only_getter: godot(
          [6, 8],
          {
            run: 'let a = this.n;\nthis.n = 4;\nreturn [a, this.n];',
            members:
              '  n: int = gd.getset({ value: 3, get: () => { return this.n * 2; }, set: null });',
          },
          'var a = n\nn = 4\nreturn [a, n]',
          'var n: int = 3:\n  get: return n * 2',
        ),
        not_called_for_the_first_value: godot(
          [5, 0, 1],
          {
            run: 'let sets = this.sets;\nlet first = this.n;\nthis.n = 6;\nreturn [first, sets, this.sets];',
            members:
              '  sets: int = 0;\n  n: int = gd.getset({\n    value: 5,\n    get: null,\n    set: (v) => {\n      this.sets += 1;\n      this.n = v;\n    },\n  });',
          },
          'var before = sets\nvar first = n\nn = 6\nreturn [first, before, sets]',
          'var sets = 0\nvar n: int = 5:\n  set(v):\n    sets += 1\n    n = v',
        ),
        functions: godot(
          [15, 21],
          {
            run: 'let a = this.n;\nthis.n = 7;\nreturn [a, this.n];',
            members: `
  n: int = gd.getset({ value: 5, get: this.get_n, set: this.set_n });
  get_n(): int {
    return this.n * 3;
  }
  set_n(v: int): void {
    this.n = v;
  }`,
          },
          'var a = n\nn = 7\nreturn [a, n]',
          'var n: int = 5: get = get_n, set = set_n\nfunc get_n(): return n * 3\nfunc set_n(v): n = v',
        ),
        overridden_in_child: godot(
          ['base', 'child'],
          {
            run: 'return [new $C.Base().title, new $C.Child().title];',
            namespace: `
  export class Base extends RefCounted {
    title: string = gd.getset({ get: this.get_title, set: null });
    get_title(): string {
      return 'base';
    }
  }
  export class Child extends Base {
    get_title(): string {
      return 'child';
    }
  }`,
          },
          'return [Base.new().title, Child.new().title]',
          "class Base:\n  var title: String: get = get_title\n  func get_title(): return 'base'\nclass Child extends Base:\n  func get_title(): return 'child'",
        ),
        whole_numbers: godot(
          [1.5, 2.5, 3.5],
          {
            run: 'let a = this.f / 2;\nthis.f = 5;\nlet b = this.f / 2;\nlet n: int = 7;\nthis.f = n;\nreturn [a, b, this.f / 2];',
            members:
              '  f: float = gd.getset({ value: 3, get: null, set: (v) => { this.f = v; } });',
          },
          'var a = f / 2\nf = 5\nvar b = f / 2\nvar n = 7\nf = n\nreturn [a, b, f / 2]',
          'var f: float = 3:\n  set(v): f = v',
        ),
        value_type_member: godot(
          [5, 1],
          {
            run: 'this.pos.x = 5;\nreturn [this.pos.x, this.sets];',
            members:
              '  sets: int = 0;\n  pos: Vector2 = gd.getset({ value: Vector2.ZERO, get: null, set: (v) => { this.sets += 1; this.pos = v; } });',
          },
          'pos.x = 5\nreturn [pos.x, sets]',
          'var sets = 0\nvar pos: Vector2 = Vector2.ZERO:\n  set(v):\n    sets += 1\n    pos = v',
        ),
        fraction_into_int: fractionIntoInt(2.5, 2, {
          run: 'this.n = 2.5;\nreturn this.n;',
          members:
            '  n: int = gd.getset({ value: 1, get: null, set: (v) => { this.n = v; } });',
        }),
        array: godot(
          [[1], 0],
          {
            run: 'this.l.append(1);\nreturn [this.l, this.sets];',
            members:
              '  sets: int = 0;\n  l: int[] = gd.getset({ value: [], get: null, set: (v) => { this.sets += 1; this.l = v; } });',
          },
          'l.append(1)\nreturn [l, sets]',
          'var sets = 0\nvar l: Array[int] = []:\n  set(v):\n    sets += 1\n    l = v',
        ),
      },
    },
    gd_dict: {
      name: '`gd.dict`',
      note: 'For keys that are no text. Compute a key into a variable first.',
      cases: {
        keys: godot(
          ['v', 'n', 's', 4],
          {
            run: `
let v = Vector2.DOWN; let n: int = 7; let s = StringName('sn');
let d = gd.dict([[v, 'v'], [n, 'n'], [s, 's'], ['text', 1]]);
return [d.get(Vector2(0, 1)), d.get(7), d.get('sn'), d.size()];`,
          },
          "var v = Vector2.DOWN\nvar n = 7\nvar s = &'sn'\nvar d = {v: 'v', n: 'n', s: 's', 'text': 1}\nreturn [d.get(Vector2(0, 1)), d.get(7), d.get('sn'), d.size()]",
        ),
        typed: godot(
          ['Vector2', 'int', 'float', 0.5],
          {
            run: `
let d = gd.dict<Vector2, int>([[Vector2.ZERO, 1]]);
let e: Dictionary<string, float> = gd.dict([['a', 1]]);
return [type_string(d.get_typed_key_builtin()), type_string(d.get_typed_value_builtin()), type_string(gd.typeof(e.get('a'))), e['a']! / 2];`,
          },
          "var d: Dictionary[Vector2, int] = {Vector2.ZERO: 1}\nvar e: Dictionary[String, float] = {'a': 1}\nreturn [type_string(d.get_typed_key_builtin()), type_string(d.get_typed_value_builtin()), type_string(typeof(e.get('a'))), e['a'] / 2]",
        ),
        empty: godot(
          [0, 'Object'],
          {
            run: 'let d: Dictionary<Node, int> = gd.dict([]);\nreturn [d.size(), type_string(d.get_typed_key_builtin())];',
          },
          'var d: Dictionary[Node, int] = {}\nreturn [d.size(), type_string(d.get_typed_key_builtin())]',
        ),
        order_of_values: godot(
          [
            ['a', 'b'],
            [1, 2],
          ],
          {
            run: "let d = gd.dict([['a', this.note('a', 1)], ['b', this.note('b', 2)]]);\nreturn [this.log, d.values()];",
            members:
              '  log: string[] = [];\n  note(s: string, n: int): int {\n    this.log.append(s);\n    return n;\n  }',
          },
          "var d = {'a': note('a', 1), 'b': note('b', 2)}\nreturn [log, d.values()]",
          'var log = []\nfunc note(s, n):\n  log.append(s)\n  return n',
        ),
        whole_number_in_typed_argument: godot(
          [1.5, 2.5],
          {
            run: "this.d = gd.dict([['a', 3]]);\nreturn [this.d['a']! / 2, this.half(gd.dict([['a', 5]]))];",
            members:
              "  d: Dictionary<string, float> = {};\n  half(d: Dictionary<string, float>): float {\n    return d['a']! / 2;\n  }",
          },
          "d = {'a': 3}\nreturn [d['a'] / 2, half({'a': 5})]",
          "var d: Dictionary[String, float] = {}\nfunc half(e: Dictionary[String, float]):\n  return e['a'] / 2",
        ),
        whole_number_in_untyped: {
          ...godot(
            1.5,
            {
              run: "let d = gd.dict([['a', 3]]);\nreturn (d['a'] as float) / 2;",
            },
            NO_TWIN.numbers,
          ),
        },
        computed_key: refused('converter', 'key', {
          run: "let n: int = 1;\nreturn gd.dict([[n + 1, 'x']]);",
        }),
      },
    },
    gd_ops: {
      name: '`gd.ops` with numbers',
      note: 'Plain operators do the same. `gd.ops` is for vectors, colors, transforms and arrays.',
      cases: {
        arithmetic: godot(
          [7, 3, 10, 2.5, 1, 5, -5],
          {
            run: 'let a: int = 5; let b: int = 2;\nreturn [gd.ops.add(a, b), gd.ops.sub(a, b), gd.ops.mul(a, b), gd.ops.div(a, 2.0), gd.ops.rem(a, b), gd.ops.plus(a), gd.ops.minus(a)];',
          },
          'var a = 5\nvar b = 2\nreturn [a + b, a - b, a * b, a / 2.0, a % b, +a, -a]',
        ),
        comparison: godot(
          [false, true, false, false, true, true],
          {
            run: 'let a: int = 1; let b: int = 2;\nreturn [gd.ops.eq(a, b), gd.ops.ne(a, b), gd.ops.gt(a, b), gd.ops.gte(a, b), gd.ops.lt(a, b), gd.ops.lte(a, b)];',
          },
          'var a = 1\nvar b = 2\nreturn [a == b, a != b, a > b, a >= b, a < b, a <= b]',
        ),
        division_of_ints: {
          ...godot(
            2.5,
            { run: 'let a: int = 5;\nreturn gd.ops.div(a, 2);' },
            NO_TWIN.numbers,
          ),
          status: 'differs',
          gives: 2,
          doc: 'caveats: Integer division',
        },
        booleans: refused('typescript', 'No overload matches this call', {
          run: 'let a: boolean = true; let b: boolean = false;\nreturn gd.ops.eq(a, b);',
        }),
      },
    },
    gd_or_null: {
      name: '`gd.orNull`',
      note: 'Passes a value that may be `undefined` as `null`.',
      cases: {
        field_and_argument: godot(
          [true, null, 5, 9],
          {
            run: 'let unset = this.move(gd.orNull(this.speed));\nthis.speed = 9;\nreturn [gd.orNull(this.o) === null, unset, this.move(), this.move(gd.orNull(this.speed))];',
            members: `
  o?: RefCounted;
  speed?: float;
  move(speed: float | null = 5): unknown {
    return speed;
  }`,
          },
          NO_TWIN.helper,
        ),
        missing_key: godot(
          [true, 1],
          {
            run: "let d: Dictionary<string, int> = { a: 1 };\nreturn [gd.orNull(d['b']) === null, gd.orNull(d['a'])];",
          },
          NO_TWIN.helper,
        ),
        falsy_values: godot(
          [0, '', false],
          {
            run: "let n: int | undefined = 0; let s: string | undefined = ''; let b: boolean | undefined = false;\nreturn [gd.orNull(n), gd.orNull(s), gd.orNull(b)];",
          },
          NO_TWIN.helper,
        ),
      },
    },
    gd_typeof: {
      name: '`gd.typeof`',
      note: 'Gives a `Variant.Type`, not a text as `typeof` does.',
      cases: {
        kinds: godot(
          [1, 2, 3, 4, 28, 27, 25, 24, 0],
          {
            run: "let none: unknown = null;\nreturn [true, 1, 1.5, 'x', [], {}, this.run, this, none].map((x: any) => gd.typeof(x));",
          },
          "return [true, 1, 1.5, 'x', [], {}, run, self, null].map(func(x): return typeof(x))",
        ),
        compared: godot(
          [true, 'int', false],
          {
            run: 'let x: unknown = 5; let f: float = 5;\nreturn [gd.typeof(x) === Variant.Type.TYPE_INT, type_string(gd.typeof(x)), gd.typeof(f) === gd.typeof(x)];',
          },
          'var x = 5\nvar f: float = 5\nreturn [typeof(x) == TYPE_INT, type_string(typeof(x)), typeof(f) == typeof(x)]',
        ),
        freed_and_null_object: godot(
          [0, 24],
          {
            run: 'let n: Node | null = null; let o: Node | null = new Node();\nlet a = gd.typeof(n as unknown);\no.free();\nreturn [a, gd.typeof(o)];',
          },
          'var n = null\nvar o = Node.new()\nvar a = typeof(n)\no.free()\nreturn [a, typeof(o)]',
        ),
      },
    },
    gd_any_arity: {
      name: '`gd.AnyArity`',
      note: 'For a callback that may take fewer arguments than it gets.',
      cases: {
        fewer: godot(
          [0, 5, [5, 'x']],
          {
            run: 'return [this.fire(() => 0), this.fire((n) => n), this.fire((n, s) => [n, s])];',
            members: `
  fire(handler: gd.AnyArity<(n: int, s: string) => unknown>): unknown {
    let f = handler as Callable;
    switch (f.get_argument_count()) {
      case 0:
        return f.call();
      case 1:
        return f.call(5);
      default:
        return f.call(5, 'x');
    }
  }`,
          },
          'return [fire(func(): return 0), fire(func(n): return n), fire(func(n, s): return [n, s])]',
          "func fire(f):\n  match f.get_argument_count():\n    0: return f.call()\n    1: return f.call(5)\n    _: return f.call(5, 'x')",
        ),
      },
    },
    gd_eval: {
      name: '`gd.eval`',
      note: 'GDScript as it is. TypeScript can not check it, or see the variables it declares.',
      cases: {
        expression: godot(
          [8, 9, '3'],
          {
            run: "gd.eval('var q = 4');\nlet z = gd.eval<int>('q * 2');\nreturn [z, gd.eval<int>('q if false else 8') + 1, str(gd.eval<int>('1 + 2'))];",
          },
          'var q = 4\nvar z = q * 2\nreturn [z, (q if false else 8) + 1, str(1 + 2)]',
        ),
        block: godot(
          33,
          {
            run: 'let r: int = 0;\ngd.eval(`\nfor i in 3:\n  if i > 0:\n    r += i\n  r += 10\n`);\nreturn r;',
          },
          'var r = 0\nfor i in 3:\n  if i > 0:\n    r += i\n  r += 10\nreturn r',
        ),
        lambda: godot(
          6,
          {
            run: 'const twice = gd.eval<(x: int) => int>(`func (x: int):\n  return x * 2\n`);\nreturn twice(3);',
          },
          'var twice = func(x: int):\n  return x * 2\nreturn twice.call(3)',
        ),
        comments: godot(
          [5, 4],
          {
            run: "// @gd.eval: var special := 4\nreturn [this.get('added'), gd.eval<int>('special')];",
            members: '  // @gd.eval: var added := 5\n  a: int = 1;',
          },
          "var special := 4\nreturn [get('added'), special]",
          'var added := 5',
        ),
        whole_number: {
          ...godot(
            2.5,
            {
              run: "let f: float = 5; let x = gd.eval<float>('5');\nreturn x / 2;",
            },
            NO_TWIN.numbers,
          ),
        },
      },
    },
    gd_casts: {
      name: '`int()`, `float()`, `bool()`, `String()`',
      cases: {
        convert: godot(
          [3, -3, 5, 1.5, 0.5, true, false, 'x', '5'],
          {
            run: "return [int(3.9), int(-3.9), int('5'), float('1.5'), float(1) / 2, bool(2), bool(0), String('x'), String(5)];",
          },
          "return [int(3.9), int(-3.9), int('5'), float('1.5'), float(1) / 2, bool(2), bool(0), String('x'), str(5)]",
        ),
        from_any: godot(
          [3, 1.5, '3', true, 2.5],
          {
            run: "let a: any = 3.9; let b: any = 3; let j = JSON.parse_string('5') as any; let i: int = int(j);\nreturn [int(a), float(b) / 2, String(b), bool(b), float(i) / 2];",
          },
          "var a = 3.9\nvar b = 3\nvar j = JSON.parse_string('5')\nvar i: int = int(j)\nreturn [int(a), float(b) / 2, str(b), bool(b), float(i) / 2]",
        ),
        text_that_is_no_number: godot(
          [12, 0, 0],
          { run: "return [int('12abc'), int('abc'), float('')];" },
          "return [int('12abc'), int('abc'), float('')]",
        ),
        whole_float_to_text: godot(
          ['3', 'null', '1.5'],
          {
            run: 'let f: float = 3; let n: unknown = null;\nreturn [String(f), String(n), String(1.5)];',
          },
          'return ["3", "null", "1.5"]',
        ),
        null_to_int: {
          ...godot(
            0,
            { run: 'let n: any = null;\nreturn int(n);' },
            { none: 'GDScript stops as well' },
          ),
          status: 'fails',
          says: 'int',
          why: 'casting `null` to a number stops the function',
        },
        int_divided: likeJavaScript(1.5, {
          run: 'let a: float = 3.2;\nreturn int(a) / 2;',
        }),
      },
    },
    gd_ts_only: {
      name: '`TSOnly`',
      note: 'Keeps a type out of the `.gd`.',
      cases: {
        dropped: godot(
          [true, 'text'],
          {
            run: `this.v = 'text' as any;\nreturn [${SOURCE}.contains('var v = ' + '1'), this.v];`,
            members: '  v: TSOnly<int> = 1;',
          },
          NO_TWIN.output,
        ),
        untyped_array: godot(
          [1, 2],
          {
            run: 'let a = [1, 2];\nthis.list = a;\nreturn this.list;',
            members: '  list: TSOnly<int[]> = [];',
          },
          NO_TWIN.helper,
        ),
      },
    },
  },
};
