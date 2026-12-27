import type { Area, Feature, FeatureCase } from '../feature.ts';
import { godot, refused, NO_TWIN, likeJavaScript } from './godot-shared.ts';

/**
 * A list of expressions, in TypeScript and in GDScript, and the text of what
 * they give.
 */
function operators(
  type: string,
  note: string,
  setup: string,
  results: readonly (readonly [ts: string, gd: string, text: string])[],
  more: Record<string, FeatureCase> = {},
): Feature {
  const texts = (i: 0 | 1) => results.map((r) => `str(${r[i]})`).join(', ');
  return {
    name: `Operators of ${type}`,
    note,
    cases: {
      results: godot(
        results.map((r) => r[2]),
        { run: `${setup}\nreturn [${texts(0)}];` },
        `${setup.replaceAll('let ', 'var ').replaceAll('; ', '\n').replaceAll(';', '').replaceAll('this.', 'self.').replaceAll('new RefCounted()', 'RefCounted.new()')}\nreturn [${texts(1)}]`,
      ),
      ...more,
    },
  };
}

const VECTOR =
  '`gd.ops.add(a, b)`, `sub`, `mul`, `div`, `minus`, `lt`, ...; `===` compares the contents.';
const TRANSFORM = '`gd.ops.mul(a, b)`; `===` compares the contents.';
const COMPARED = 'Compare with `===` and `!==`.';

/** Whole numbers in every place of a call. */
const wholeNumbers = (type: string, setup: string) =>
  godot(
    ['0.5', '0.5', '1.5'],
    {
      run: `let n: int = 2; let three: int = 3;\nlet a = ${setup};\nreturn [str(gd.ops.div(a, n).x), str(gd.ops.div(a, 2).x), str(gd.ops.mul(gd.ops.mul(a, three), 0.5).x)];`,
    },
    `var n = 2\nvar three = 3\nvar a = ${setup}\nreturn [str((a / n).x), str((a / 2).x), str((a * three * 0.5).x)]`,
  );

/** What goes wrong with every vector of ints. */
const intVector = (
  type: string,
  made: string,
): Record<string, FeatureCase> => ({
  parts_divided: likeJavaScript(0.5, {
    run: `let v = ${made};\nreturn v.x / v.y;`,
  }),
  fraction_dropped: {
    ...godot(
      2.5,
      {
        run: `let f: float = 2.5;\nconst v: ${type} = gd.ops.mul(${made}, f);\nreturn v.x;`,
      },
      NO_TWIN.numbers,
    ),
    status: 'refused',
    by: 'typescript',
    says: 'is missing the following properties from type',
  },
  any_operand: godot(
    '2',
    { run: `let a: any = ${made};\nreturn str((a + a).x);` },
    `var a = ${made}\nreturn str((a + a).x)`,
  ),
});

