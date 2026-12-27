import type { Area, FeatureCase } from '../feature.ts';
import {
  exported,
  GD_INFO,
  godot,
  INFO,
  NO_TWIN,
  SOURCE,
  likeJavaScript,
} from './godot-shared.ts';
import { nodeAnnotations } from './godot-node-annotations.ts';

/** The properties and groups of the script itself, in order. */
const OUTLINE = `
let list: unknown[] = [];
for (let p of (this.get_script() as GDScript).get_script_property_list()) {
  let usage = p.get('usage') as int;
  if ((usage & 64) !== 0) list.append(['group', p.get('name'), p.get('hint_string')]);
  else if ((usage & 256) !== 0) list.append(['subgroup', p.get('name'), p.get('hint_string')]);
  else if ((usage & 128) !== 0) { if (p.get('name') === 'Extra') list.append(['category', p.get('name')]); }
  else list.append(p.get('name'));
}
return list;`;
const GD_OUTLINE = `
var list = []
for p in get_script().get_script_property_list():
  if p.usage & 64 != 0: list.append(['group', p.name, p.hint_string])
  elif p.usage & 256 != 0: list.append(['subgroup', p.name, p.hint_string])
  elif p.usage & 128 != 0:
    if p.name == 'Extra': list.append(['category', p.name])
  else: list.append(p.name)
return list`;
const outline = (expect: unknown, members: string, gdscript: string) =>
  godot(expect, { run: OUTLINE, members }, GD_OUTLINE, gdscript);

/** Only a \`@tool\` script can have it. */
const inTool = (declaration: string, hint: string, hintString: string) =>
  godot(
    ['String', true, hintString, true, true],
    {
      file: `
@tool
export class $C extends Node {
  ${declaration}
${INFO}
  run() {
    return this.info('v', PropertyHint.PROPERTY_HINT_${hint});
  }
}
`,
    },
    { none: 'a twin can not have an annotation above `extends`' },
  );

const LAYERS: Record<string, string> = {
  '2d_physics': '2D_PHYSICS',
  '2d_render': '2D_RENDER',
  '2d_navigation': '2D_NAVIGATION',
  '3d_physics': '3D_PHYSICS',
  '3d_render': '3D_RENDER',
  '3d_navigation': '3D_NAVIGATION',
  avoidance: 'AVOIDANCE',
};
const layerCases = Object.fromEntries(
  Object.entries(LAYERS).map(([name, hint]): [string, FeatureCase] => [
    `of_${name}`,
    exported(
      `@export_flags_${name} v: int = 1;`,
      'int',
      `LAYERS_${hint}`,
      '',
      `@export_flags_${name} var v: int = 1`,
    ),
  ]),
);

