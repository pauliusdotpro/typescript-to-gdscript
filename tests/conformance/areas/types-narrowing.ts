import type { Area } from '../feature.ts';

export const typesNarrowing: Area = {
  title: 'Narrowing',
  section: 'types',
  features: {
    ty_narrow_typeof: {
      name: 'Narrowing with `typeof`',
      note: 'Use `gd.is(x, int)`, `gd.is(x, float)`, `gd.is(x, bool)` or `gd.is(x, String)`.',
      cases: {
        written: {
          run: `return [this.f(3), this.f('a')];`,
          members: `f(x: int | string): string { return typeof x === 'string' ? x + '!' : str(x + 1); }`,
        },
        in_switch: {
          run: `return this.f('a');`,
          members: `f(x: int | string): string { switch (typeof x) { case 'string': return x; default: return ''; } }`,
        },
        with_helper: {
          run: `return [this.f(3), this.f('a'), this.f(true)];`,
          members: `
f(x: int | string | boolean): string {
  if (gd.is(x, String)) return x + '!';
  if (gd.is(x, bool)) return x ? 'on' : 'off';
  return str(x + 1);
}`,
          js: false,
          expect: ['4', 'a!', 'on'],
        },
        helper_int_with_a_json_number: {
          run: `
const x: unknown = JSON.parse_string('3');
return gd.is(x, int) ? 'int' : 'other';`,
          js: false,
          expect: 'int',
          status: 'differs',
          gives: 'other',
          doc: 'transform-rules: Parsed JSON',
        },
        helper_float_with_a_whole_number: {
          run: `
return [this.is_float(3), this.is_float(3.0)];`,
          members: 'is_float(x: unknown): boolean { return gd.is(x, float); }',
          js: false,
          expect: [false, true],
        },
      },
    },
    ty_narrow_truthiness: {
      name: 'Narrowing by truthiness',
      note: 'Compare with `!== null`. Empty arrays, dictionaries and zero vectors are false in Godot.',
      cases: {
        string: {
          run: `return [this.f('a'), this.f(''), this.f(null)];`,
          members: `f(s: string | null): string { if (s) return s + '!'; return 'none'; }`,
        },
        number: {
          run: `return [this.f(3), this.f(0), this.f(null)];`,
          members: `f(n: int | null): int { if (!n) return -1; return n * 2; }`,
        },
        object: {
          run: `return [this.f(new $C()), this.f(null)];`,
          members: `
n: int = 4;
f(c: $C | null): int { return c ? c.n : -1; }`,
        },
        empty_array: {
          run: `return [this.f([1]), this.f([]), this.f(null)];`,
          members: `f(l: int[] | null): int { if (!l) return -1; return l.size(); }`,
        },
        empty_object: {
          run: `
if (!this.save) this.load();
if (!this.save) this.load();
return this.loads;`,
          members: `
save: Record<string, int> | null = null;
loads: int = 0;
load(): void { this.save = {}; this.loads += 1; }`,
        },
        zero_vector: {
          run: `
this.target = Vector2(0, 0);
return this.target ? 'go' : 'stay';`,
          members: 'target: Vector2 | null = null;',
          js: false,
          expect: 'go',
        },
        and_chain: {
          run: `return [this.f({ list: [5] }), this.f({ list: null }), this.f(null)];`,
          members: `
f(o: { list: int[] | null } | null): int {
  if (o && o.list && o.list.size() > 0) return o.list[0]!;
  return -1;
}`,
        },
        float_value: {
          run: `return [this.f(3), this.f(0.0), this.f(null)];`,
          members: `f(n: float | null): float { return n ? n / 2 : -1; }`,
        },
        nan_value: {
          run: `
const n: float | null = 0.0 / this.zero;
return n ? 'number' : 'none';`,
          members: 'zero: float = 0;',
          status: 'differs',
          gives: 'number',
          doc: 'caveats: `NaN` in a condition',
        },
        json_value: {
          run: `
const d = JSON.parse_string('{"n": 0, "l": []}') as { n: int; l: int[]; m?: int };
return [d.n ? 1 : 0, d.m ? 1 : 0];`,
          js: false,
          expect: [0, 0],
        },
      },
    },
    ty_narrow_equality: {
      name: 'Narrowing by equality',
      cases: {
        with_null: {
          run: `return [this.f([]), this.f(null)];`,
          members: `f(l: int[] | null): int { if (l === null) return -1; return l.size(); }`,
        },
        loose_with_null: {
          run: `return [this.f({ n: 0 }), this.f({ n: null }), this.f({})];`,
          members: `f(o: { n?: int | null }): int { return o.n != null ? o.n + 1 : -1; }`,
        },
        two_variables: {
          run: `return [this.f('a', 'a'), this.f('a', 'b')];`,
          members: `f(a: string | int, b: string | boolean): string { return a === b ? a.to_upper() : 'no'; }`,
        },
        two_variables_of_other_types: {
          run: `return this.f(1, true);`,
          members: `f(a: string | int, b: string | boolean): string { return a === b ? 'same' : 'no'; }`,
        },
        literal_values: {
          run: `return [this.f('auto'), this.f(4)];`,
          members: `f(size: 'auto' | int): int { if (size === 'auto') return -1; return size + 1; }`,
        },
        comparison_with_a_boolean: {
          run: `return [this.f('a'), this.f(null)];`,
          members: `f(s: string | null): string { if ((s !== null) === true) return s + '!'; return 'none'; }`,
        },
        float_or_null: {
          run: `return [this.f(3), this.f(null)];`,
          members: `f(n: float | null): float { return n === null ? -1 : n / 2; }`,
        },
        two_arrays: {
          status: 'refused',
          by: 'converter',
          says: 'whether both are the very same array or dictionary',
          run: `return this.f([1], [1]);`,
          members: `f(a: int[] | null, b: int[]): boolean { return a === b; }`,
        },
      },
    },
    ty_narrow_in: {
      name: 'Narrowing with `in`',
      cases: {
        union_of_objects: {
          run: `return [this.f({ swim: 3 }), this.f({ fly: 5 })];`,
          members: `f(a: { swim: float } | { fly: float }): float { return 'swim' in a ? a.swim / 2 : a.fly * 2; }`,
        },
        optional_member: {
          run: `return [this.f({}), this.f({ n: 0 })];`,
          members: `f(o: { n?: int }): string { return 'n' in o ? 'given' : 'none'; }`,
        },
        unlisted_member: {
          run: `return this.f({ hp: 3 });`,
          members: `f(o: object): unknown { return 'hp' in o ? o.hp : null; }`,
        },
        class_instances: {
          run: `return this.f(new $C());`,
          members: `
hp: int = 3;
f(o: $C | { other: int }): int { return 'hp' in o ? o.hp : -1; }`,
        },
        member_that_is_null: {
          run: `return this.f({ n: null });`,
          members: `f(o: { n?: int | null }): string { return 'n' in o ? 'given' : 'none'; }`,
        },
        after_a_cast: {
          run: `
const o = { x: 3 } as { x: float } | { y: float };
return 'x' in o ? o.x / 2 : 0;`,
        },
        name_from_a_variable: {
          run: `
const k = 'x';
const o: Record<string, float> = { x: 3 };
return k in o ? o[k]! / 2 : 0;`,
        },
        array_typed_as_object: {
          status: 'refused',
          by: 'converter',
          says: '`in` on an array checks for an index',
          run: `
const o: object = [5, 6];
return [0 in o, 5 in o];`,
        },
      },
    },
    ty_narrow_instanceof: {
      name: 'Narrowing with `instanceof`',
      cases: {
        classes: {
          run: `return [this.f(new $C()), this.f(new Resource()), this.f(null)];`,
          members: `
n: int = 3;
f(x: $C | Resource | null): string {
  if (x instanceof $C) return str(x.n);
  if (x instanceof Resource) return 'resource';
  return 'none';
}`,
        },
        negated: {
          run: `return [this.f(new $C()), this.f(new Resource())];`,
          members: `
n: int = 3;
f(x: RefCounted): int { if (!(x instanceof $C)) return -1; return x.n; }`,
          js: false,
          expect: [3, -1],
        },
        primitive_value: {
          run: `return this.f(5);`,
          members: `f(x: unknown): boolean { return x instanceof $C; }`,
        },
        child_of_a_class: {
          run: `
const c: RefCounted = new TyLeaf();
return [c instanceof TyLeaf, c instanceof TyStem, c instanceof TyLeaf ? c.half() : 0];`,
          top: `
import { TyLeaf } from './TyLeaf';
import { TyStem } from './TyStem';`,
          files: {
            TyStem: 'export class TyStem extends RefCounted { n: float = 3; }',
            TyLeaf: `
import { TyStem } from './TyStem';
export class TyLeaf extends TyStem { half(): float { return this.n / 2; } }`,
          },
        },
        in_a_filter: {
          run: `
const l: (RefCounted | null)[] = [new $C(), null, new RefCounted()];
return l.filter((x) => x instanceof $C).size();`,
        },
      },
    },
    ty_narrow_element: {
      name: 'Narrowing of `obj[key]`',
      cases: {
        constant_key: {
          run: `return [this.f({ a: 'x' }, 'a'), this.f({ a: 3 }, 'a'), this.f({}, 'a')];`,
          members: `
f(d: Record<string, string | int | null>, k: string): string {
  if (d[k] === null || !(k in d)) return 'none';
  return str(d[k]) + '!';
}`,
        },
        literal_key: {
          run: `
const d: { a: int[] | null } = { a: [1, 2] };
if (d['a'] !== null) return d['a'].size();
return -1;`,
        },
        float_value: {
          run: `
const d: { [k: string]: float | null } = { a: 3 };
const k = 'a';
return d[k] ? d[k] / 2 : 0;`,
        },
        array_element: {
          run: `
const l: (float | null)[] = [3, null];
const i: int = 0;
return l[i] !== null ? l[i]! / 2 : -1;`,
        },
        field_key: {
          run: `
const d: Record<string, string | null> = { a: 'x' };
return d[this.key] !== null ? d[this.key]! + '!' : 'none';`,
          members: `readonly key: string = 'a';`,
        },
        empty_array: {
          run: `
const d: Record<string, int[] | null> = { a: [] };
const k = 'a';
return d[k] ? d[k]!.size() : -1;`,
        },
      },
    },
    ty_narrow_switch_true: {
      name: 'Narrowing in `switch (true)`',
      cases: {
        written: {
          run: `return [this.f(null), this.f('a'), this.f('')];`,
          members: `
f(s: string | null): string {
  switch (true) {
    case s === null: return 'none';
    case s === '': return 'empty';
    default: return s + '!';
  }
}`,
        },
      },
    },
  },
};
