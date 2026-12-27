import type { Area } from '../feature.ts';
import {
  exported,
  GD_INFO,
  godot,
  INFO,
  NO_TWIN,
  fractionIntoInt,
  likeJavaScript,
} from './godot-shared.ts';

/** Exported fields of many types: declaration, new value, and its text. */
const SAVED: readonly (readonly [
  name: string,
  type: string,
  value: string,
  text: string,
])[] = [
  ['i', 'int', '9007199254740993', '9007199254740993'],
  ['f', 'float', '5', '5.0'],
  ['s', 'string', '\'ä😀\\n"x"\'', 'ä😀\n"x"'],
  ['b', 'boolean', 'true', 'true'],
  ['v2', 'Vector2', 'Vector2(1, 2.5)', '(1.0, 2.5)'],
  ['v2i', 'Vector2i', 'Vector2i(1, 2)', '(1, 2)'],
  ['v3', 'Vector3', 'Vector3(1, 2, 3)', '(1.0, 2.0, 3.0)'],
  ['c', 'Color', 'Color(1, 0.5, 0, 1)', '(1.0, 0.5, 0.0, 1.0)'],
  ['r', 'Rect2', 'Rect2(1, 2, 3, 4)', '[P: (1.0, 2.0), S: (3.0, 4.0)]'],
  ['np', 'NodePath', "NodePath('A/B')", 'A/B'],
  ['sn', 'StringName', "'name'", 'name'],
  ['ints', 'int[]', '[1, 2]', '[1, 2]'],
  ['floats', 'float[]', '[1, 2]', '[1.0, 2.0]'],
  ['words', 'string[]', "['a', 'b']", '["a", "b"]'],
  [
    'points',
    'PackedVector2Array',
    'PackedVector2Array([Vector2(1, 2)])',
    '[(1.0, 2.0)]',
  ],
  ['bytes', 'PackedByteArray', 'PackedByteArray([1, 255])', '[1, 255]'],
  ['d', 'Dictionary', '{ a: 1, b: [2] }', '{ "a": 1, "b": [2] }'],
  ['td', 'Dictionary<string, float>', '{ a: 1 }', '{ "a": 1.0 }'],
  ['e', '$C.Kind', '$C.Kind.B', '5'],
  ['key', 'Key', 'Key.KEY_A', '65'],
];
const GD_TYPE: Record<string, string> = {
  string: 'String',
  boolean: 'bool',
  'int[]': 'Array[int]',
  'float[]': 'Array[float]',
  'string[]': 'Array[String]',
  'Dictionary<string, float>': 'Dictionary[String, float]',
  '$C.Kind': 'Kind',
};
const gdValue = (value: string) =>
  value
    .replace('Key.KEY_A', 'KEY_A')
    .replace('$C.', '')
    .replace('{ a: 1, b: [2] }', '{"a": 1, "b": [2]}')
    .replace('{ a: 1 }', '{"a": 1}');

