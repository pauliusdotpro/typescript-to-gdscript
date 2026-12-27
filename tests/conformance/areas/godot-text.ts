import type { Area } from '../feature.ts';
import { godot, NO_TWIN, refused } from './godot-shared.ts';

export const godotText: Area = {
  title: 'GDScript: names, paths and formatted text',
  section: 'godot',
  features: {
    gd_string_name: {
      name: '`StringName`, `&"name"`',
      note: "Write `StringName('name')`, and `string` as the type of variables.",
      cases: {
        literal: godot(
          ['StringName', 'String', true, true],
          {
            run: "let n = StringName('a');\nreturn [type_string(gd.typeof(n)), type_string(gd.typeof('a')), n === 'a', this.has_method('run')];",
          },
          "var n = &'a'\nreturn [type_string(typeof(n)), type_string(typeof('a')), n == 'a', has_method('run')]",
        ),
        typed_field: godot(
          'StringName',
          {
            run: 'return type_string(gd.typeof(this.n));',
            members: "  n: StringName = 'a';",
          },
          'return type_string(typeof(n))',
          "var n: StringName = 'a'",
        ),
        methods: godot(
          ['AB', 2, 'b', 'ab!', ['a', 'b']],
          {
            run: "let n = StringName('ab');\nreturn [n.to_upper(), n.length(), n.right(1), `${n}!`, StringName('a,b').split(',')];",
          },
          "var n = &'ab'\nreturn [n.to_upper(), n.length(), n.right(1), n + '!', (&'a,b').split(',')]",
        ),
        as_dictionary_key: godot(
          [1, 1, true],
          {
            run: "let d: Dictionary = {};\nd[StringName('a')] = 1;\nd['a'] = 1;\nreturn [d.get('a'), d.size(), 'a' in d];",
          },
          "var d = {}\nd[&'a'] = 1\nd['a'] = 1\nreturn [d.get('a'), d.size(), 'a' in d]",
        ),
        node_name: godot(
          [true, 'Part!'],
          {
            base: 'Node',
            run: "this.name = 'Part';\nlet n: string = this.name;\nreturn [this.name === 'Part', n + '!'];",
          },
          "name = 'Part'\nvar n: String = name\nreturn [name == 'Part', n + '!']",
        ),
        typed_variable_as_argument: refused(
          'typescript',
          "'String' is not assignable to parameter of type 'string'",
          {
            base: 'Node',
            run: "let n: StringName = 'a';\nthis.set_name(n);\nreturn 1;",
          },
        ),
      },
    },
    gd_node_path: {
      name: '`NodePath`, `^"Node/Label"`',
      note: "`NodePath('Node/Label')`.",
      cases: {
        parts: godot(
          [2, 'Label', 'text', 'NodePath', false, true],
          {
            run: "let p = NodePath('Node/Label:text');\nreturn [p.get_name_count(), str(p.get_name(1)), str(p.get_subname(0)), type_string(gd.typeof(p)), p.is_absolute(), NodePath('').is_empty()];",
          },
          "var p = ^'Node/Label:text'\nreturn [p.get_name_count(), str(p.get_name(1)), str(p.get_subname(0)), type_string(typeof(p)), p.is_absolute(), (^'').is_empty()]",
        ),
        to_text: godot(
          ['A/B', 'A/B!', true],
          {
            run: "let p = NodePath('A/B');\nreturn [str(p), `${p}!`, String(p) === 'A/B'];",
          },
          "var p = ^'A/B'\nreturn [str(p), str(p) + '!', String(p) == 'A/B']",
        ),
        from_string: refused('typescript', 'not assignable to type', {
          run: "let p: NodePath = 'Node/Label';\nreturn p;",
        }),
        of_a_node: godot(
          ['A/B', true],
          {
            base: 'Node',
            run: "let a = new Node(); a.name = 'A'; let b = new Node(); b.name = 'B';\nthis.add_child(a); a.add_child(b);\nlet p = this.get_path_to(b);\nreturn [str(p), this.get_node(p) === b];",
          },
          "var a = Node.new()\na.name = 'A'\nvar b = Node.new()\nb.name = 'B'\nadd_child(a)\na.add_child(b)\nvar p = get_path_to(b)\nreturn [str(p), get_node(p) == b]",
        ),
      },
    },
    gd_format_percent: {
      name: 'Format strings with `%`',
      note: "`gd.ops.rem('%02d of %.1f', [a, b])`.",
      cases: {
        gd_ops_rem: godot(
          ['hp 05 of 10.50', '    7', '100%', 'a-b', '+3', 'ff', '3', '2.50'],
          {
            run: "let hp: int = 5; let of: float = 10.5; let n: int = 2;\nreturn [gd.ops.rem('hp %02d of %.2f', [hp, of]), gd.ops.rem('%5d', 7), gd.ops.rem('%d%%', 100), gd.ops.rem('%s-%s', ['a', 'b']), gd.ops.rem('%+d', 3), gd.ops.rem('%x', 255), gd.ops.rem('%d', 3.9), gd.ops.rem('%.2f', n + 0.5)];",
          },
          "return ['hp %02d of %.2f' % [5, 10.5], '%5d' % 7, '%d%%' % 100, '%s-%s' % ['a', 'b'], '%+d' % 3, '%x' % 255, '%d' % 3.9, '%.2f' % 2.5]",
        ),
        percent_sign: refused(
          'typescript',
          'left-hand side of an arithmetic operation',
          { run: "return 'hp %d' % 5;" },
        ),
        text_of_values: godot(
          ['3.0', '<null>', '[1, 2]', 'true'],
          {
            run: "let f: float = 3; let none: unknown = null;\nreturn [gd.ops.rem('%s', f), gd.ops.rem('%s', [none]), gd.ops.rem('%s', [[1, 2]]), gd.ops.rem('%s', true)];",
          },
          "var f: float = 3\nreturn ['%s' % f, '%s' % [null], '%s' % [[1, 2]], '%s' % true]",
        ),
        too_few_values: {
          ...godot(
            'a %s',
            { run: "return gd.ops.rem('%s %s', ['a']);" },
            { none: 'GDScript stops as well' },
          ),
          status: 'fails',
          says: 'not enough arguments',
          why: 'a format string with more places than values stops the function',
        },
        eval: godot(
          'hp 05',
          {
            run: 'let hp: int = 5;\nreturn gd.eval<string>(\'"hp %02d" % hp\');',
          },
          "var hp = 5\nreturn 'hp %02d' % hp",
        ),
      },
    },
    gd_format_method: {
      name: '`String.format`',
      cases: {
        array: godot(
          ['Hi Bo, 3', 'BoBo {1}'],
          {
            run: "return ['Hi {0}, {1}'.format(['Bo', 3]), '{0}{0} {1}'.format(['Bo'])];",
          },
          "return ['Hi {0}, {1}'.format(['Bo', 3]), '{0}{0} {1}'.format(['Bo'])]",
        ),
        dictionary: godot(
          ['Hi Bo', 'Hi Al'],
          {
            run: "let d = { name: 'Al' };\nreturn ['Hi {name}'.format({ name: 'Bo' }), 'Hi {name}'.format(d)];",
          },
          "var d = {'name': 'Al'}\nreturn ['Hi {name}'.format({'name': 'Bo'}), 'Hi {name}'.format(d)]",
        ),
        placeholder: godot(
          'Hi Bo',
          { run: "return 'Hi <0>'.format(['Bo'], '<_>');" },
          "return 'Hi <0>'.format(['Bo'], '<_>')",
        ),
        whole_float: godot(
          ['3.0', '3'],
          {
            run: "let f: float = 3; let i: int = 3;\nreturn ['{0}'.format([f]), '{0}'.format([i])];",
          },
          "var f: float = 3\nvar i: int = 3\nreturn ['{0}'.format([f]), '{0}'.format([i])]",
        ),
      },
    },
    gd_number_to_text: {
      name: '`String.num`, `pad_zeros`, `pad_decimals`, `lpad`',
      cases: {
        results: godot(
          ['0005', '3.10', '   7', '3.14', 'ff', '3.0', '1.5'],
          {
            run: 'let f: float = 3;\nreturn [str(5).pad_zeros(4), str(3.1).pad_decimals(2), str(7).lpad(4), String.num(3.14159, 2), String.num_int64(255, 16), String.num(f), String.num(1.5, 3)];',
          },
          'var f: float = 3\nreturn [str(5).pad_zeros(4), str(3.1).pad_decimals(2), str(7).lpad(4), String.num(3.14159, 2), String.num_int64(255, 16), String.num(f), String.num(1.5, 3)]',
        ),
        to_number: godot(
          [12, 1.5, 0, true, 0.5],
          {
            run: "let n = '1'.to_float();\nreturn ['12'.to_int(), '1.5'.to_float(), 'x'.to_int(), '12'.is_valid_int(), n / 2];",
          },
          "var n = '1'.to_float()\nreturn ['12'.to_int(), '1.5'.to_float(), 'x'.to_int(), '12'.is_valid_int(), n / 2]",
        ),
        int_divided: {
          ...godot(2.5, { run: "return '5'.to_int() / 2;" }, NO_TWIN.numbers),
        },
      },
    },
  },
};