export const godotAnnotations: Area = {
  title: 'GDScript: annotations',
  section: 'godot',
  features: {
    gd_export_group: {
      name: '`@export_group`, `@export_subgroup`, `@export_category`',
      cases: {
        group: outline(
          [['group', 'Stats', ''], 'a', 'b', ['group', '', ''], 'c'],
          "  @export_group('Stats')\n  @exports a: int = 1;\n  @exports b: int = 1;\n  @export_group('')\n  @exports c: int = 1;",
          "@export_group('Stats')\n@export var a: int = 1\n@export var b: int = 1\n@export_group('')\n@export var c: int = 1",
        ),
        prefix: outline(
          [['group', 'Hero', 'hero_'], 'hero_hp'],
          "  @export_group('Hero', 'hero_') @exports hero_hp: int = 1;",
          "@export_group('Hero', 'hero_')\n@export var hero_hp: int = 1",
        ),
        subgroup: outline(
          [['group', 'G', 'g_'], 'g_a', ['subgroup', 'S', 'g_s_'], 'g_s_b'],
          "  @export_group('G', 'g_')\n  @exports g_a: int = 1;\n  @export_subgroup('S', 'g_s_')\n  @exports g_s_b: int = 1;",
          "@export_group('G', 'g_')\n@export var g_a: int = 1\n@export_subgroup('S', 'g_s_')\n@export var g_s_b: int = 1",
        ),
        category: outline(
          ['a', ['category', 'Extra'], 'b'],
          "  @exports a: int = 1;\n  @export_category('Extra')\n  @exports b: int = 1;",
          "@export var a: int = 1\n@export_category('Extra')\n@export var b: int = 1",
        ),
        above_field_that_is_not_exported: outline(
          [['group', 'Stats', ''], 'a', 'b'],
          "  @export_group('Stats') a: int = 1;\n  @exports b: int = 1;",
          "@export_group('Stats')\nvar a: int = 1\n@export var b: int = 1",
        ),
        between_other_members: outline(
          ['n', ['group', 'G', ''], 'a', 'b'],
          "  n: int = 0;\n  hit = gd.signal();\n  @export_group('G')\n  @exports a: int = 1;\n  f() {}\n  @exports get b(): int {\n    return this.n;\n  }\n  set b(v: int) {\n    this.n = v;\n  }",
          "var n: int = 0\nsignal hit\n@export_group('G')\n@export var a: int = 1\nfunc f(): pass\n@export var b: int:\n  get: return n\n  set(v): n = v",
        ),
      },
    },
    gd_export_color_no_alpha: {
      name: '`@export_color_no_alpha`',
      cases: {
        color: exported(
          '@export_color_no_alpha v: Color = Color.RED;',
          'Color',
          'COLOR_NO_ALPHA',
          '',
          '@export_color_no_alpha var v: Color = Color.RED',
        ),
        list: exported(
          '@export_color_no_alpha v: Color[] = [];',
          'Array',
          'TYPE_STRING',
          '20/21:',
          '@export_color_no_alpha var v: Array[Color] = []',
        ),
      },
    },
    gd_export_custom: {
      name: '`@export_custom`',
      cases: {
        hint: exported(
          "@export_custom(PropertyHint.PROPERTY_HINT_LINK, 'suffix:px') v: Vector2 = Vector2(16, 16);",
          'Vector2',
          'LINK',
          'suffix:px',
          "@export_custom(PROPERTY_HINT_LINK, 'suffix:px') var v: Vector2 = Vector2(16, 16)",
        ),
        usage: exported(
          "@export_custom(PropertyHint.PROPERTY_HINT_NONE, 'suffix:m', PropertyUsageFlags.PROPERTY_USAGE_STORAGE) v: float = 1;",
          'float',
          'NONE',
          'suffix:m',
          "@export_custom(PROPERTY_HINT_NONE, 'suffix:m', PROPERTY_USAGE_STORAGE) var v: float = 1",
          false,
        ),
        input_action: exported(
          "@export_custom(PropertyHint.PROPERTY_HINT_INPUT_NAME, 'show_builtin,loose_mode') v: string = '';",
          'String',
          'INPUT_NAME',
          'show_builtin,loose_mode',
          "@export_custom(PROPERTY_HINT_INPUT_NAME, 'show_builtin,loose_mode') var v: String = ''",
        ),
      },
    },
    gd_export_file: {
      name: '`@export_file`, `@export_file_path`, `@export_dir`, ...',
      note: '`@export_file()` needs its parentheses. `@export_global_file` and `@export_global_dir` work in `@tool` scripts only, as in Godot.',
      cases: {
        file: exported(
          "@export_file('*.txt', '*.md') v: string = '';",
          'String',
          'FILE',
          '*.txt,*.md',
          "@export_file('*.txt', '*.md') var v: String = ''",
        ),
        file_without_filter: exported(
          "@export_file() v: string = '';",
          'String',
          'FILE',
          '',
          "@export_file var v: String = ''",
        ),
        list_of_files: exported(
          "@export_file('*.json') v: string[] = [];",
          'Array',
          'TYPE_STRING',
          '4/13:*.json',
          "@export_file('*.json') var v: Array[String] = []",
        ),
        file_path: exported(
          "@export_file_path('*.txt') v: string = '';",
          'String',
          'FILE_PATH',
          '*.txt',
          "@export_file_path('*.txt') var v: String = ''",
        ),
        dir: exported(
          "@export_dir v: string = '';",
          'String',
          'DIR',
          '',
          "@export_dir var v: String = ''",
        ),
        global_file: inTool(
          "@export_global_file('*.png') v: string = '';",
          'GLOBAL_FILE',
          '*.png',
        ),
        global_dir: inTool(
          "@export_global_dir v: string = '';",
          'GLOBAL_DIR',
          '',
        ),
      },
    },
    gd_export_enum: {
      name: '`@export_enum`',
      cases: {
        int: exported(
          "@export_enum('Slow:30', 'Fast:60') v: int = 30;",
          'int',
          'ENUM',
          'Slow:30,Fast:60',
          "@export_enum('Slow:30', 'Fast:60') var v: int = 30",
        ),
        string: exported(
          "@export_enum('Ann', 'Bo') v: string = 'Ann';",
          'String',
          'ENUM',
          'Ann,Bo',
          "@export_enum('Ann', 'Bo') var v: String = 'Ann'",
        ),
        list: exported(
          "@export_enum('Ann', 'Bo') v: string[] = [];",
          'Array',
          'TYPE_STRING',
          '4/2:Ann,Bo',
          "@export_enum('Ann', 'Bo') var v: Array[String] = []",
        ),
        union_type: exported(
          "@export_enum('ann', 'bo') v: 'ann' | 'bo' = 'ann';",
          'String',
          'ENUM',
          'ann,bo',
          "@export_enum('ann', 'bo') var v: String = 'ann'",
        ),
      },
    },
    gd_export_exp_easing: {
      name: '`@export_exp_easing`',
      note: 'Needs parentheses also without arguments: `@export_exp_easing()`.',
      cases: {
        bare: exported(
          '@export_exp_easing() v: float = 1;',
          'float',
          'EXP_EASING',
          '',
          '@export_exp_easing var v: float = 1',
        ),
        hints: exported(
          "@export_exp_easing('attenuation', 'positive_only') v: float = 1;",
          'float',
          'EXP_EASING',
          'attenuation,positive_only',
          "@export_exp_easing('attenuation', 'positive_only') var v: float = 1",
        ),
      },
    },
    gd_export_flags: {
      name: '`@export_flags`',
      cases: {
        flags: exported(
          "@export_flags('Self:4', 'Allies:8') v: int = 4;",
          'int',
          'FLAGS',
          'Self:4,Allies:8',
          "@export_flags('Self:4', 'Allies:8') var v: int = 4",
        ),
        no_values: exported(
          "@export_flags('Fire', 'Water') v: int = 0;",
          'int',
          'FLAGS',
          'Fire,Water',
          "@export_flags('Fire', 'Water') var v: int = 0",
        ),
        used: godot(
          [true, false, 6],
          {
            run: 'this.v |= 2;\nreturn [(this.v & 4) !== 0, (this.v & 1) !== 0, this.v];',
            members: "  @export_flags('Fire', 'Water', 'Earth') v: int = 4;",
          },
          'v |= 2\nreturn [v & 4 != 0, v & 1 != 0, v]',
          "@export_flags('Fire', 'Water', 'Earth') var v: int = 4",
        ),
      },
    },
    gd_export_flags_layers: {
      name: '`@export_flags_2d_physics` and the other layers',
      cases: layerCases,
    },
    gd_export_multiline: {
      name: '`@export_multiline`',
      note: 'Needs parentheses also without arguments: `@export_multiline()`.',
      cases: {
        bare: exported(
          "@export_multiline() v: string = 'a\\nb';",
          'String',
          'MULTILINE_TEXT',
          '',
          "@export_multiline var v: String = 'a\\nb'",
        ),
        hint: exported(
          "@export_multiline('monospace') v: string = '';",
          'String',
          'MULTILINE_TEXT',
          'monospace',
          "@export_multiline('monospace') var v: String = ''",
        ),
        template_as_value: godot(
          'a\n  "b"',
          {
            run: 'return this.v;',
            members: '  @export_multiline() v: string = `a\n  "b"`;',
          },
          'return v',
          '@export_multiline var v: String = \'a\\n  "b"\'',
        ),
      },
    },
    gd_export_node_path: {
      name: '`@export_node_path`',
      note: 'Needs parentheses also without arguments: `@export_node_path()`.',
      cases: {
        types: exported(
          "@export_node_path('Button', 'TouchScreenButton') v: NodePath = NodePath('');",
          'NodePath',
          'NODE_PATH_VALID_TYPES',
          'Button,TouchScreenButton',
          "@export_node_path('Button', 'TouchScreenButton') var v: NodePath = ^''",
        ),
        bare: exported(
          "@export_node_path() v: NodePath = NodePath('');",
          'NodePath',
          'NODE_PATH_VALID_TYPES',
          '',
          "@export_node_path var v: NodePath = ^''",
        ),
        without_value: exported(
          "@export_node_path('Button') v!: NodePath;",
          'NodePath',
          'NODE_PATH_VALID_TYPES',
          'Button',
          "@export_node_path('Button') var v: NodePath",
        ),
      },
    },
    gd_export_placeholder: {
      name: '`@export_placeholder`',
      cases: {
        property: exported(
          "@export_placeholder('Name') v: string = '';",
          'String',
          'PLACEHOLDER_TEXT',
          'Name',
          "@export_placeholder('Name') var v: String = ''",
        ),
      },
    },
    gd_export_range: {
      name: '`@export_range`',
      note: 'The limits hold in the inspector only: code can set any value.',
      cases: {
        int: exported(
          '@export_range(0, 20) v: int = 5;',
          'int',
          'RANGE',
          '0.0,20.0',
          '@export_range(0, 20) var v: int = 5',
        ),
        float_step: exported(
          '@export_range(-10, 20, 0.2) v: float = 5;',
          'float',
          'RANGE',
          '-10.0,20.0,0.2',
          '@export_range(-10, 20, 0.2) var v: float = 5',
        ),
        hints: exported(
          "@export_range(0, 100, 1, 'or_less', 'or_greater', 'suffix:m') v: int = 5;",
          'int',
          'RANGE',
          '0.0,100.0,1.0,or_less,or_greater,suffix:m',
          "@export_range(0, 100, 1, 'or_less', 'or_greater', 'suffix:m') var v: int = 5",
        ),
        constant_as_limit: godot(
          ['int', true, '0.0,9.0', true, true],
          {
            run: "return this.info('v', PropertyHint.PROPERTY_HINT_RANGE);",
            members: `  @export_range(0, $C.MAX) v: int = 5;\n${INFO}`,
            namespace: '  export const MAX = 9;',
          },
          "return info('v', PROPERTY_HINT_RANGE)",
          `const MAX = 9\n@export_range(0, MAX) var v: int = 5\n${GD_INFO}`,
        ),
        whole_default_and_limits: godot(
          [2.5, 99],
          {
            run: 'let half = this.v / 2;\nthis.v = 99;\nreturn [half, this.v];',
            members: '  @export_range(0, 10) v: float = 5;',
          },
          'var half = v / 2\nv = 99\nreturn [half, v]',
          '@export_range(0, 10) var v: float = 5',
        ),
        whole_number_without_type: likeJavaScript(2.5, {
          run: 'return this.v / 2;',
          members: '  @export_range(0, 10) v = 5;',
        }),
      },
    },
    gd_export_storage: {
      name: '`@export_storage`',
      note: 'Saved, and not shown in the inspector.',
      cases: {
        property: exported(
          '@export_storage v: int = 1;',
          'int',
          'NONE',
          '',
          '@export_storage var v: int = 1',
          false,
        ),
        duplicated: godot(
          [5, 1],
          {
            run: 'let r = new $C.Data();\nr.a = 5; r.b = 5;\nlet d = r.duplicate() as $C.Data;\nreturn [d.a, d.b];',
            namespace:
              '  export class Data extends Resource {\n    @export_storage a: int = 1;\n    b: int = 1;\n  }',
          },
          'var r = Data.new()\nr.a = 5\nr.b = 5\nvar d = r.duplicate()\nreturn [d.a, d.b]',
          'class Data extends Resource:\n  @export_storage var a: int = 1\n  var b: int = 1',
        ),
      },
    },
    ...nodeAnnotations,
    gd_warning_ignore: {
      name: '`@warning_ignore`, `@warning_ignore_start`, `@warning_ignore_restore`',
      note: 'On a statement write `// @gd.eval: @warning_ignore("...")` above it.',
      cases: {
        method: godot(
          [true, 3],
          {
            run: `return [${SOURCE}.contains('@warning_ignore("unused_' + 'parameter")\\nfunc f'), this.f(1)];`,
            members:
              "  @warning_ignore('unused_parameter')\n  f(x: int): int {\n    return 3;\n  }",
          },
          NO_TWIN.output,
        ),
        statement: godot(
          [true, 3],
          {
            run: `
// @gd.eval: @warning_ignore("integer_division")
let half: int = 7 / 2;
return [${SOURCE}.contains('@warning_ignore("integer_' + 'division")\\n\\tvar half'), half];`,
          },
          NO_TWIN.output,
        ),
        start_and_restore: godot(
          [true, true, 1],
          {
            run: `return [${SOURCE}.contains('@warning_ignore_start("unused_' + 'variable")\\nvar a'), ${SOURCE}.contains('@warning_ignore_restore("unused_' + 'variable")\\nvar b'), this.a];`,
            members:
              "  @warning_ignore_start('unused_variable')\n  a: int = 1;\n  @warning_ignore_restore('unused_variable')\n  b: int = 1;",
          },
          NO_TWIN.output,
        ),
      },
    },
  },
};
