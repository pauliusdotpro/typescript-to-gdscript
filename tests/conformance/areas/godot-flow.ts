import type { Area } from '../feature.ts';
import { godot, NO_TWIN, likeJavaScript } from './godot-shared.ts';

const keepsInt = (run: string, expect: unknown) =>
  likeJavaScript(expect, { run });
const loop = (code: string, expect: unknown, gdscript: string) =>
  godot(
    expect,
    { run: `let r: unknown[] = [];\n${code}\nreturn r;` },
    `var r = []\n${gdscript}\nreturn r`,
  );

export const godotFlow: Area = {
  title: 'GDScript: global functions',
  section: 'godot',
  features: {
    gd_for: {
      name: '`range()`',
      note: "`for (let i of range(3))`; GDScript's `for i in 3` is refused.",
      cases: {
        end: loop(
          'for (let i of range(3)) r.append(i);',
          [0, 1, 2],
          'for i in range(3): r.append(i)',
        ),
        from_and_step: loop(
          'for (let i of range(1, 3)) r.append(i);\nfor (let i of range(8, 2, -2)) r.append(i);\nfor (let i of range(3, 1)) r.append(i);',
          [1, 2, 8, 6, 4],
          'for i in range(1, 3): r.append(i)\nfor i in range(8, 2, -2): r.append(i)\nfor i in range(3, 1): r.append(i)',
        ),
        list_changes_while_looping: loop(
          'let list: int[] = [1, 2];\nfor (let i of range(list.size())) { list.append(i); r.append(i); }\nr.append(list.size());',
          [0, 1, 4],
          'var list = [1, 2]\nfor i in range(list.size()):\n  list.append(i)\n  r.append(i)\nr.append(list.size())',
        ),
        loop_variable_assigned: loop(
          'for (let i of range(3)) {\n  i += 10;\n  r.append(i);\n}',
          [10, 11, 12],
          'for i in range(3):\n  i += 10\n  r.append(i)',
        ),
        as_array: godot(
          [[0, 1, 2], 3, 'int', true],
          {
            run: 'let a: int[] = range(3);\nthis.list = range(2);\nreturn [a, range(1, 4).back(), type_string(gd.typeof(a[0])), this.list.is_typed()];',
            members: '  list: int[] = [];',
          },
          'var a: Array[int] = []\na.assign(range(3))\nlist.assign(range(2))\nreturn [a, range(1, 4).back(), type_string(typeof(a[0])), list.is_typed()]',
          'var list: Array[int] = []',
        ),
        captured_in_lambda: loop(
          'let fs: (() => int)[] = [];\nfor (let i of range(3)) fs.append(() => i);\nfor (let f of fs) r.append(f());',
          [0, 1, 2],
          'var fs = []\nfor i in range(3): fs.append(func(): return i)\nfor f in fs: r.append(f.call())',
        ),
        half: keepsInt(
          'let r: float[] = [];\nfor (let i of range(3)) r.append(i / 2);\nreturn r;',
          [0, 0.5, 1],
        ),
      },
    },
    gd_global_functions: {
      name: 'Math functions for any number: `abs`, `min`, `max`, `clamp`, `round`, ...',
      note: 'They give an `int` for ints and a `float` for floats.',
      cases: {
        floats: godot(
          [2.5, 1.5, 3.5, 2, -1, 0.5, 7.5],
          {
            run: 'return [abs(-2.5), min(3.5, 1.5), max(3.5, 1.5, 0.5), round(2.4), sign(-2.5), wrap(5.5, 0.0, 5.0), snapped(7.4, 2.5)];',
          },
          'return [abs(-2.5), min(3.5, 1.5), max(3.5, 1.5, 0.5), round(2.4), sign(-2.5), wrap(5.5, 0.0, 5.0), snapped(7.4, 2.5)]',
        ),
        vectors: godot(
          ['(1.0, 2.0)', '(1, 2)', '(2.0, 3.0)', '(0.5, 0.5)'],
          {
            run: 'return [str(abs(Vector2(-1, 2))), str(abs(Vector2i(-1, 2))), str(ceil(Vector2(1.5, 2.5))), str(lerp(Vector2.ZERO, Vector2.ONE, 0.5))];',
          },
          'return [str(abs(Vector2(-1, 2))), str(abs(Vector2i(-1, 2))), str(ceil(Vector2(1.5, 2.5))), str(lerp(Vector2.ZERO, Vector2.ONE, 0.5))]',
        ),
        float_place: godot(
          [2.5, 1.5],
          {
            run: 'let n: int = -5; let a: float = abs(n);\nreturn [a / 2, this.half(max(1, 3))];',
            members: '  half(x: float): float {\n    return x / 2;\n  }',
          },
          'var n = -5\nvar a: float = abs(n)\nreturn [a / 2, half(max(1, 3))]',
          'func half(x: float):\n  return x / 2',
        ),
        mixed: godot(
          ['float', 'int'],
          {
            run: 'return [type_string(gd.typeof(max(1.5, 1))), type_string(gd.typeof(max(1.5, 2)))];',
          },
          'return [type_string(typeof(max(1.5, 1))), type_string(typeof(max(1.5, 2)))]',
        ),
        abs_of_int: keepsInt('let n: int = -5;\nreturn abs(n) / 2;', 2.5),
        clamp_of_ints: keepsInt(
          'let n: int = 5;\nreturn [clamp(n, 0, 3) / 2, min(n, 3) / 2, max(n, 3) / 2, wrap(n, 0, 6) / 2];',
          [1.5, 1.5, 2.5, 2.5],
        ),
        round_of_int: keepsInt(
          'let n: int = 5;\nreturn [round(n) / 2, floor(n) / 2, ceil(n) / 2, snapped(n, 1) / 2];',
          [2.5, 2.5, 2.5, 2.5],
        ),
      },
    },
    gd_math_typed: {
      name: 'Math functions for one type: `absf`, `maxi`, `lerpf`, `floori`, ...',
      note: 'Those that end in `f` give a `float`, those that end in `i` an `int`.',
      cases: {
        results: godot(
          [5, 2, 0.5, 10, 3.5, true, 2.5],
          {
            run: 'let n: int = -5;\nreturn [absi(n), floori(2.7), lerpf(0, 1, 0.5), clampi(50, 0, 10), maxf(3.5, 1), is_equal_approx(0.1 + 0.2, 0.3), absf(n) / 2];',
          },
          'var n = -5\nreturn [absi(n), floori(2.7), lerpf(0, 1, 0.5), clampi(50, 0, 10), maxf(3.5, 1), is_equal_approx(0.1 + 0.2, 0.3), absf(n) / 2]',
        ),
        negative: godot(
          [-3, -2, -2, 2, 1.5, -1, -1.5],
          {
            run: 'return [floori(-2.5), ceili(-2.5), int(-2.5), posmod(-1, 3), fposmod(-0.5, 2), -1 % 3, fmod(-1.5, 2)];',
          },
          'return [floori(-2.5), ceili(-2.5), int(-2.5), posmod(-1, 3), fposmod(-0.5, 2), -1 % 3, fmod(-1.5, 2)]',
        ),
        rounding_half: godot(
          [3, -3, 4, 1],
          {
            run: 'return [roundi(2.5), roundi(-2.5), roundi(3.5), roundi(0.5)];',
          },
          'return [roundi(2.5), roundi(-2.5), roundi(3.5), roundi(0.5)]',
        ),
        not_a_number: godot(
          [true, true, true, '<NaN>', '<Infinity>'],
          {
            run: 'return [is_nan(sqrt(-1)), is_nan(NAN), is_inf(INF), acos(2) * 0 + NAN, -log(0)];',
          },
          'return [is_nan(sqrt(-1)), is_nan(NAN), is_inf(INF), acos(2) * 0 + NAN, -log(0)]',
        ),
        fraction_for_int: {
          ...godot(
            2.5,
            { run: 'let f: float = 2.5;\nreturn maxi(f, 1);' },
            NO_TWIN.numbers,
          ),
          status: 'warned',
          says: 'may have a fraction',
          gives: 2,
        },
        constants: godot(
          [true, true, 3.141592653589793],
          { run: 'return [TAU === 2 * PI, PI > 3.14, PI];' },
          'return [TAU == 2 * PI, PI > 3.14, PI]',
        ),
        as_callable: godot(
          [5, [1, 2]],
          {
            run: 'let f = absi;\nlet list: int[] = [-1, -2];\nreturn [f(-5), list.map(absi)];',
          },
          'var f = absi\nreturn [f.call(-5), [-1, -2].map(absi)]',
        ),
        floori_divided: likeJavaScript(1.5, {
          run: 'let a: float = 3.2;\nreturn floori(a) / 2;',
        }),
        floats_from_ints: godot(
          [2.5, 0.5, 0.5, 0.25, 1.5],
          {
            run: 'let a: int = 5; let two: int = 2; let nine: int = 9;\nreturn [lerp(0, a, 0.5), remap(a, 0, 10, 0, 1), inverse_lerp(0, 10, a), pow(two, -2), sqrt(nine) / 2];',
          },
          'var a = 5\nreturn [lerp(0, a, 0.5), remap(a, 0, 10, 0, 1), inverse_lerp(0, 10, a), pow(2, -2), sqrt(9) / 2]',
        ),
      },
    },
    gd_random: {
      name: '`randi`, `randf_range`, `seed`, ...',
      cases: {
        in_range: godot(
          [true, true, true],
          {
            run: `
let ok = [true, true, true];
for (let _i of range(200)) {
  let a = randi_range(1, 3); let b = randf_range(-1, 1); let c = randf();
  if (a < 1 || a > 3) ok[0] = false;
  if (b < -1 || b > 1) ok[1] = false;
  if (c < 0 || c > 1) ok[2] = false;
}
return ok;`,
          },
          { none: 'compares nothing' },
        ),
        seeded: godot(
          [true, true],
          {
            run: 'seed(5);\nlet a = [randi(), randi_range(0, 1000)];\nseed(5);\nlet b = [randi(), randi_range(0, 1000)];\nlet g = new RandomNumberGenerator();\ng.seed = 7;\nlet c = g.randi();\ng.seed = 7;\nreturn [a[0] === b[0] && a[1] === b[1], c === g.randi()];',
          },
          'seed(5)\nvar a = [randi(), randi_range(0, 1000)]\nseed(5)\nvar b = [randi(), randi_range(0, 1000)]\nvar g = RandomNumberGenerator.new()\ng.seed = 7\nvar c = g.randi()\ng.seed = 7\nreturn [a == b, c == g.randi()]',
        ),
        half_of_int: keepsInt(
          'seed(1);\nlet n = randi_range(5, 5);\nreturn n / 2;',
          2.5,
        ),
      },
    },
    gd_convert_functions: {
      name: '`str`, `str_to_var`, `var_to_str`, `type_convert`, ...',
      cases: {
        convert: godot(
          ['5', 5, [1, 2], 'int', 5, 2.5],
          {
            run: "return [str(5), str_to_var('5'), str_to_var(var_to_str([1, 2])), type_string(Variant.Type.TYPE_INT), type_convert('5', Variant.Type.TYPE_INT), (type_convert('5', Variant.Type.TYPE_FLOAT) as float) / 2];",
          },
          "return [str(5), str_to_var('5'), str_to_var(var_to_str([1, 2])), type_string(TYPE_INT), type_convert('5', TYPE_INT), type_convert('5', TYPE_FLOAT) / 2]",
        ),
        text_of_values: godot(
          [
            '1.0',
            '<null>',
            '[1, "a"]',
            '{ "a": 1 }',
            'true',
            '(1.0, 2.0)',
            'ab1',
            'nan',
          ],
          {
            run: "let n: unknown = null;\nreturn [str(1.0), str(n), str([1, 'a']), str({ a: 1 }), str(true), str(Vector2(1, 2)), str('a', 'b', 1), str(NAN)];",
          },
          "return [str(1.0), str(null), str([1, 'a']), str({'a': 1}), str(true), str(Vector2(1, 2)), str('a', 'b', 1), str(NAN)]",
        ),
        bytes: godot(
          [true, 'Vector2i(1, 2)', 3],
          {
            run: "let d: Dictionary = { a: [1, 2.5] };\nreturn [gd.ops.eq(bytes_to_var(var_to_bytes(d)), d), var_to_str(Vector2i(1, 2)), len('a😀b')];",
          },
          "var d = {a = [1, 2.5]}\nreturn [bytes_to_var(var_to_bytes(d)) == d, var_to_str(Vector2i(1, 2)), len('a😀b')]",
        ),
        int_from_text: godot(
          [12, 0, -5, 1.5, 0],
          {
            run: "return [int('12abc'), int('abc'), int('-5'), float('1.5x'), float('x')];",
          },
          "return [int('12abc'), int('abc'), int('-5'), float('1.5x'), float('x')]",
        ),
      },
    },
  },
};
