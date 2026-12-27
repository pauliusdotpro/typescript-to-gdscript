import type { Area } from '../feature.ts';
import { PAST_THE_END, tupleCases } from './types-shared.ts';

export const typesCollections: Area = {
  title: 'Array and tuple types',
  section: 'types',
  features: {
    ty_array: {
      name: 'Array types `T[]` and `Array<T>`',
      note: 'Write the type of an array where it is made. Godot refuses an array without one in a typed place.',
      cases: {
        written: {
          run: `
const a: int[] = [3, 1, 2];
const b: Array<string> = ['x'];
a.append(4);
b.append('y');
let sum = 0;
for (const n of a) sum += n;
return [a, b, sum, this.first(a)];`,
          members: 'first(list: int[]): int { return list[0]!; }',
        },
        mixed_without_type: {
          run: `
const a = [0.5, 1];
return a[1]! / 2;`,
        },
        floats_into_ints: {
          run: `
const f: float = 2.9;
const a: int[] = [1];
a.append(f);
a[0] = f;
return a;`,
          status: 'warned',
          gives: [2, 2],
          says: 'may have a fraction',
        },
        nested: {
          run: `
const grid: float[][] = [[1, 2], [3]];
grid.append([5]);
const rows: int[][] = [];
rows.append([1]);
rows[0]!.append(2);
return [grid[1]![0]! / 2, grid[2]![0]! / 2, rows, this.count(grid[0]!)];`,
          members: 'count(row: float[]): int { return row.size(); }',
        },
        of_a_union: {
          run: `
const a: (int | string)[] = [1, 'x'];
a.append('y');
const b: (int | float)[] = [1, 2.5];
return [a, b];`,
        },
        of_int_or_float: {
          run: `
const b: (int | float)[] = [3, 2.5];
return b[0]! / 2;`,
        },
        of_nullable: {
          run: `
const a: (int | null)[] = [1, null];
a.append(null);
a.append(4);
const b: (string | null)[] = [null, 'x'];
return [a, b[0] === null, a.size()];`,
        },
        of_objects: {
          run: `
const a: { v: float }[] = [{ v: 1 }];
a.append({ v: 3 });
a[0]!.v = 5;
return [a[0]!.v / 2, a[1]!.v / 2];`,
        },
        of_functions: {
          run: `
const fs: ((n: int) => int)[] = [(n) => n + 1, (n) => n * 10];
let r = 1;
for (const f of fs) r = f(r);
return [r, fs[0]!(5)];`,
        },
        of_literals: {
          run: `
const a: ('n' | 's')[] = ['n'];
a.append('s');
const ones: (1 | 2)[] = [1, 2];
return [a, ones[0]! === 1, this.names(a)];`,
          members: 'names(list: string[]): int { return list.size(); }',
        },
        generic_alias: {
          run: `
const a: List<float> = [1, 3];
a.append(5);
const n: Maybe<int[]> = [1];
return [a[1]! / 2, a[2]! / 2, this.count(n)];`,
          top: `
type List<T> = T[];
type Maybe<T> = T | null;`,
          members:
            'count(list: int[] | null): int { return list ? list.size() : 0; }',
        },
        shared_with_wider_type: {
          run: `
const a: int[] = [1];
const b: (int | string)[] = a;
b.append('x');
return b.size();`,
          status: 'fails',
          says: "Attempted to push_back a variable of type 'String'",
          why: 'an `int[]` used as a wider array refuses the wider values',
        },
        inferred_into_typed: {
          run: `
const a = [1, 2];
return this.count(a);`,
          members: 'count(list: int[]): int { return list.size(); }',
          status: 'refused',
          by: 'converter',
          says: 'Array[int]',
        },
        missing_element: {
          run: `
const a: int[] = [1];
return a[3] == null;`,
        },
        has_with_a_computed_number: {
          run: `
const l = [1, 2];
const f: float = 4;
return l.has(f / 2);`,
        },
        packed_array_given: {
          run: `return this.count(PackedInt32Array([1, 2]));`,
          members: 'count(l: int[]): int { return l.size(); }',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Type 'PackedInt32Array' is missing",
        },
        compared: {
          status: 'refused',
          by: 'converter',
          says: 'whether both are the very same array or dictionary',
          run: `
const a: int[] = [1, 2];
const b: int[] = [1, 2];
return [a === b, a === a];`,
        },
        shared_not_copied: {
          run: `
const a: int[] = [1];
const b = a;
b.append(2);
this.grow(a);
return [a.size(), b.size()];`,
          members: 'grow(l: int[]): void { l.append(9); }',
        },
        in_text: {
          run: 'const a: int[] = [1, 2]; return `${a}`;',
          status: 'differs',
          gives: '[1, 2]',
          doc: 'caveats: Text of a value',
        },
        from_json: {
          run: `
const a = JSON.parse_string('[1, 2]') as int[];
return \`\${a[0]} \${a.has(2)}\`;`,
          js: false,
          expect: '1 true',
        },
        static_and_getter: {
          run: 'return [$C.sizes[1]! / 2, this.list[0]! / 2];',
          members: `
static sizes: float[] = [1, 3];
get list(): float[] { return [5]; }`,
        },
      },
    },
    ty_readonly_array: {
      name: 'Read-only arrays: `readonly T[]` and `ReadonlyArray<T>`',
      note: 'A `readonly` array can still be changed: TypeScript does not report it here.',
      cases: {
        read: {
          run: `
const a: readonly int[] = [1, 2, 3];
let sum = 0;
for (const n of a) sum += n;
return [sum, a[1], a.size(), this.total(a)];`,
          members: 'total(list: readonly int[]): int { return list.size(); }',
        },
        of_floats: {
          run: `
const a: readonly float[] = [1, 3];
return [a[0]! / 2, a[1]! / 2];`,
        },
        generic_name: {
          run: `
const a: ReadonlyArray<float> = [1, 3];
return [a[0]! / 2, a.size()];`,
          status: 'refused',
          by: 'typescript',
          says: "Cannot find name 'ReadonlyArray'",
        },
        from_a_typed_array: {
          run: `
const own: int[] = [1, 2];
const view: readonly int[] = own;
own.append(3);
return [view.size(), this.list.size()];`,
          members: `list: readonly string[] = ['a'];`,
        },
        nested: {
          run: `
const o: { readonly a: readonly float[] } = { a: [1, 3] };
return o.a[1]! / 2;`,
        },
        default_and_result: {
          run: 'return [this.f(), this.make()[0]! / 2];',
          members: `
f(l: readonly float[] = [3]): float { return l[0]! / 2; }
make(): readonly float[] { return [5]; }`,
        },
      },
    },
    ty_tuple: {
      name: 'Tuples',
      cases: {
        mixed: {
          run: `
const t: [string, int, boolean] = ['a', 2, true];
return [t[0], t[1] + 1, t[2], t.size()];`,
        },
        nested: {
          run: `
const line: [[float, float], [float, float]] = [[1, 2], [3, 4]];
line[1][0] = 7;
return [line[0][0] / 2, line[1][0] / 2];`,
        },
        in_array: {
          run: `
const list: [string, float][] = [['a', 1], ['b', 3]];
list.append(['c', 5]);
let s = 0.0;
for (const e of list) s += e[1] / 2;
return s;`,
        },
        given_as_array: {
          run: `
const t: [int, int] = [1, 2];
return this.count(t);`,
          members: 'count(list: int[]): int { return list.size(); }',
          status: 'refused',
          by: 'converter',
          says: 'Array[int]',
        },
        returned_and_compared: {
          run: `
const a = this.split(7, 2);
return [a[0], a[1]];`,
          members: `
split(n: int, by: int): [int, int] {
  const rest = n % by;
  return [(n - rest) / by, rest];
}`,
        },
        length_type: {
          run: `
const size: Size = 2;
// @ts-expect-error
const wrong: Size = 3;
return [size, wrong];`,
          top: `type Size = [int, string]['length'];`,
        },
        compared: {
          status: 'refused',
          by: 'converter',
          says: 'whether both are the very same array or dictionary',
          run: `
const a: [int, string] = [1, 'a'];
const b: [int, string] = [1, 'a'];
return a === b;`,
        },
        ...tupleCases('[float, int, string]'),
      },
    },
    ty_tuple_optional: {
      name: 'Optional tuple elements',
      note: 'Check `t.size()` before you read an element that may be missing.',
      cases: {
        given: {
          run: `
const t: [float, float?] = [1, 3];
return [t[0] / 2, t[1]! / 2];`,
        },
        missing: {
          run: `
const t: [int, string?] = [1];
return t[1] == null;`,
          status: 'fails',
          says: 'out of bounds',
          why: PAST_THE_END,
        },
        checked_by_size: {
          run: `
const t: [int, string?] = [1];
return t.size() > 1 ? t[1]! : 'none';`,
        },
        ...tupleCases('[float, int?, string?]'),
      },
    },
    ty_tuple_rest: {
      name: 'Rest elements in tuples',
      cases: {
        at_the_end: {
          run: `
const t: [string, ...float[]] = ['a', 1, 3];
return [t[0], t[1]! / 2, t[2]! / 2, t.size()];`,
        },
        in_the_middle: {
          run: `
const t: [string, ...int[], boolean] = ['a', 1, 2, true];
return [t[0], t[1], t[3], t.size()];`,
        },
        ...tupleCases('[...Pair, string]', {
          top: 'type Pair = [float, int];',
        }),
      },
    },
    ty_tuple_named: {
      name: 'Named tuple elements',
      cases: {
        written: {
          run: `
const r: [low: float, high: float] = [1, 3];
return [r[0] / 2, r[1] / 2];`,
        },
        some_named: {
          run: `
const r: [low: int, string, ...rest: int[]] = [1, 'x', 5];
return [r[0], r[1], r[2]];`,
        },
        as_parameters: {
          run: `
const f = (...args: [name: string, n: float]): float => args[1] / 2;
return f('a', 3);`,
        },
        optional: {
          run: `
const r: [low: int, high?: int] = [1, 2];
return r[1]! + r[0];`,
        },
        ...tupleCases('[speed: float, level: int, name: string]'),
      },
    },
    ty_tuple_readonly: {
      name: 'Read-only tuples',
      cases: {
        read: {
          run: `
const t: readonly [float, string] = [3, 'x'];
return [t[0] / 2, t[1]];`,
        },
        ...tupleCases('readonly [float, int, string]'),
      },
    },
  },
};
