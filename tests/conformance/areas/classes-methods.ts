import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classesMethods: Area = {
  title: 'Classes: methods and accessors',
  section: 'syntax',
  features: {
    cl_method: {
      name: 'Methods',
      note: '`this.method` keeps its object, unlike in JavaScript.',
      cases: {
        chained: {
          run: 'return this.add(1).add(2).n;',
          members:
            '  n: int = 0;\n  add(k: int): $C {\n    this.n += k;\n    return this;\n  }',
        },
        recursive: {
          run: 'return this.fact(5);',
          members:
            '  fact(n: int): int {\n    return n <= 1 ? 1 : n * this.fact(n - 1);\n  }',
        },
        as_a_value_with_this: {
          ...inner(
            'export class Counter extends RefCounted {\n  n: int = 0;\n  up(): int {\n    this.n += 1;\n    return this.n;\n  }\n}',
            'const c = new $C.Counter();\nconst up = () => c.up();\nup();\nup();\nreturn c.n;',
          ),
        },
        taken_off_its_object: {
          status: 'differs',
          gives: 4,
          doc: 'caveats: A method keeps its object',
          run: 'const f = this.get_n;\nreturn f();',
          members:
            '  n: int = 4;\n  get_n(): int {\n    return this == null ? -1 : this.n;\n  }',
        },
        compared: {
          status: 'warned',
          gives: [true, false],
          says: 'are equal only when their objects are the same',
          run: 'const other = new $C();\nreturn [this.m === this.m, this.m === other.m];',
          members: '  m(): void {}',
        },
        lent_to_another_object: {
          status: 'differs',
          gives: 4,
          doc: 'caveats: A method keeps its object',
          run: 'const other = new $C();\nother.n = 9;\nother.f = this.get_n;\nreturn other.f();',
          members:
            '  n: int = 4;\n  f: () => int = () => 0;\n  get_n(): int {\n    return this.n;\n  }',
        },
        many_arguments_ignored: {
          run: 'return [1, 2].map(this.twice);',
          members: '  twice(x: int): int {\n    return x * 2;\n  }',
        },
        no_return_value: {
          status: 'refused',
          by: 'godot',
          says: 'because it returns "void"',
          run: 'const r: unknown = this.nothing();\nreturn r == null;',
          members: '  nothing(): void {}',
        },
        some_paths_return: {
          run: 'return [this.maybe(true), this.maybe(false)];',
          members:
            '  maybe(yes: boolean) {\n    if (yes) return 1;\n    return null;\n  }',
        },
        name_of_a_global_function: {
          run: 'return [this.print(2), this.abs(-3)];',
          members:
            '  print(n: int): int {\n    return n + 1;\n  }\n  abs(n: int): int {\n    return n * 2;\n  }',
        },
        gdscript_keyword_as_name: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: 'return this.pass();',
          members: '  pass(): int {\n    return 1;\n  }',
        },
        name_of_an_engine_method: {
          status: 'refused',
          by: 'godot',
          says: 'overrides a method from native class',
          run: 'return this.get_class();',
          members: "  get_class(): string {\n    return 'mage';\n  }",
        },
        name_of_an_engine_method_from_outside: {
          status: 'refused',
          by: 'godot',
          says: 'overrides a method from native class',
          ...inner(
            "export class Mage extends RefCounted {\n  get_class(): string {\n    return 'mage';\n  }\n}",
            'const m = new $C.Mage();\nconst any_m: any = m;\nreturn [m.get_class(), any_m.get_class()];',
          ),
        },
        same_name_as_a_field: {
          status: 'refused',
          by: 'godot',
          says: 'has the same name as a previously declared function',
          ...inner(
            'export class A extends RefCounted {\n  static n(): int {\n    return 1;\n  }\n  n: int = 2;\n}',
            'return [$C.A.n(), new $C.A().n];',
          ),
        },
        parameter_named_like_a_member: {
          run: 'this.go(4);\nreturn [this.go(2), this.n];',
          members:
            '  n: int = 1;\n  go(n: int): int {\n    this.n += n;\n    const go = this.n * 10;\n    return go + n;\n  }',
        },
        ...valuesThrough('method', (type, value, read) => ({
          run: `return ${read(`this.f(${value})`)};`,
          members: `  f(x: ${type}): ${type} {\n    return x;\n  }`,
        })),
        object_before_arguments: {
          run: "this.me().add(this.note('argument'));\nreturn this.log;",
          members:
            "  log: string[] = [];\n  note(s: string): string {\n    this.log.append(s);\n    return s;\n  }\n  me(): $C {\n    this.log.append('object');\n    return this;\n  }\n  add(_s: string): void {\n    this.log.append('call');\n  }",
        },
        parameters_named_like_godot_functions: {
          run: 'return this.go(1, 2, 3);',
          members:
            '  go(len: int, str: int, print: int): int[] {\n    const f = (range: int): int => range + len;\n    return [len, str, print, f(4)];\n  }',
        },
        parameter_named_like_a_keyword: {
          run: 'return this.go(1);',
          members: '  go(self: int): int {\n    return self + 1;\n  }',
        },
        list_is_not_copied: {
          run: 'const list: int[] = [1];\nconst same = this.add(list);\nsame.append(3);\nreturn [list, is_same(same, list)];',
          members:
            '  add(list: int[]): int[] {\n    list.append(2);\n    return list;\n  }',
        },
        called_from_every_place: {
          run: 'const f = (n: int = this.one()): int => n + this.one();\nreturn [this.field, this.got, f(), await this.later(), this.nested()];',
          async: true,
          members:
            '  field: int = this.one() + 1;\n  one(): int {\n    return 1;\n  }\n  get got(): int {\n    return this.one() + 2;\n  }\n  async later(): Promise<int> {\n    await null;\n    return this.one() + 3;\n  }\n  nested(n: int = this.one()): int {\n    return this.twice(this.twice(n));\n  }\n  twice(n: int): int {\n    return n * 2;\n  }',
        },
      },
    },
    cl_getter: {
      name: '`get`',
      note: 'Inside its own getter, `this.x` is the stored value.',
      cases: {
        computed: {
          run: 'const before = this.area;\nthis.w = 3;\nreturn [before, this.area, this.area / 4];',
          members:
            '  w: float = 1;\n  get area(): float {\n    return this.w * this.w;\n  }',
        },
        runs_at_every_read: {
          run: 'const a = this.next + this.next;\nif (this.next > 2) this.n += 10;\nreturn [a, this.n];',
          members:
            '  n: int = 0;\n  get next(): int {\n    this.n += 1;\n    return this.n;\n  }',
        },
        read_by_another_object: {
          run: 'const other = new $C();\nother.v = 7;\nreturn [other.twice, this.twice];',
          members:
            '  v: int = 1;\n  get twice(): int {\n    return this.v * 2;\n  }',
        },
        returns_the_list_itself: {
          run: 'this.items.append(4);\nthis.items[0] = 9;\nreturn this.list;',
          members:
            '  list: int[] = [1];\n  get items(): int[] {\n    return this.list;\n  }',
        },
        without_a_setter: {
          run: 'try_it(this);\nreturn this.v;',
          top: "import { try_it } from './cl_getter_mod';",
          members: '  get v(): int {\n    return 3;\n  }',
          files: {
            cl_getter_mod:
              'export function try_it(o: any): int {\n  return o.v + 1;\n}\n',
          },
        },
        in_field_initializer: {
          run: 'return this.b;',
          members:
            '  a: int = 2;\n  b: int = this.twice + 1;\n  get twice(): int {\n    return this.a * 2;\n  }',
        },
        lazy_value: {
          run: 'const a = this.data;\na.append(5);\nreturn [this.data, this.made];',
          members:
            '  made: int = 0;\n  stored: int[] | null = null;\n  get data(): int[] {\n    if (this.stored === null) {\n      this.made += 1;\n      this.stored = [1];\n    }\n    return this.stored!;\n  }',
        },
        name_with_underscore_field: {
          run: 'this.hp = 300;\nreturn [this.hp, this._hp];',
          members:
            '  _hp: int = 1;\n  get hp(): int {\n    return this._hp;\n  }\n  set hp(v: int) {\n    this._hp = mini(v, 100);\n  }',
        },
        reads_itself_through_a_method: {
          run: 'return this.v;',
          members:
            '  n: int = 0;\n  read(): int {\n    this.n += 1;\n    return this.n < 3 ? this.v : 7;\n  }\n  get v(): int {\n    return this.read();\n  }',
        },
        used_twice_in_a_condition: {
          run: 'const out: int[] = [];\nwhile (this.next < 4) out.append(this.n);\nreturn out;',
          members:
            '  n: int = 0;\n  get next(): int {\n    this.n += 1;\n    return this.n;\n  }',
        },
        ...valuesThrough('getter', (type, value, read) => ({
          run: `return ${read('this.v')};`,
          members: `  get v(): ${type} {\n    return ${value};\n  }`,
        })),
        in_every_place: {
          run: 'const f = (n: int = this.v): int => n + this.v;\nawait null;\nreturn [f(), this.v, `${this.v}`, this.next()];',
          async: true,
          members:
            '  n: int = 1;\n  get v(): int {\n    return this.n + 1;\n  }\n  next(n: int = this.v): int {\n    return n;\n  }',
        },
        of_a_function: {
          run: 'return [this.f(2), [1, 2].map(this.f)];',
          members:
            '  get f(): (n: int) => int {\n    return (n) => n * 3;\n  }',
        },
      },
    },
    cl_setter: {
      name: '`set`',
      note: 'Store the value in a field of another name.',
      cases: {
        with_getter: {
          run: 'this.v = 5;\nthis.v += 2;\nthis.v++;\nreturn [this.v, this.writes];',
          members:
            '  n: int = 0;\n  writes: int = 0;\n  get v(): int {\n    return this.n;\n  }\n  set v(x: int) {\n    this.writes += 1;\n    this.n = x;\n  }',
        },
        without_a_getter: {
          run: 'this.v = 5;\nreturn [this.n, (this as any).v == null];',
          members: '  n: int = 0;\n  set v(x: int) {\n    this.n = x * 2;\n  }',
        },
        set_from_outside: {
          run: 'const other = new $C();\nother.v = 5;\nreturn other.n;',
          members: '  n: int = 0;\n  set v(x: int) {\n    this.n = x * 2;\n  }',
        },
        set_from_inside_a_method: {
          run: 'this.put(4);\nreturn this.n;',
          members:
            '  n: int = 0;\n  set v(x: int) {\n    this.n = x * 2;\n  }\n  put(x: int): void {\n    this.v = x;\n  }',
        },
        set_in_the_constructor: {
          ...inner(
            'export class A extends RefCounted {\n  n: int = 0;\n  set v(x: int) {\n    this.n = x * 2;\n  }\n  constructor() {\n    this.v = 4;\n  }\n}',
            'return new $C.A().n;',
          ),
          js: false,
          expect: 8,
        },
        set_by_itself: {
          status: 'differs',
          gives: [3],
          doc: 'gd-helpers: getters and setters',
          run: 'this.v = 3;\nreturn this.log;',
          members:
            '  log: int[] = [];\n  set v(x: int) {\n    this.log.append(x);\n    if (x > 0) this.v = x - 1;\n  }',
        },
        set_by_itself_through_a_method: {
          run: 'this.v = 3;\nreturn this.log;',
          members:
            '  log: int[] = [];\n  down(x: int): void {\n    if (x > 0) this.v = x - 1;\n  }\n  set v(x: int) {\n    this.log.append(x);\n    this.down(x);\n  }',
        },
        list_changed_in_place: {
          run: 'this.list.append(2);\nthis.list[0] = 5;\nthis.list = [7];\nreturn [this.list, this.writes];',
          members:
            '  own: int[] = [1];\n  writes: int = 0;\n  get list(): int[] {\n    return this.own;\n  }\n  set list(v: int[]) {\n    this.writes += 1;\n    this.own = v;\n  }',
        },
        other_type_than_the_getter: {
          status: 'refused',
          by: 'godot',
          says: 'Cannot assign a value of type "String" as "int"',
          run: "this.v = '12';\nconst a = this.v;\nthis.v = 5;\nreturn [a + 1, this.v + 1];",
          members:
            '  n: int = 0;\n  get v(): int {\n    return this.n;\n  }\n  set v(x: int | string) {\n    this.n = int(x);\n  }',
        },
        parameter_named_like_a_field: {
          run: 'this.v = 5;\nreturn this.n;',
          members: '  n: int = 1;\n  set v(n: int) {\n    this.n += n;\n  }',
        },
        by_a_name_in_a_variable: {
          run: "const k = 'v' as const;\nthis[k] = 5;\nreturn [this.n, this[k]];",
          members:
            '  n: int = 1;\n  get v(): int {\n    return this.n + 1;\n  }\n  set v(x: int) {\n    this.n = x * 2;\n  }',
        },
        object_computed_once: {
          run: 'this.me().v += 5;\nthis.me().v++;\nreturn [this.v, this.calls];',
          members:
            '  calls: int = 0;\n  n: int = 0;\n  me(): $C {\n    this.calls += 1;\n    return this;\n  }\n  get v(): int {\n    return this.n;\n  }\n  set v(x: int) {\n    this.n = x;\n  }',
        },
        ...valuesThrough('setter', (type, value, read) => ({
          run: `this.v = ${value};\nreturn ${read('this.v')};`,
          members: `  own!: ${type};\n  get v(): ${type} {\n    return this.own;\n  }\n  set v(x: ${type}) {\n    this.own = x;\n  }`,
        })),
        object_before_value: {
          run: "this.me().v = this.note('value');\nreturn this.log;",
          members:
            "  log: string[] = [];\n  note(s: string): string {\n    this.log.append(s);\n    return s;\n  }\n  me(): $C {\n    this.log.append('object');\n    return this;\n  }\n  set v(_s: string) {\n    this.log.append('set');\n  }",
        },
      },
    },
    cl_static_accessor: {
      name: '`static get` and `static set`',
      cases: {
        both: {
          run: '$C.v = 4;\n$C.v += 1;\nreturn [$C.v, $C.n];',
          members:
            '  static n: int = 0;\n  static get v(): int {\n    return this.n + 1;\n  }\n  static set v(x: int) {\n    this.n = x * 2;\n  }',
        },
        singleton: {
          ...inner(
            'export class One extends RefCounted {\n  static stored: One | null = null;\n  v: int = 0;\n  static get it(): One {\n    if ($C.One.stored === null) $C.One.stored = new $C.One();\n    return $C.One.stored!;\n  }\n}',
            '$C.One.it.v += 2;\n$C.One.it.v += 3;\nreturn [$C.One.it.v, $C.One.it === $C.One.it];',
          ),
        },
        ...valuesThrough('static_accessor', (type, value, read) => ({
          run: `$C.v = ${value};\nreturn ${read('$C.v')};`,
          members: `  static own: ${type} = ${value};\n  static get v(): ${type} {\n    return $C.own;\n  }\n  static set v(x: ${type}) {\n    $C.own = x;\n  }`,
        })),
      },
    },
  },
};