export const godotExports: Area = {
  title: 'GDScript: exported properties',
  section: 'godot',
  features: {
    gd_export: {
      name: '`@export`',
      note: 'Written as `@exports`, because `export` is a word of TypeScript.',
      cases: {
        int: exported(
          '@exports v: int = 5;',
          'int',
          'NONE',
          '',
          '@export var v: int = 5',
        ),
        float: exported(
          '@exports v: float = 5;',
          'float',
          'NONE',
          '',
          '@export var v: float = 5',
        ),
        string: exported(
          "@exports v: string = '';",
          'String',
          'NONE',
          '',
          "@export var v: String = ''",
        ),
        value_type: exported(
          '@exports v: Color = Color.RED;',
          'Color',
          'NONE',
          '',
          '@export var v: Color = Color.RED',
        ),
        inferred: exported(
          '@exports v = Vector2(1, 2);',
          'Vector2',
          'NONE',
          '',
          '@export var v = Vector2(1, 2)',
        ),
        inferred_bool: exported(
          '@exports v = false;',
          'bool',
          'NONE',
          '',
          '@export var v = false',
        ),
        inferred_whole_number: exported(
          '@exports v = 5;',
          'int',
          'NONE',
          '',
          '@export var v = 5',
        ),
        without_value: exported(
          '@exports v!: float;',
          'float',
          'NONE',
          '',
          '@export var v: float',
        ),
        value: godot(
          [5, 2.5, 8],
          {
            run: 'let r = [this.a, this.b / 2];\nthis.a += 3;\nr.append(this.a);\nreturn r;',
            members: '  @exports a: int = 5;\n  @exports b: float = 5;',
          },
          'var r = [a, b / 2]\na += 3\nr.append(a)\nreturn r',
          '@export var a: int = 5\n@export var b: float = 5',
        ),
        inherited: godot(
          [
            ['int', true, '', true, true],
            [1, 2],
          ],
          {
            file: `
import { U_gd_export_base } from './U_gd_export_base';
export class $C extends U_gd_export_base {
  @exports own: int = 2;
${INFO}
  run() {
    return [this.info('v', PropertyHint.PROPERTY_HINT_NONE), [this.v, this.own]];
  }
}
`,
            files: {
              U_gd_export_base:
                'export class U_gd_export_base extends RefCounted {\n  @exports v: int = 1;\n}\n',
            },
          },
          NO_TWIN.files,
        ),
        whole_number_without_type: likeJavaScript([2.5, 1.5], {
          run: 'let a = this.v / 2;\nthis.v = 1.5;\nreturn [a, this.v];',
          members: '  @exports v = 5;',
        }),
        fraction_into_int: fractionIntoInt(2.5, 2, {
          run: 'this.v = 2.5;\nreturn this.v;',
          members: '  @exports v: int = 1;',
        }),
      },
    },
    gd_export_node: {
      name: 'Exported nodes',
      cases: {
        node: exported(
          '@exports v!: Node;',
          'Object',
          'NODE_TYPE',
          'Node',
          '@export var v: Node',
        ),
        nullable: exported(
          '@exports v: Button | null = null;',
          'Object',
          'NODE_TYPE',
          'Button',
          '@export var v: Button = null',
        ),
        own_class: godot(
          ['Object', true, 'C_gd_export_node_own_class', true, true],
          {
            base: 'Node',
            run: "return this.info('v', PropertyHint.PROPERTY_HINT_NODE_TYPE);",
            members: `  @exports v: $C | null = null;\n${INFO}`,
          },
          { none: 'is about its own name' },
        ),
        list: exported(
          '@exports v: Node2D[] = [];',
          'Array',
          'TYPE_STRING',
          '24/34:Node2D',
          '@export var v: Array[Node2D] = []',
        ),
        in_a_scene: godot(
          ['Part', true, 1],
          {
            base: 'Node',
            run: `
let part = new Node(); part.name = 'Part';
this.add_child(part); part.owner = this;
this.target = part; this.all = [part];
let scene = new PackedScene();
scene.pack(this);
let copy = scene.instantiate() as $C;
let result = [str(copy.target!.name), copy.target !== part, copy.all.size()];
copy.free();
return result;`,
            members:
              '  @exports target: Node | null = null;\n  @exports all: Node[] = [];',
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_export_resource: {
      name: 'Exported resources',
      cases: {
        resource: exported(
          '@exports v!: Resource;',
          'Object',
          'RESOURCE_TYPE',
          'Resource',
          '@export var v: Resource',
        ),
        subclass: exported(
          '@exports v: PackedScene | null = null;',
          'Object',
          'RESOURCE_TYPE',
          'PackedScene',
          '@export var v: PackedScene = null',
        ),
        own_class: godot(
          ['Object', true, 'U_gd_export_res', true, true],
          {
            base: 'Node',
            top: "import { U_gd_export_res } from './U_gd_export_res';",
            run: "return this.info('v', PropertyHint.PROPERTY_HINT_RESOURCE_TYPE);",
            members: `  @exports v: U_gd_export_res | null = null;\n${INFO}`,
            files: {
              U_gd_export_res:
                'export class U_gd_export_res extends Resource {}\n',
            },
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_export_enum_type: {
      name: 'Exported enums',
      cases: {
        own: godot(
          ['int', true, 'Thing 1:0,Thing 2:1,Another Thing:-1', true, true],
          {
            run: "return this.info('v', PropertyHint.PROPERTY_HINT_ENUM);",
            namespace:
              '  export enum Named {\n    THING_1,\n    THING_2,\n    ANOTHER_THING = -1,\n  }',
            members: `  @exports v: $C.Named = $C.Named.THING_1;\n${INFO}`,
          },
          "return info('v', PROPERTY_HINT_ENUM)",
          `enum Named {THING_1, THING_2, ANOTHER_THING = -1}\n@export var v: Named = Named.THING_1\n${GD_INFO}`,
        ),
        engine: exported(
          '@exports v: HorizontalAlignment = HorizontalAlignment.HORIZONTAL_ALIGNMENT_LEFT;',
          'int',
          'ENUM',
          'Horizontal Alignment Left:0,Horizontal Alignment Center:1,Horizontal Alignment Right:2,Horizontal Alignment Fill:3',
          '@export var v: HorizontalAlignment = HORIZONTAL_ALIGNMENT_LEFT',
        ),
      },
    },
    gd_export_array: {
      name: 'Exported arrays and dictionaries',
      cases: {
        ints: exported(
          '@exports v: int[] = [1, 2, 3];',
          'Array',
          'TYPE_STRING',
          '2:',
          '@export var v: Array[int] = [1, 2, 3]',
        ),
        scenes: exported(
          '@exports v: PackedScene[] = [];',
          'Array',
          'TYPE_STRING',
          '24/17:PackedScene',
          '@export var v: Array[PackedScene] = []',
        ),
        untyped: exported(
          '@exports v: Array<unknown> = [];',
          'Array',
          'NONE',
          '',
          '@export var v: Array = []',
        ),
        nested: exported(
          '@exports v: float[][] = [[1.0, 2.0], [3.0, 4.0]];',
          'Array',
          'TYPE_STRING',
          '28:',
          '@export var v: Array[Array] = [[1.0, 2.0], [3.0, 4.0]]',
        ),
        packed: exported(
          '@exports v = PackedVector3Array();',
          'PackedVector3Array',
          'TYPE_STRING',
          '9:',
          '@export var v = PackedVector3Array()',
        ),
        dictionary: exported(
          '@exports v: Dictionary<string, int> = {};',
          'Dictionary',
          'TYPE_STRING',
          '4:;2:',
          '@export var v: Dictionary[String, int] = {}',
        ),
        range: exported(
          "@export_range(-360, 360, 0.001, 'degrees') v: float[] = [];",
          'Array',
          'TYPE_STRING',
          '3/1:-360.0,360.0,0.001,degrees',
          "@export_range(-360, 360, 0.001, 'degrees') var v: Array[float] = []",
        ),
        own_enum: godot(
          ['Array', true, '2/2:A:0,B:1', true, true],
          {
            run: "return this.info('v', PropertyHint.PROPERTY_HINT_TYPE_STRING);",
            namespace: '  export enum Kind {\n    A,\n    B,\n  }',
            members: `  @exports v: $C.Kind[] = [];\n${INFO}`,
          },
          "return info('v', PROPERTY_HINT_TYPE_STRING)",
          `enum Kind {A, B}\n@export var v: Array[Kind] = []\n${GD_INFO}`,
        ),
        per_object: godot(
          [[1], []],
          {
            run: 'let a = new $C.Part(); let b = new $C.Part();\na.list.append(1);\nreturn [a.list, b.list];',
            namespace:
              '  export class Part extends RefCounted {\n    @exports list: int[] = [];\n  }',
          },
          'var a = Part.new()\nvar b = Part.new()\na.list.append(1)\nreturn [a.list, b.list]',
          'class Part:\n  @export var list: Array[int] = []',
        ),
        floats_in_dictionary: godot(
          [2.5, 'float'],
          {
            run: "return [this.d['a']! / 2, type_string(this.d.get_typed_value_builtin())];",
            members: '  @exports d: Dictionary<string, float> = { a: 5 };',
          },
          "return [d['a'] / 2, type_string(d.get_typed_value_builtin())]",
          "@export var d: Dictionary[String, float] = {'a': 5}",
        ),
        whole_number_in_untyped_dictionary: likeJavaScript(2.5, {
          run: "return (this.d['a'] as float) / 2;",
          members: '  @exports d: Dictionary = { a: 5 };',
        }),
      },
    },
    gd_export_accessor: {
      name: 'Exported properties with setters',
      cases: {
        accessors: godot(
          [['int', true, '0.0,10.0', true, true], 10],
          {
            run: "this.v = 99;\nreturn [this.info('v', PropertyHint.PROPERTY_HINT_RANGE), this.v];",
            members: `  @export_range(0, 10) get v(): int {\n    return this.v;\n  }\n  set v(x: int) {\n    this.v = mini(x, 10);\n  }\n${INFO}`,
          },
          "v = 99\nreturn [info('v', PROPERTY_HINT_RANGE), v]",
          `@export_range(0, 10) var v: int:\n  set(x): v = mini(x, 10)\n${GD_INFO}`,
        ),
        getset: godot(
          [['int', true, '', true, true], 3, 4],
          {
            run: "let first = this.v;\nthis.v = 2;\nreturn [this.info('v', PropertyHint.PROPERTY_HINT_NONE), first, this.v];",
            members: `  @exports v: int = gd.getset({\n    value: 3,\n    get: null,\n    set: (x) => {\n      this.v = x * 2;\n    },\n  });\n${INFO}`,
          },
          "var first = v\nv = 2\nreturn [info('v', PROPERTY_HINT_NONE), first, v]",
          `@export var v: int = 3:\n  set(x): v = x * 2\n${GD_INFO}`,
        ),
        setter_runs_when_loaded: godot(
          [6, 1],
          {
            base: 'Node',
            run: `
this.v = 3;
let scene = new PackedScene();
scene.pack(this);
let copy = scene.instantiate() as $C;
let result = [copy.v, copy.sets];
copy.free();
return result;`,
            members:
              '  sets: int = 0;\n  @exports v: int = gd.getset({\n    value: 1,\n    get: null,\n    set: (x) => {\n      this.sets += 1;\n      this.v = maxi(x, 6);\n    },\n  });',
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_export_saved: {
      name: 'Exported values in a saved scene',
      note: 'Fields without `@exports` are not saved.',
      cases: {
        every_type: godot(
          SAVED.map((s) => s[3]),
          {
            base: 'Node',
            run: `
${SAVED.map(([name, , value]) => `this.${name} = ${value};`).join('\n')}
let scene = new PackedScene();
scene.pack(this);
ResourceSaver.save(scene, 'user://gd_saved.tscn');
let loaded = ResourceLoader.load('user://gd_saved.tscn', '', ResourceLoader.CacheMode.CACHE_MODE_IGNORE) as PackedScene;
let copy = loaded.instantiate() as $C;
let result = [${SAVED.map(([name]) => `str(copy.${name})`).join(', ')}];
copy.free();
DirAccess.remove_absolute('user://gd_saved.tscn');
return result;`,
            namespace: '  export enum Kind {\n    A,\n    B = 5,\n  }',
            members: SAVED.map(
              ([name, type]) => `  @exports ${name}!: ${type};`,
            ).join('\n'),
          },
          `${SAVED.map(([name, , value]) => `${name} = ${gdValue(value)}`).join('\n')}\nreturn [${SAVED.map(([name]) => `str(${name})`).join(', ')}]`,
          `enum Kind {A, B = 5}\n${SAVED.map(([name, type]) => `@export var ${name}: ${GD_TYPE[type] ?? type}`).join('\n')}`,
        ),
        not_exported_and_duplicated: godot(
          [8, 1, 8, 8],
          {
            base: 'Node',
            run: `
this.kept = 8; this.lost = 8;
let scene = new PackedScene();
scene.pack(this);
let copy = scene.instantiate() as $C; let twin = this.duplicate() as $C;
let result = [copy.kept, copy.lost, twin.kept, this.lost];
copy.free(); twin.free();
return result;`,
            members: '  @exports kept: int = 1;\n  lost: int = 1;',
          },
          NO_TWIN.files,
        ),
        default_of_the_script: godot(
          [1, 5, true],
          {
            base: 'Node',
            run: `
this.b = 5;
let scene = new PackedScene();
scene.pack(this);
let state = scene.get_state();
let names: string[] = [];
for (let i of range(state.get_node_property_count(0))) names.append(state.get_node_property_name(0, i));
return [this.a, this.b, names.has('b') && !names.has('a')];`,
            members: '  @exports a: int = 1;\n  @exports b: int = 1;',
          },
          NO_TWIN.files,
        ),
      },
    },
  },
};
