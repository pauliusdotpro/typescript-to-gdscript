import type { Area } from '../feature.ts';
import { godot, NO_TWIN, refused, likeJavaScript } from './godot-shared.ts';

const LEVELS = {
  U_gd_level_a: `
export class U_gd_level_a extends RefCounted {
  static made: int = 0;
  log: string[] = [];
  hp: int = this.note('a', 1);
  constructor(hp: int = 5) {
    U_gd_level_a.made += 1;
    this.hp = hp;
    this.log.append('init a');
  }
  note(who: string, n: int): int {
    this.log.append(who);
    return n;
  }
  name_of(): string {
    return 'a';
  }
  whole(): string {
    return this.name_of() + str(this.hp);
  }
}`,
  U_gd_level_b: `
import { U_gd_level_a } from './U_gd_level_a';
export class U_gd_level_b extends U_gd_level_a {
  mp: float = this.note('b', 3);
  constructor() {
    super(7);
    this.log.append('init b');
  }
  name_of(): string {
    return super.name_of() + 'b';
  }
}`,
};

export const godotClasses: Area = {
  title: 'GDScript: scripts and classes',
  section: 'godot',
  features: {
    gd_class_name: {
      name: '`class_name`',
      note: 'The name of the exported class. A name that starts with `_` gives a script without one.',
      cases: {
        global_name: godot(
          'C_gd_class_name_global_name',
          {
            run: 'return (this.get_script() as GDScript).get_global_name();',
          },
          { none: 'is about its own name' },
        ),
        from_other_file: godot(
          [7, 3.5, true, 'U_gd_class_name'],
          {
            run: `
let u = new U_gd_class_name();
let v: RefCounted = u;
return [u.hp, u.mp / 2, v instanceof U_gd_class_name, (u.get_script() as GDScript).get_global_name()];`,
            top: "import { U_gd_class_name } from './U_gd_class_name';",
            files: {
              U_gd_class_name:
                'export class U_gd_class_name extends RefCounted {\n  hp: int = 7;\n  mp: float = 7;\n}\n',
            },
          },
          NO_TWIN.files,
        ),
        unnamed: godot(
          ['', 3],
          {
            run: `
let u = new _U_gd_unnamed();
return [(u.get_script() as GDScript).get_global_name(), u.hp];`,
            top: "import { _U_gd_unnamed } from './u_gd_unnamed';",
            files: {
              u_gd_unnamed:
                'export class _U_gd_unnamed extends RefCounted {\n  hp: int = 3;\n}\n',
            },
          },
          NO_TWIN.files,
        ),
        static_data_of_other_file: godot(
          [5, 6, 6, [1, 2]],
          {
            run: `
let first = U_gd_store.count;
U_gd_store.count += 1;
new U_gd_store().add(2);
return [first, U_gd_store.count, new U_gd_store().read(), U_gd_store.list];`,
            top: "import { U_gd_store } from './U_gd_store';",
            files: {
              U_gd_store: `
export class U_gd_store extends RefCounted {
  static count: int = 5;
  static list: int[] = [1];
  read(): int {
    return U_gd_store.count;
  }
  add(n: int): void {
    U_gd_store.list.append(n);
  }
}`,
            },
          },
          NO_TWIN.files,
        ),
        typed_field_of_class: godot(
          [null, 4, 'U_gd_item_class'],
          {
            run: `
let before = this.item;
this.item = new U_gd_item_class();
this.items.append(this.item);
return [before, this.items[0]!.n, ((this.items.get_typed_script() as GDScript).get_global_name())];`,
            top: "import { U_gd_item_class } from './U_gd_item_class';",
            members:
              '  item: U_gd_item_class | null = null;\n  items: U_gd_item_class[] = [];',
            files: {
              U_gd_item_class:
                'export class U_gd_item_class extends RefCounted {\n  n: int = 4;\n}\n',
            },
          },
          NO_TWIN.files,
        ),
        constructor_of_other_file: godot(
          [2.5, 2.5],
          {
            run: 'let n: int = 5;\nreturn [new U_gd_made(5).f / 2, new U_gd_made(n).f / 2];',
            top: "import { U_gd_made } from './U_gd_made';",
            files: {
              U_gd_made:
                'export class U_gd_made extends RefCounted {\n  f: float = 0;\n  constructor(f: float) {\n    this.f = f;\n  }\n}\n',
            },
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_extends: {
      name: '`extends` an engine class or another script',
      note: "Godot's base class `Object` is called `GodotObject`.",
      cases: {
        engine_class: godot(
          ['Node2D', true, true],
          {
            base: 'Node2D',
            run: 'return [this.get_class(), this.is_class("CanvasItem"), (this as Node) instanceof Node2D];',
          },
          "return [get_class(), is_class('CanvasItem'), self is Node2D]",
        ),
        object: godot(
          ['Object', 4],
          {
            run: `
let o = new $C.Plain();
let result = [o.get_class(), o.n];
o.free();
return result;`,
            namespace:
              '  export class Plain extends GodotObject {\n    n: int = 4;\n  }',
          },
          'var o = Plain.new()\nvar result = [o.get_class(), o.n]\no.free()\nreturn result',
          'class Plain extends Object:\n  var n: int = 4',
        ),
        three_scripts: godot(
          [['a', 'init a', 'b', 'init b', 'init c'], 'abc7', 1.5, [true, true]],
          {
            run: 'return [this.log, this.whole(), this.mp / 2, [(this as RefCounted) instanceof U_gd_level_a, (this as RefCounted) instanceof U_gd_level_b]];',
            top: "import { U_gd_level_a } from './U_gd_level_a';\nimport { U_gd_level_b } from './U_gd_level_b';",
            base: 'U_gd_level_b',
            members: `
  constructor() {
    super();
    this.log.append('init c');
  }
  name_of(): string {
    return super.name_of() + 'c';
  }`,
            files: LEVELS,
          },
          `
var c = C.new()
return [c.log, c.whole(), c.mp / 2, [c is A, c is B]]`,
          `
class A:
  var log = []
  var hp: int = note('a', 1)
  func _init(p = 5):
    hp = p
    log.append('init a')
  func note(who, n):
    log.append(who)
    return n
  func name_of():
    return 'a'
  func whole():
    return name_of() + str(hp)
class B extends A:
  var mp: float
  func _init():
    super(7)
    mp = note('b', 3)
    log.append('init b')
  func name_of():
    return super() + 'b'
class C extends B:
  func _init():
    super()
    log.append('init c')
  func name_of():
    return super() + 'c'`,
        ),
        static_of_base_script: godot(
          [1, 2, 2],
          {
            run: `
U_gd_level_a.made = 0;
let r: int[] = [];
new U_gd_level_b(); r.append(U_gd_level_b.made);
new U_gd_level_a(); r.append(U_gd_level_a.made); r.append(U_gd_level_b.made);
return r;`,
            top: "import { U_gd_level_a } from './U_gd_level_a';\nimport { U_gd_level_b } from './U_gd_level_b';",
            files: LEVELS,
          },
          NO_TWIN.files,
        ),
        unnamed_script: godot(
          [1, 'res://u_gd_nameless.gd'],
          {
            run: 'return [this.a(), ((this.get_script() as GDScript).get_base_script() as GDScript).resource_path];',
            top: "import { _U_gd_nameless } from './u_gd_nameless';",
            base: '_U_gd_nameless',
            files: {
              u_gd_nameless:
                'export class _U_gd_nameless extends RefCounted {\n  a(): int {\n    return 1;\n  }\n}\n',
            },
          },
          NO_TWIN.files,
        ),
        inner_class_of_script: godot(
          5,
          {
            run: 'return this.a();',
            top: "import { U_gd_outer } from './U_gd_outer';",
            base: 'U_gd_outer.Part',
            files: {
              U_gd_outer:
                'export namespace U_gd_outer {\n  export class Part extends RefCounted {\n    a(): int {\n      return 5;\n    }\n  }\n}\nexport class U_gd_outer extends RefCounted {}\n',
            },
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_is: {
      name: '`is` with built-in types',
      note: '`gd.is` for `int`, `float`, `bool` and `String`, `instanceof` for classes, `gd.typeof` for the rest.',
      cases: {
        primitives: godot(
          [true, false, true, true, true, true],
          {
            run: `
let a: unknown = 1; let b: unknown = 1.0; let c: unknown = true; let d: unknown = 'x';
return [gd.is(a, int), gd.is(b, int), gd.is(b, float), gd.is(c, bool), gd.is(d, String), !gd.is(a, String)];`,
          },
          "var a = 1\nvar b = 1.0\nvar c = true\nvar d = 'x'\nreturn [a is int, b is int, b is float, c is bool, d is String, a is not String]",
        ),
        null_and_containers: godot(
          [false, false, false, false],
          {
            run: 'let n: unknown = null; let l: unknown = [1]; let d: unknown = { a: 1 }; let o: unknown = this;\nreturn [gd.is(n, int), gd.is(l, int), gd.is(d, String), gd.is(o, bool)];',
          },
          'var n = null\nvar l = [1]\nvar d = {a = 1}\nvar o = self\nreturn [n is int, l is int, d is String, o is bool]',
        ),
        typed_float: godot(
          [true, false],
          {
            run: 'let f: float = 2; let x: unknown = f;\nreturn [gd.is(x, float), gd.is(x, int)];',
          },
          'var f: float = 2\nvar x = f\nreturn [x is float, x is int]',
        ),
        parsed_json: godot(
          [true, false],
          {
            run: "let x: unknown = JSON.parse_string('1');\nreturn [gd.is(x, float), gd.is(x, int)];",
          },
          "var x = JSON.parse_string('1')\nreturn [x is float, x is int]",
        ),
        string_name: godot(
          [false, true],
          {
            run: "let n: unknown = StringName('a');\nreturn [gd.is(n, String), gd.typeof(n) === Variant.Type.TYPE_STRING_NAME];",
          },
          "var n = &'a'\nreturn [n is String, n is StringName]",
        ),
        value_types: godot(
          [true, false, true],
          {
            run: `
let a: any = Vector2(1, 2); let list: any = [1];
return [a instanceof Vector2, a instanceof Vector2i, list instanceof Array];`,
          },
          'var a = Vector2(1, 2)\nvar list = [1]\nreturn [a is Vector2, a is Vector2i, list is Array]',
        ),
        is_instance_of: godot(
          [true, true, false, true],
          {
            run: `
let x: unknown = this;
return [is_instance_of(x, RefCounted), is_instance_of(5, Variant.Type.TYPE_INT), is_instance_of(5, Variant.Type.TYPE_FLOAT), is_instance_of(x, $C)];`,
          },
          'return [is_instance_of(self, RefCounted), is_instance_of(5, TYPE_INT), is_instance_of(5, TYPE_FLOAT), is_instance_of(self, get_script())]',
        ),
        narrows: godot(
          [6, 'ab!', 'other'],
          {
            run: "return [this.f(5), this.f('ab'), this.f(null)];",
            members: `
  f(x: unknown): unknown {
    if (gd.is(x, int)) return x + 1;
    if (gd.is(x, String)) return x + '!';
    return 'other';
  }`,
          },
          "return [f(5), f('ab'), f(null)]",
          "func f(x):\n  if x is int: return x + 1\n  if x is String: return x + '!'\n  return 'other'",
        ),
      },
    },
    gd_as: {
      name: '`as`',
      note: 'Write `gd.as(x, Type)`. The `as` of TypeScript changes nothing while the game runs.',
      cases: {
        class: godot(
          [true, true, true],
          {
            run: `
let a: RefCounted = this; let none: RefCounted | null = null;
return [gd.as(a, $C) === this, gd.as(a, $C.Part) === null, gd.as(none, $C) === null];`,
            namespace: '  export class Part extends RefCounted {}',
          },
          'var a: RefCounted = self\nvar none: RefCounted = null\nreturn [(a as RefCounted) == self, (a as Part) == null, (none as Part) == null]',
          'class Part extends RefCounted:\n  pass',
        ),
        converts: godot(
          [3, -3, 2.5, 123, true, 0.5],
          {
            run: `
let text: unknown = '123';
return [gd.as(3.7, int), gd.as(-3.7, int), gd.as(5, float) / 2, gd.as(text, int), gd.as(1, bool), 1 / gd.as(2, float)];`,
          },
          "var text = '123'\nreturn [3.7 as int, -3.7 as int, (5 as float) / 2, text as int, 1 as bool, 1 / (2 as float)]",
        ),
        value_types: godot(
          [
            [1, 2],
            [1, 2],
            [0.5, 1],
          ],
          {
            run: `
let v = gd.as(Vector2(1.5, 2.9), Vector2i);
let data: Dictionary = { pos: Vector2(1, 2), cell: Vector2i(1, 2) };
let w: Vector2 = gd.as(data['pos'], Vector2); let c = gd.as(data['cell'], Vector2);
return [[v.x, v.y], [w.x, w.y], [c.x / 2, c.y / 2]];`,
          },
          'var v = Vector2(1.5, 2.9) as Vector2i\nvar data = {pos = Vector2(1, 2), cell = Vector2i(1, 2)}\nvar w = data.pos as Vector2\nvar c = data.cell as Vector2\nreturn [[v.x, v.y], [w.x, w.y], [c.x / 2, c.y / 2]]',
        ),
        precedence: godot(
          [3, 0.5, true],
          {
            run: 'let a: float = 1.5; let b: float = 1.9;\nreturn [gd.as(a + b, int), 1 / gd.as(2, float), gd.as(a, int) === 1];',
          },
          'var a = 1.5\nvar b = 1.9\nreturn [(a + b) as int, 1 / (2 as float), (a as int) == 1]',
        ),
        null_to_number: {
          ...godot(
            0,
            { run: 'let x: any = null;\nreturn gd.as(x, int);' },
            NO_TWIN.numbers,
          ),
          status: 'fails',
          says: 'cast',
          why: 'casting `null` to a number stops the function',
        },
        typescript_as: {
          ...godot(
            3,
            { run: 'let x: float = 3.7;\nreturn x as int;' },
            'var x: float = 3.7\nreturn x as int',
          ),
          status: 'differs',
          gives: 3.7,
          doc: 'SYNTAX: Types',
        },
        typescript_as_class: godot(
          true,
          {
            run: 'let x: RefCounted = this;\nlet wrong = x as unknown as $C.Part;\nreturn (wrong as RefCounted) === this;',
            namespace: '  export class Part extends RefCounted {}',
          },
          { none: 'is about what TypeScript leaves out' },
        ),
        int_divided: likeJavaScript(1.5, {
          run: 'let x: any = 3;\nreturn gd.as(x, int) / 2;',
        }),
      },
    },
    gd_override_types: {
      name: 'Overriding a method of an engine class',
      note: 'Where Godot has a `StringName`, `string` is fine as the type. A dictionary with types of its own is the exception.',
      cases: {
        string_name_parameter: godot(
          42,
          {
            run: "return this.get('magic');",
            members:
              "  _get(property: StringName): unknown {\n    return property === 'magic' ? 42 : null;\n  }",
          },
          "return get('magic')",
          "func _get(property):\n  return 42 if property == &'magic' else null",
        ),
        string_as_declared: godot(
          'magic!',
          {
            run: "return this.get('magic');",
            members:
              "  _get(property: string): unknown {\n    return property + '!';\n  }",
          },
          "return get('magic')",
          "func _get(property):\n  return property + '!'",
        ),
        result_as_declared: godot(
          'hi!',
          {
            run: "return str(this.get_message('hi'));",
            base: 'Translation',
            members:
              "  _get_message(m: string, _c: string): string {\n    return m + '!';\n  }",
          },
          "return str(get_message('hi'))",
          "func _get_message(m, _c):\n  return StringName(m + '!')",
        ),
        result_string_name: refused(
          'typescript',
          "is not assignable to type 'string'",
          {
            run: 'return 1;',
            base: 'Translation',
            members:
              '  _get_message(m: StringName, _c: StringName): StringName {\n    return m;\n  }',
          },
        ),
        result_without_type: godot(
          'hi!',
          {
            run: "return str(this.get_message('hi'));",
            base: 'Translation',
            members:
              "  _get_message(m: StringName, _c: StringName) {\n    return (m + '!') as string;\n  }",
          },
          "return str(get_message('hi'))",
          "func _get_message(m, _c):\n  return StringName(m + '!')",
        ),
        plain_dictionary_as_declared: refused(
          'godot',
          "signature doesn't match the parent",
          {
            file: 'export class $C extends EditorContextMenuPlugin {\n  _get_menu_options(data: Dictionary): Dictionary[] {\n    return [data];\n  }\n}\n',
          },
        ),
      },
    },
  },
};
