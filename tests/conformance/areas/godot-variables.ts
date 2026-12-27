import type { Area } from '../feature.ts';
import { godot, NO_TWIN, intDivision, likeJavaScript } from './godot-shared.ts';

const TYPE_OF = 'type_string(gd.typeof(x))';
const GD_TYPES = '.map(func(x): return type_string(typeof(x)))';

export const godotVariables: Area = {
  title: 'GDScript: types and engine objects',
  section: 'godot',
  features: {
    gd_var_typed: {
      name: '`int` and `float`',
      note: 'TypeScript has one number type, so write `int` or `float`. `number` is a `float`.',
      cases: {
        converts: godot(
          ['int', 'float', 'String', 'bool', 'float'],
          {
            run: `return [this.i, this.f, this.s, this.b, this.n].map((x: any) => ${TYPE_OF});`,
            members:
              "  i: int = 3;\n  f: float = 3;\n  s: string = '';\n  b: boolean = false;\n  n: number = 3;",
          },
          `return [i, f, s, b, n]${GD_TYPES}`,
          "var i: int = 3\nvar f: float = 3\nvar s: String = ''\nvar b: bool = false\nvar n: float = 3",
        ),
        defaults: godot(
          [0, 0, '', false, [], 0, null],
          {
            run: 'return [this.i, this.f, this.s, this.b, this.l, this.v.x, this.o];',
            members:
              '  i!: int;\n  f!: float;\n  s!: string;\n  b!: boolean;\n  l!: int[];\n  v!: Vector2;\n  o!: Node;',
          },
          'return [i, f, s, b, l, v.x, o]',
          'var i: int\nvar f: float\nvar s: String\nvar b: bool\nvar l: Array[int]\nvar v: Vector2\nvar o: Node',
        ),
        float_everywhere: godot(
          [0.5, 1.5, 2.5, 3.5, 4.5],
          {
            run: `
let local: float = 1;
let through = (x: float) => x / 2;
return [local / 2, this.field / 2, this.half(5), through(7), this.give() / 2];`,
            members:
              '  field: float = 3;\n  half(x: float): float {\n    return x / 2;\n  }\n  give(): float {\n    return 9;\n  }',
          },
          'var local: float = 1\nvar pass_on = func(x: float): return x / 2\nreturn [local / 2, field / 2, half(5), pass_on.call(7), give() / 2]',
          'var field: float = 3\nfunc half(x: float) -> float:\n  return x / 2\nfunc give() -> float:\n  return 9',
        ),
        no_type_holds_int: {
          ...godot(
            [5, 2.5],
            {
              run: 'return [this.a, this.a / 2];',
              members: '  a = 5;',
            },
            NO_TWIN.numbers,
          ),
        },
        fraction_into_int: {
          ...godot(
            [2.75, 3.5],
            {
              run: 'let f: float = 2.75; let i: int = f;\nthis.n = 3.5;\nreturn [i, this.n];',
              members: '  n: int = 0;',
            },
            NO_TWIN.numbers,
          ),
          status: 'warned',
          says: 'may have a fraction',
          gives: [2, 3],
        },
        limits: godot(
          ['9223372036854775807', true, 0.30000000000000004],
          {
            run: 'let big: int = 9223372036854775807;\nreturn [str(big), big + 1 < 0, 0.1 + 0.2];',
          },
          'var big: int = 9223372036854775807\nreturn [str(big), big + 1 < 0, 0.1 + 0.2]',
        ),
        nullable: godot(
          [null, 5, 2.5],
          {
            run: 'let first = this.n;\nthis.n = 5;\nlet f: float | null = 5;\nreturn [first, this.n, f / 2];',
            members: '  n: int | null = null;',
          },
          'var first = n\nn = 5\nvar f = 5.0\nreturn [first, n, f / 2]',
          'var n = null',
        ),
      },
    },
    gd_enum_engine: {
      name: 'Engine enums',
      note: 'Write `Node.ProcessMode.PROCESS_MODE_ALWAYS` or `Node.PROCESS_MODE_ALWAYS`, and global ones as `Key.KEY_A`.',
      cases: {
        written: godot(
          [4194305, 3, 3, 0, 5],
          {
            run: 'return [Key.KEY_ESCAPE, Node.ProcessMode.PROCESS_MODE_ALWAYS, Node.PROCESS_MODE_ALWAYS, Error.OK, Variant.Type.TYPE_VECTOR2];',
          },
          'return [KEY_ESCAPE, Node.ProcessMode.PROCESS_MODE_ALWAYS, Node.PROCESS_MODE_ALWAYS, OK, TYPE_VECTOR2]',
        ),
        typed_property: godot(
          [4, true, 4],
          {
            base: 'Node',
            run: 'let mode: Node.ProcessMode = Node.ProcessMode.PROCESS_MODE_DISABLED;\nthis.process_mode = mode;\nreturn [this.process_mode, this.process_mode === Node.PROCESS_MODE_DISABLED, this.PROCESS_MODE_DISABLED];',
          },
          'var mode: Node.ProcessMode = Node.PROCESS_MODE_DISABLED\nprocess_mode = mode\nreturn [process_mode, process_mode == Node.PROCESS_MODE_DISABLED, PROCESS_MODE_DISABLED]',
        ),
        flags: godot(
          [3, true, false],
          {
            run: 'let m: int = MouseButtonMask.MOUSE_BUTTON_MASK_LEFT | MouseButtonMask.MOUSE_BUTTON_MASK_RIGHT;\nreturn [m, (m & MouseButtonMask.MOUSE_BUTTON_MASK_LEFT) !== 0, (m & MouseButtonMask.MOUSE_BUTTON_MASK_MIDDLE) !== 0];',
          },
          'var m = MOUSE_BUTTON_MASK_LEFT | MOUSE_BUTTON_MASK_RIGHT\nreturn [m, m & MOUSE_BUTTON_MASK_LEFT != 0, m & MOUSE_BUTTON_MASK_MIDDLE != 0]',
        ),
        in_switch_and_dictionary: godot(
          ['always', 'other', 'esc'],
          {
            run: 'let d = gd.dict<Key, string>([[Key.KEY_ESCAPE, "esc"]]);\nreturn [this.f(Node.ProcessMode.PROCESS_MODE_ALWAYS), this.f(Node.ProcessMode.PROCESS_MODE_INHERIT), d.get(Key.KEY_ESCAPE)];',
            members:
              "  f(m: Node.ProcessMode): string {\n    switch (m) {\n      case Node.ProcessMode.PROCESS_MODE_ALWAYS:\n        return 'always';\n      default:\n        return 'other';\n    }\n  }",
          },
          "var d = {KEY_ESCAPE: 'esc'}\nreturn [f(Node.PROCESS_MODE_ALWAYS), f(Node.PROCESS_MODE_INHERIT), d[KEY_ESCAPE]]",
          "func f(m):\n  match m:\n    Node.PROCESS_MODE_ALWAYS: return 'always'\n    _: return 'other'",
        ),
        default_value_and_static: godot(
          [1, 2],
          {
            run: 'return [this.f(), $C.kind];',
            members:
              '  static kind: HorizontalAlignment = HorizontalAlignment.HORIZONTAL_ALIGNMENT_RIGHT;\n  f(a: HorizontalAlignment = HorizontalAlignment.HORIZONTAL_ALIGNMENT_CENTER): int {\n    return a;\n  }',
          },
          'return [f(), kind]',
          'static var kind = HORIZONTAL_ALIGNMENT_RIGHT\nfunc f(a = HORIZONTAL_ALIGNMENT_CENTER):\n  return a',
        ),
        divided: likeJavaScript(0.5, {
          run: 'return MouseButton.MOUSE_BUTTON_LEFT / 2;',
        }),
      },
    },
    gd_engine_property: {
      name: 'Properties of engine objects',
      note: 'An array or value type read from an engine object is a copy: change it, then assign it back.',
      cases: {
        read_and_write: godot(
          [0.5, 'hi', true, 3],
          {
            run: `
let t = new Timer(); t.wait_time = 1; t.one_shot = true;
let l = new Label(); l.text = 'hi'; l.max_lines_visible = 3;
let r = [t.wait_time / 2, l.text, t.one_shot, l.max_lines_visible];
t.free(); l.free();
return r;`,
          },
          "var t = Timer.new()\nt.wait_time = 1\nt.one_shot = true\nvar l = Label.new()\nl.text = 'hi'\nl.max_lines_visible = 3\nvar r = [t.wait_time / 2, l.text, t.one_shot, l.max_lines_visible]\nt.free()\nl.free()\nreturn r",
        ),
        member_of_value_type: godot(
          [6, 2, 1.5, 0.25],
          {
            base: 'Node2D',
            run: 'this.position = Vector2(1, 2);\nthis.position.x += 5;\nthis.scale.y *= 1.5;\nthis.modulate.a = 0.25;\nreturn [this.position.x, this.position.y, this.scale.y, this.modulate.a];',
          },
          'position = Vector2(1, 2)\nposition.x += 5\nscale.y *= 1.5\nmodulate.a = 0.25\nreturn [position.x, position.y, scale.y, modulate.a]',
        ),
        through_other_object: godot(
          [7, 9],
          {
            base: 'Node2D',
            run: `
let part = new Node2D();
this.add_child(part);
part.position.x = 7;
(this.get_child(0) as Node2D).position.y = 9;
return [part.position.x, part.position.y];`,
          },
          'var part = Node2D.new()\nadd_child(part)\npart.position.x = 7\nget_child(0).position.y = 9\nreturn [part.position.x, part.position.y]',
        ),
        array_assigned_back: godot(
          [1, 5],
          {
            run: 'let line = new Line2D();\nlet points = line.points;\npoints.append(Vector2(5, 2));\nline.points = points;\nlet r = [line.points.size(), line.points[0]!.x];\nline.free();\nreturn r;',
          },
          'var line = Line2D.new()\nvar points = line.points\npoints.append(Vector2(5, 2))\nline.points = points\nvar r = [line.points.size(), line.points[0].x]\nline.free()\nreturn r',
        ),
        array_append: {
          ...godot(
            1,
            {
              run: 'let line = new Line2D();\nline.points.append(Vector2(1, 2));\nlet n = line.points.size();\nline.free();\nreturn n;',
            },
            { none: 'GDScript loses it as well' },
          ),
        },
        array_element: {
          ...godot(
            5,
            {
              run: 'let line = new Line2D();\nline.points = PackedVector2Array([Vector2(1, 2)]);\nline.points[0] = Vector2(5, 5);\nlet x = line.points[0]!.x;\nline.free();\nreturn x;',
            },
            { none: 'GDScript loses it as well' },
          ),
        },
        array_part_of_an_element: {
          ...godot(
            [6, 2],
            {
              run: 'let line = new Line2D();\nline.points = PackedVector2Array([Vector2(1, 2)]);\nline.points[0]!.x += 5;\nlet r = [line.points[0]!.x, line.points[0]!.y];\nline.free();\nreturn r;',
            },
            { none: 'GDScript loses it as well' },
          ),
        },
        array_changed_by_the_argument: {
          ...godot(
            [1, 2],
            {
              run: 'let line = new Line2D();\nthis.of(line).points.append(this.add(line));\nlet r = [line.points[0]!.x, line.points[1]!.x];\nline.free();\nreturn r;',
              members:
                '  of(line: Line2D): Line2D {\n    return line;\n  }\n  add(line: Line2D): Vector2 {\n    line.points.append(Vector2(1, 0));\n    return Vector2(2, 0);\n  }',
            },
            { none: 'GDScript loses it as well' },
          ),
        },
        array_or_dictionary_of_any_kind: {
          ...godot(
            [1, 1, true],
            {
              run: "let s = new Shortcut();\ns.events.append(new InputEventKey());\nlet n = new AnimationNodeOneShot();\nn.filters.append(NodePath('a'));\nlet f = new FontVariation();\nf.opentype_features['x'] = 1;\nreturn [s.events.size(), n.filters.size(), f.opentype_features.has('x')];",
            },
            { none: 'GDScript loses some of them as well' },
          ),
        },
        array_changed_as_a_value: {
          ...godot(
            2,
            {
              run: 'let line = new Line2D();\nlet done = line.points.append(Vector2(1, 2));\nline.free();\nreturn done;',
            },
            { none: 'GDScript loses it as well' },
          ),
          status: 'refused',
          by: 'converter',
          says: 'gives a copy, so this change is lost',
        },
        wrong_type_in_typings: {
          ...godot(
            0,
            {
              run: 'let d = new NavigationMeshSourceGeometryData3D();\nlet v: PackedVector3Array = d.vertices;\nreturn v.size();',
            },
            { none: 'is a mistake in the typings' },
          ),
          status: 'refused',
          by: 'typescript',
          says: "TS2741: Property '[__ops_mul]' is missing in type",
        },
        renamed_to_int: godot(
          2,
          {
            run: 'let i: int = 2.7;\nlet l = new Label();\nl.max_lines_visible = i;\nlet r = l.max_lines_visible;\nl.free();\nreturn r;',
          },
          'var i: int = 2.7\nvar l = Label.new()\nl.max_lines_visible = i\nvar r = l.max_lines_visible\nl.free()\nreturn r',
        ),
        sizes_divided: intDivision([1.5, '(1.5, 1.0)'], [1.5, '(1, 1)'], {
          run: 'let img = Image.create_empty(3, 2, false, Image.Format.FORMAT_RGBA8);\nreturn [img.get_width() / img.get_height(), str(gd.ops.div(img.get_size(), 2))];',
        }),
      },
    },
  },
};