export const godotOperators: Area = {
  title: 'GDScript: operators of engine types',
  section: 'godot',
  features: {
    gd_ops_vector2: operators(
      '`Vector2`',
      VECTOR,
      'let a = Vector2(1, 2); let b = Vector2(3, 4);',
      [
        ['gd.ops.add(a, b)', 'a + b', '(4.0, 6.0)'],
        ['gd.ops.sub(a, b)', 'a - b', '(-2.0, -2.0)'],
        ['gd.ops.mul(a, b)', 'a * b', '(3.0, 8.0)'],
        ['gd.ops.mul(a, 2)', 'a * 2', '(2.0, 4.0)'],
        ['gd.ops.mul(2, a)', '2 * a', '(2.0, 4.0)'],
        ['gd.ops.div(b, 2)', 'b / 2', '(1.5, 2.0)'],
        ['gd.ops.minus(a)', '-a', '(-1.0, -2.0)'],
        ['gd.ops.plus(a)', '+a', '(1.0, 2.0)'],
        ['gd.ops.lt(a, b)', 'a < b', 'true'],
        ['gd.ops.gte(a, b)', 'a >= b', 'false'],
        ['a === Vector2(1, 2)', 'a == Vector2(1, 2)', 'true'],
        ['a !== b', 'a != b', 'true'],
        ['a[1]', 'a[1]', '2.0'],
      ],
      {
        whole_numbers: wholeNumbers('Vector2', 'Vector2(1, 2)'),
        plus_operator: refused('typescript', "Operator '+' cannot be applied", {
          run: 'let a = Vector2(1, 2);\nreturn a + a;',
        }),
        times_operator: refused(
          'typescript',
          'left-hand side of an arithmetic operation',
          { run: 'let a = Vector2(1, 2);\nreturn a * 2;' },
        ),
        minus_sign: refused('typescript', 'not assignable to type', {
          run: 'let a = Vector2(1, 2);\nlet b: Vector2 = -a;\nreturn b;',
        }),
        nested_and_methods: godot(
          ['(8.0, 12.0)', '(7.0, 10.0)', '5.0', '(4.0, 5.0)'],
          {
            run: `
let a = Vector2(1, 2); let b = Vector2(3, 4);
this.v = gd.ops.add(this.v, b);
return [str(gd.ops.mul(gd.ops.add(a, b), 2)), str(gd.ops.add(a, gd.ops.mul(b, 2))), str(gd.ops.sub(b, Vector2.ZERO).length()), str(this.v)];`,
            members: '  v: Vector2 = Vector2.ONE;',
          },
          'var a = Vector2(1, 2)\nvar b = Vector2(3, 4)\nv += b\nreturn [str((a + b) * 2), str(a + b * 2), str((b - Vector2.ZERO).length()), str(v)]',
          'var v = Vector2.ONE',
        ),
        order_of_calls: godot(
          ['(3.0, 0.0)', 'ab'],
          {
            run: "let r = gd.ops.add(this.next('a', 1), this.next('b', 2));\nreturn [str(r), this.log];",
            members:
              "  log: string = '';\n  next(s: string, x: float): Vector2 {\n    this.log += s;\n    return Vector2(x, 0);\n  }",
          },
          "var r = next('a', 1) + next('b', 2)\nreturn [str(r), log]",
          "var log = ''\nfunc next(s, x):\n  log += s\n  return Vector2(x, 0)",
        ),
      },
    ),
    gd_ops_vector2i: operators(
      '`Vector2i`',
      'With an `int` variable give the result a type: `const v: Vector2i = gd.ops.mul(cell, n)`.',
      'let a = Vector2i(1, 2); let b = Vector2i(3, 4);',
      [
        ['gd.ops.add(a, b)', 'a + b', '(4, 6)'],
        ['gd.ops.mul(a, 2)', 'a * 2', '(2, 4)'],
        ['gd.ops.mul(a, 2.5)', 'a * 2.5', '(2.5, 5.0)'],
        ['gd.ops.div(b, 2)', 'b / 2', '(1, 2)'],
        ['gd.ops.div(b, 0.5)', 'b / 0.5', '(6.0, 8.0)'],
        ['gd.ops.rem(b, 2)', 'b % 2', '(1, 0)'],
        ['gd.ops.minus(a)', '-a', '(-1, -2)'],
        ['gd.ops.lt(a, b)', 'a < b', 'true'],
        ['gd.ops.eq(a, Vector2i(1, 2))', 'a == Vector2i(1, 2)', 'true'],
      ],
      {
        ...intVector('Vector2i', 'Vector2i(1, 2)'),
        typed_result: godot(
          [2, 4, 2.5],
          {
            run: 'let n: int = 2; let f: float = 2.5;\nconst v: Vector2i = gd.ops.mul(Vector2i(1, 2), n);\nconst w: Vector2 = gd.ops.mul(Vector2i(1, 2), f);\nreturn [v.x, v.y, w.x];',
          },
          'var n = 2\nvar f = 2.5\nvar v: Vector2i = Vector2i(1, 2) * n\nvar w: Vector2 = Vector2i(1, 2) * f\nreturn [v.x, v.y, w.x]',
        ),
        mixed_with_vector2: godot(
          ['(1.5, 2.5)', 'true'],
          {
            run: 'let c = Vector2i(1, 2);\nreturn [str(gd.ops.add(Vector2(c), Vector2(0.5, 0.5))), str(Vector2(c) === Vector2(1, 2))];',
          },
          'var c = Vector2i(1, 2)\nreturn [str(Vector2(c) + Vector2(0.5, 0.5)), str(Vector2(c) == Vector2(1, 2))]',
        ),
      },
    ),
    gd_ops_vector3: operators(
      '`Vector3`',
      VECTOR,
      'let a = Vector3(1, 2, 3); let b = Vector3(4, 5, 6);',
      [
        ['gd.ops.add(a, b)', 'a + b', '(5.0, 7.0, 9.0)'],
        ['gd.ops.sub(a, b)', 'a - b', '(-3.0, -3.0, -3.0)'],
        ['gd.ops.mul(a, 2)', 'a * 2', '(2.0, 4.0, 6.0)'],
        ['gd.ops.mul(0.5, b)', '0.5 * b', '(2.0, 2.5, 3.0)'],
        ['gd.ops.div(a, b)', 'a / b', '(0.25, 0.4, 0.5)'],
        ['gd.ops.minus(a)', '-a', '(-1.0, -2.0, -3.0)'],
        ['gd.ops.eq(a, Vector3(1, 2, 3))', 'a == Vector3(1, 2, 3)', 'true'],
      ],
      { whole_numbers: wholeNumbers('Vector3', 'Vector3(1, 2, 3)') },
    ),
    gd_ops_vector3i: operators(
      '`Vector3i`',
      'As for `Vector2i`: `const v: Vector3i = gd.ops.mul(cell, n)` with an `int` variable.',
      'let a = Vector3i(1, 2, 3);',
      [
        ['gd.ops.add(a, a)', 'a + a', '(2, 4, 6)'],
        ['gd.ops.mul(a, 3)', 'a * 3', '(3, 6, 9)'],
        ['gd.ops.rem(a, 2)', 'a % 2', '(1, 0, 1)'],
        ['gd.ops.div(a, 2)', 'a / 2', '(0, 1, 1)'],
        ['gd.ops.div(a, 2.5)', 'a / 2.5', '(0.4, 0.8, 1.2)'],
      ],
      intVector('Vector3i', 'Vector3i(1, 2, 3)'),
    ),
    gd_ops_vector4: operators(
      '`Vector4`',
      VECTOR,
      'let a = Vector4(1, 2, 3, 4);',
      [
        ['gd.ops.add(a, a)', 'a + a', '(2.0, 4.0, 6.0, 8.0)'],
        ['gd.ops.mul(a, 0.5)', 'a * 0.5', '(0.5, 1.0, 1.5, 2.0)'],
        ['gd.ops.minus(a)', '-a', '(-1.0, -2.0, -3.0, -4.0)'],
      ],
      { whole_numbers: wholeNumbers('Vector4', 'Vector4(1, 2, 3, 4)') },
    ),
    gd_ops_vector4i: operators(
      '`Vector4i`',
      'As for `Vector2i`: `const v: Vector4i = gd.ops.mul(cell, n)` with an `int` variable.',
      'let a = Vector4i(1, 2, 3, 4);',
      [
        ['gd.ops.sub(a, a)', 'a - a', '(0, 0, 0, 0)'],
        ['gd.ops.rem(a, 3)', 'a % 3', '(1, 2, 0, 1)'],
        ['gd.ops.mul(a, 2)', 'a * 2', '(2, 4, 6, 8)'],
      ],
      intVector('Vector4i', 'Vector4i(1, 2, 3, 4)'),
    ),
    gd_ops_rect2: operators(
      '`Rect2`, `Rect2i` and `AABB`',
      `${COMPARED} \`gd.ops.mul(transform, rect)\` moves one.`,
      'let r = Rect2(1, 2, 3, 4); let t = Transform2D(0, Vector2(10, 0)); let b = AABB(Vector3.ZERO, Vector3.ONE);',
      [
        ['r === Rect2(1, 2, 3, 4)', 'r == Rect2(1, 2, 3, 4)', 'true'],
        ['gd.ops.ne(r, Rect2())', 'r != Rect2()', 'true'],
        ['gd.ops.mul(t, r)', 't * r', '[P: (11.0, 2.0), S: (3.0, 4.0)]'],
        [
          'Rect2i(r) === Rect2i(1, 2, 3, 4)',
          'Rect2i(r) == Rect2i(1, 2, 3, 4)',
          'true',
        ],
        [
          'b === AABB(Vector3.ZERO, Vector3.ONE)',
          'b == AABB(Vector3.ZERO, Vector3.ONE)',
          'true',
        ],
        [
          'gd.ops.mul(Transform3D(Basis.IDENTITY, Vector3(5, 0, 0)), b).position',
          '(Transform3D(Basis.IDENTITY, Vector3(5, 0, 0)) * b).position',
          '(5.0, 0.0, 0.0)',
        ],
      ],
    ),
    gd_ops_transform2d: operators(
      '`Transform2D`',
      TRANSFORM,
      'let t = Transform2D(0, Vector2(10, 20)); let n: int = 2;',
      [
        ['gd.ops.mul(t, Vector2(1, 1))', 't * Vector2(1, 1)', '(11.0, 21.0)'],
        ['gd.ops.mul(Vector2(11, 21), t)', 'Vector2(11, 21) * t', '(1.0, 1.0)'],
        ['gd.ops.mul(t, t).origin', '(t * t).origin', '(20.0, 40.0)'],
        ['gd.ops.mul(t, 2).origin', '(t * 2).origin', '(20.0, 40.0)'],
        ['gd.ops.div(t, n).origin', '(t / n).origin', '(5.0, 10.0)'],
        [
          't === Transform2D(0, Vector2(10, 20))',
          't == Transform2D(0, Vector2(10, 20))',
          'true',
        ],
        [
          'gd.ops.mul(t, PackedVector2Array([Vector2.ZERO]))',
          't * PackedVector2Array([Vector2.ZERO])',
          '[(10.0, 20.0)]',
        ],
      ],
    ),
    gd_ops_transform3d: operators(
      '`Transform3D`',
      TRANSFORM,
      'let t = Transform3D(Basis.IDENTITY, Vector3(1, 2, 3)); let n: int = 2;',
      [
        [
          'gd.ops.mul(t, Vector3(1, 1, 1))',
          't * Vector3(1, 1, 1)',
          '(2.0, 3.0, 4.0)',
        ],
        [
          'gd.ops.mul(Vector3(1, 2, 3), t)',
          'Vector3(1, 2, 3) * t',
          '(0.0, 0.0, 0.0)',
        ],
        ['gd.ops.mul(t, t).origin', '(t * t).origin', '(2.0, 4.0, 6.0)'],
        ['gd.ops.div(t, n).origin', '(t / n).origin', '(0.5, 1.0, 1.5)'],
        [
          'gd.ops.mul(t, PackedVector3Array([Vector3.ZERO]))',
          't * PackedVector3Array([Vector3.ZERO])',
          '[(1.0, 2.0, 3.0)]',
        ],
        [
          'gd.ops.mul(t, Plane(0, 1, 0, 0)).d',
          '(t * Plane(0, 1, 0, 0)).d',
          '2.0',
        ],
      ],
    ),
    gd_ops_basis: operators(
      '`Basis`',
      TRANSFORM,
      'let b = Basis.from_scale(Vector3(2, 2, 2)); let n: int = 4;',
      [
        [
          'gd.ops.mul(b, Vector3(1, 2, 3))',
          'b * Vector3(1, 2, 3)',
          '(2.0, 4.0, 6.0)',
        ],
        ['gd.ops.mul(b, b).x', '(b * b).x', '(4.0, 0.0, 0.0)'],
        [
          'gd.ops.mul(b, 0.5) === Basis.IDENTITY',
          'b * 0.5 == Basis.IDENTITY',
          'true',
        ],
        ['gd.ops.div(b, n).x', '(b / n).x', '(0.5, 0.0, 0.0)'],
        ['b[0]', 'b[0]', '(2.0, 0.0, 0.0)'],
      ],
    ),
    gd_ops_projection: operators(
      '`Projection`',
      TRANSFORM,
      'let p = Projection.IDENTITY;',
      [
        [
          'gd.ops.mul(p, Vector4(1, 2, 3, 4))',
          'p * Vector4(1, 2, 3, 4)',
          '(1.0, 2.0, 3.0, 4.0)',
        ],
        ['gd.ops.mul(p, p) === p', 'p * p == p', 'true'],
        ['p[3]', 'p[3]', '(0.0, 0.0, 0.0, 1.0)'],
      ],
    ),
    gd_ops_quaternion: operators(
      '`Quaternion`',
      '`gd.ops.mul(q, v)` turns a vector. Read its parts as `q.x`, not as `q[0]`.',
      'let q = Quaternion(Vector3.UP, PI);',
      [
        [
          'gd.ops.mul(q, Vector3(1, 0, 0)).round()',
          '(q * Vector3(1, 0, 0)).round()',
          '(-1.0, 0.0, 0.0)',
        ],
        [
          'gd.ops.mul(q, q.inverse()).is_equal_approx(Quaternion.IDENTITY)',
          '(q * q.inverse()).is_equal_approx(Quaternion.IDENTITY)',
          'true',
        ],
        ['gd.ops.minus(q).y', '(-q).y', '-1.0'],
        ['gd.ops.mul(q, 2).y', '(q * 2).y', '2.0'],
        ['gd.ops.add(q, q).y', '(q + q).y', '2.0'],
        [
          'q === Quaternion(Vector3.UP, PI)',
          'q == Quaternion(Vector3.UP, PI)',
          'true',
        ],
      ],
      {
        index: refused('godot', 'Invalid index type', {
          run: 'let q: Quaternion = Quaternion.IDENTITY;\nreturn q[0];',
        }),
      },
    ),
    gd_ops_plane: operators(
      '`Plane`',
      `${COMPARED} \`gd.ops.minus(p)\` turns it round.`,
      'let p = Plane(0, 1, 0, 2);',
      [
        ['gd.ops.minus(p).d', '(-p).d', '-2.0'],
        ['p === Plane(0, 1, 0, 2)', 'p == Plane(0, 1, 0, 2)', 'true'],
        ['p !== Plane()', 'p != Plane()', 'true'],
      ],
    ),
    gd_ops_color: operators(
      '`Color`',
      '`gd.ops.add(a, b)`, `sub`, `mul`, `div`, `minus`; `===` compares the contents.',
      'let c = Color(0.25, 0.5, 0.75, 1); let n: int = 2;',
      [
        ['gd.ops.mul(c, 0.5)', 'c * 0.5', '(0.125, 0.25, 0.375, 0.5)'],
        ['gd.ops.div(c, n)', 'c / n', '(0.125, 0.25, 0.375, 0.5)'],
        [
          'gd.ops.add(c, Color(0, 0, 0.25, 0))',
          'c + Color(0, 0, 0.25, 0)',
          '(0.25, 0.5, 1.0, 1.0)',
        ],
        ['gd.ops.sub(c, c)', 'c - c', '(0.0, 0.0, 0.0, 0.0)'],
        ['gd.ops.mul(c, Color.RED)', 'c * Color.RED', '(0.25, 0.0, 0.0, 1.0)'],
        ['gd.ops.minus(c).r', '(-c).r', '0.75'],
        ['c === Color(0.25, 0.5, 0.75)', 'c == Color(0.25, 0.5, 0.75)', 'true'],
        ['c[1]', 'c[1]', '0.5'],
      ],
    ),
    gd_ops_node_path: operators(
      '`NodePath`, `RID`, `Signal` and `Callable`',
      COMPARED,
      "let p = NodePath('A/B'); let r = RID(); let f = this.get_class;",
      [
        ["p === NodePath('A/B')", "p == NodePath('A/B')", 'true'],
        ["gd.ops.ne(p, NodePath('A'))", "p != NodePath('A')", 'true'],
        ['r === RID()', 'r == RID()', 'true'],
        ['gd.ops.lt(r, rid_from_int64(5))', 'r < rid_from_int64(5)', 'true'],
        ['f === this.get_class', 'f == self.get_class', 'true'],
        [
          'this.script_changed === this.script_changed',
          'self.script_changed == self.script_changed',
          'true',
        ],
      ],
    ),
    gd_ops_string_name: operators(
      '`StringName`',
      'The ones of a `string`.',
      "let n = StringName('ab');",
      [
        ["n === 'ab'", "n == 'ab'", 'true'],
        ["n === StringName('ab')", "n == &'ab'", 'true'],
        ["n + 'c'", "n + 'c'", 'abc'],
      ],
      {
        index: refused('godot', 'Cannot use subscript operator', {
          run: "let n = StringName('ab');\nreturn n[1];",
        }),
      },
    ),
    gd_ops_array: operators(
      'arrays and packed arrays',
      '`gd.ops.add(a, b)` joins two; `gd.ops.eq(a, b)` compares the contents, `is_same(a, b)` tells whether they are one array.',
      'let a: int[] = [1, 2]; let b: int[] = [3]; let p = PackedInt32Array([1, 2]);'.replaceAll(
        ': int[]',
        '',
      ),
      [
        ['gd.ops.add(a, b)', 'a + b', '[1, 2, 3]'],
        ['gd.ops.eq(a, b)', 'a == b', 'false'],
        ['gd.ops.eq(a, a.duplicate())', 'a == a.duplicate()', 'true'],
        ['is_same(a, a.duplicate())', 'is_same(a, a.duplicate())', 'false'],
        ['gd.ops.lt(a, b)', 'a < b', 'true'],
        [
          'gd.ops.add(p, PackedInt32Array([3]))',
          'p + PackedInt32Array([3])',
          '[1, 2, 3]',
        ],
        [
          'gd.ops.eq(p, PackedInt32Array([1, 2]))',
          'p == PackedInt32Array([1, 2])',
          'true',
        ],
      ],
      {
        typed_result: godot(
          [[1, 2, 3], [1, 2], 0.5],
          {
            run: 'let a: int[] = [1, 2]; let b: int[] = [3];\nlet c: int[] = gd.ops.add(a, b);\nlet f: float[] = gd.ops.add([1], [2]);\nthis.list = gd.ops.add(this.list, b);\nreturn [this.list, a, f[0]! / 2];',
            members: '  list: int[] = [1, 2];',
          },
          'var a: Array[int] = [1, 2]\nvar b: Array[int] = [3]\nvar f: Array[float] = [1, 2]\nlist = list + b\nreturn [list, a, f[0] / 2]',
          'var list: Array[int] = [1, 2]',
        ),
      },
    ),
    gd_ops_dictionary: operators(
      '`Dictionary`',
      '`gd.ops.eq(a, b)` compares the contents, `is_same(a, b)` tells whether they are one dictionary.',
      'let a = Dictionary(); let b = Dictionary();',
      [
        ['gd.ops.eq(a, b)', 'a == b', 'true'],
        ['gd.ops.ne(a, b)', 'a != b', 'false'],
        ['is_same(a, b)', 'is_same(a, b)', 'false'],
      ],
      {
        filled: godot(
          [true, false, false, false],
          {
            run: 'let a: Dictionary = { x: 1, l: [1] }; let b: Dictionary = { l: [1], x: 1 }; let c: Dictionary = { x: 1.0, l: [1] }; let d: Dictionary = { x: 2 };\nreturn [gd.ops.eq(a, b), gd.ops.eq(a, c), gd.ops.eq(a, d), is_same(a, b)];',
          },
          "var a = {'x': 1, 'l': [1]}\nvar b = {'l': [1], 'x': 1}\nvar c = {'x': 1.0, 'l': [1]}\nvar d = {'x': 2}\nreturn [a == b, a == c, a == d, is_same(a, b)]",
        ),
        strict_equality: refused(
          'converter',
          'whether both are the very same array or dictionary',
          {
            run: 'let a: Dictionary = { x: 1 };\nreturn a === a;',
          },
        ),
      },
    ),
  },
};
