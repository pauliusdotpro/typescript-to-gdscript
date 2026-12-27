import type { Feature } from '../feature.ts';
import { godot, NO_TWIN, likeJavaScript } from './godot-shared.ts';

/** A part of the area in `godot-containers.ts`. */
export const valueTypes: Record<string, Feature> = {
  gd_value_type: {
    name: 'Value types: `Vector2`, `Color`, `Transform3D`, ...',
    note: 'Called without `new`. Assigning copies: write `this.position = p` after a change to `p`.',
    cases: {
      construct: godot(
        [1, 0.5, 4, 1, 0, 1, 2],
        {
          run: `
return [Vector2(1, 2).x, Color(0.5, 0, 0).r, Rect2(1, 2, 3, 4).size.y, Color('red').r,
Transform2D.IDENTITY.origin.x, Transform3D().basis.x.x, AABB(Vector3.ZERO, Vector3(2, 2, 2)).size.x];`,
        },
        "return [Vector2(1, 2).x, Color(0.5, 0, 0).r, Rect2(1, 2, 3, 4).size.y, Color('red').r, Transform2D.IDENTITY.origin.x, Transform3D().basis.x.x, AABB(Vector3.ZERO, Vector3(2, 2, 2)).size.x]",
      ),
      methods: godot(
        [5, true, '(0.6, 0.8)', 0.5, '(3, 4)'],
        {
          run: 'let v = Vector2(3, 4);\nreturn [v.length(), v.is_equal_approx(Vector2(3, 4)), str(v.normalized()), Color.WHITE.lerp(Color.BLACK, 0.5).r, str(Vector2i(v))];',
        },
        'var v = Vector2(3, 4)\nreturn [v.length(), v.is_equal_approx(Vector2(3, 4)), str(v.normalized()), Color.WHITE.lerp(Color.BLACK, 0.5).r, str(Vector2i(v))]',
      ),
      whole_numbers: godot(
        [0.5, 1.5, 2.5],
        {
          run: 'let n: int = 3; let v = Vector2(1, n);\nv.x = 1;\nlet w = Vector3(5, 0, 0);\nreturn [v.x / 2, v.y / 2, w.x / 2];',
        },
        'var n = 3\nvar v = Vector2(1, n)\nv.x = 1\nvar w = Vector3(5, 0, 0)\nreturn [v.x / 2, v.y / 2, w.x / 2]',
      ),
      members_of_members: godot(
        [5, 7, 3],
        {
          base: 'Node3D',
          run: 'this.transform.origin.x = 5;\nthis.t.basis.x.y = 7;\nthis.r.size.x += 3;\nreturn [this.position.x, this.t.basis.x.y, this.r.size.x];',
          members: '  t: Transform3D = Transform3D();\n  r: Rect2 = Rect2();',
        },
        'transform.origin.x = 5\nt.basis.x.y = 7\nr.size.x += 3\nreturn [position.x, t.basis.x.y, r.size.x]',
        'var t = Transform3D()\nvar r = Rect2()',
      ),
      element: godot(
        [5, 5],
        {
          run: "let list: Vector2[] = [Vector2(1, 1)];\nlist[0]!.x = 5;\nlet d: Dictionary<string, Vector2> = { a: Vector2(1, 1) };\nd['a']!.x = 5;\nreturn [list[0]!.x, d['a']!.x];",
        },
        "var list = [Vector2(1, 1)]\nlist[0].x = 5\nvar d = {'a': Vector2(1, 1)}\nd['a'].x = 5\nreturn [list[0].x, d['a'].x]",
      ),
      element_by_get: godot(
        [5, 6],
        {
          run: "let list: Vector2[] = [Vector2(1, 1)];\nlist.get(0)!.x = 5;\nlet d: Dictionary<string, Vector2> = { a: Vector2(1, 1) };\nd.get('a')!.x += 5;\nreturn [list[0]!.x, d['a']!.x];",
        },
        "var list = [Vector2(1, 1)]\nlist[0].x = 5\nvar d = {'a': Vector2(1, 1)}\nd['a'].x += 5\nreturn [list[0].x, d['a'].x]",
      ),
      copied: {
        ...godot(
          [5, 5],
          {
            base: 'Node2D',
            run: 'let p = this.position;\np.x = 5;\nreturn [p.x, this.position.x];',
          },
          NO_TWIN.numbers,
        ),
        status: 'differs',
        gives: [5, 0],
        doc: 'caveats: Value types are copied',
      },
      parameter_and_loop: {
        ...godot(
          [9, 9],
          {
            run: 'let v = Vector2(1, 1); let l: Vector2[] = [Vector2(1, 1)];\nthis.change(v);\nfor (let e of l) e.x = 9;\nreturn [v.x, l[0]!.x];',
            members: '  change(v: Vector2) {\n    v.x = 9;\n  }',
          },
          NO_TWIN.numbers,
        ),
        status: 'refused',
        by: 'converter',
        says: 'is a copy, and nothing reads it after this change: GDScript copies a',
      },
      through_a_call_or_getter: {
        ...godot(
          [5, 5],
          {
            run: 'this.get_pos().x = 5;\nlet a = this.inner.x;\nthis.pos.x = 5;\nreturn [a, this.inner.x];',
            members:
              '  inner: Vector2 = Vector2.ZERO;\n  get_pos(): Vector2 {\n    return this.inner;\n  }\n  get pos(): Vector2 {\n    return this.inner;\n  }',
          },
          NO_TWIN.numbers,
        ),
        status: 'refused',
        by: 'converter',
        says: 'This changes a copy that is lost:',
      },
      integer_parts: {
        ...godot(
          [1.5, 2.5],
          {
            run: 'let v = Vector2i(1, 2);\nv.x = 1.5;\nlet f: float = 2.5;\nreturn [v.x, Vector2i(f, 0).x];',
          },
          NO_TWIN.numbers,
        ),
        status: 'warned',
        says: 'may have a fraction',
        gives: [1, 2],
      },
      single_precision: {
        ...godot(
          [true, 0.7],
          { run: 'let v = Vector2(0.7, 0);\nreturn [v.x === 0.7, v.x];' },
          NO_TWIN.numbers,
        ),
        status: 'warned',
        says: 'has 32 bits, too few for 0.7, so this is always false. Write',
        gives: [false, 0.699999988079071],
      },
      truthiness: {
        ...godot(
          'set',
          {
            run: "if (this.target) return 'set';\nreturn 'none';",
            members: '  target: Vector2 | null = Vector2(0, 0);',
          },
          NO_TWIN.numbers,
        ),
      },
      from_divided_ints: likeJavaScript(['(1.5, 0.5)', 0.5], {
        run: 'let i: int = 3; let w: int = 2; let hp: int = 1;\nreturn [str(Vector2(i / w, 1 / w)), Color(hp / w, 0, 0).r];',
      }),
    },
  },
};
