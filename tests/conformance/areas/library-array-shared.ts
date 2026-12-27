import type { Entry } from '../library-names.ts';
import { arrayTraps, callbackTraps, orderOf } from './library-traps.ts';

/** The methods arrays have in both languages: these compile, whatever they do. */
export const SHARED_ARRAY_METHODS: Record<string, Entry> = {
  reverse: {
    note: 'Returns nothing in Godot, so use the array itself afterwards.',
    cases: {
      in_place: {
        run: 'const a: int[] = [1, 2, 3]; const b = a; a.reverse(); return [a, b];',
      },
      empty: { run: 'const a: int[] = []; a.reverse(); return a;' },
      result: {
        run: 'const a: int[] = [1, 2, 3]; return a.reverse();',
        status: 'refused',
        by: 'converter',
        says: 'changes the list and gives nothing back, so this is',
      },
      chained: {
        run: 'const a: int[] = [1, 2, 3]; return a.reverse().map((x: int) => x * 2);',
        status: 'refused',
        by: 'converter',
        says: 'changes the list and gives nothing back, so this is',
      },
      ...arrayTraps('reverse', (list) => `${list}.reverse(); return ${list};`),
    },
  },
  slice: {
    note: 'Needs a start: write `a.duplicate()` for a copy of all.',
    cases: {
      ranges: {
        run: 'const a: int[] = [1, 2, 3, 4]; return [a.slice(1), a.slice(1, 3), a.slice(0, 0), a.slice(4)];',
      },
      negative: {
        run: 'const a: int[] = [1, 2, 3, 4]; return [a.slice(-2), a.slice(1, -1), a.slice(-3, -1)];',
      },
      out_of_range: {
        run: 'const a: int[] = [1, 2, 3]; return [a.slice(1, 100), a.slice(100), a.slice(-100), a.slice(-100, 2)];',
      },
      copy: {
        run: 'const a: int[] = [1, 2]; const b = a.slice(0); b.append(3); return [a, b];',
      },
      shallow: {
        run: 'const a: int[][] = [[1], [2]]; const b = a.slice(0); b[0]!.append(9); b.append([3]); return [a, b];',
      },
      typed: {
        run: 'const a: float[] = [1, 2, 3]; const b: float[] = a.slice(1); return b[1]! / 2;',
      },
      into_typed: {
        run: 'const a: unknown[] = [1, 2, 3]; const b = a.slice(1) as int[]; return b.map((x) => x + 1);',
      },
      in_loop: {
        run: 'const out: int[] = []; const a: int[] = [1, 2, 3]; for (const x of a.slice(1)) { a.append(x); out.append(x); } return [a, out];',
      },
      backwards: {
        run: 'const a: int[] = [1, 2, 3, 4]; return [a.slice(3, 1), a.slice(2, 0), a.slice(-1, 1)];',
        status: 'fails',
        says: 'Slice step is positive, but bounds are decreasing.',
        why: 'an end before the start logs an error',
      },
      no_arguments: {
        run: 'const a: int[] = [1, 2]; return a.slice();',
        status: 'refused',
        by: 'typescript',
        says: 'Expected 1-4 arguments, but got 0.',
      },
      order: {
        ...orderOf('[1, 2, 3] as int[]', 'slice(this.value(1))'),
      },
      ...arrayTraps('slice', (list) => `return ${list}.slice(1);`),
    },
  },
  sort: {
    test262: ['stable-array-sort'],
    note: 'Sorts numbers as numbers and returns nothing. To compare, use `a.sort_custom((x, y) => x < y)`, which gives a bool and may change the order of equal elements.',
    cases: {
      compare: {
        run: 'const a: int[] = [10, 9, 1]; a.sort((x: int, y: int) => x - y); return a;',
        status: 'refused',
        by: 'converter',
        says: 'takes no function in Godot. Write',
      },
      strings: {
        run: "const a: string[] = ['pear', 'fig', 'Zoo', 'apple', '', 'a10', 'a9']; const b = a; a.sort(); return b;",
      },
      small_numbers: { run: 'const a: int[] = [3, 1, 2]; a.sort(); return a;' },
      numbers: {
        run: 'const a: int[] = [10, 9, 1]; a.sort(); return a;',
        gives: [1, 9, 10],
        status: 'differs',
        doc: 'javascript-names: Arrays',
      },
      negative: {
        run: 'const a: int[] = [-1, -2, 0]; a.sort(); return a;',
        status: 'differs',
        gives: [-2, -1, 0],
        doc: 'javascript-names: Arrays',
      },
      nested: {
        run: 'const a: int[][] = [[2], [10]]; a.sort(); return a;',
        gives: [[2], [10]],
        status: 'differs',
        doc: 'javascript-names: Arrays',
      },
      mixed: {
        run: "const a: unknown[] = ['b', 1, 'a', 2]; a.sort(); return a;",
        gives: ['a', 'b', 1, 2],
        status: 'differs',
        doc: 'javascript-names: Arrays',
      },
      nulls: {
        run: "const a: (string | null)[] = ['z', null, 'a']; a.sort(); return a;",
        status: 'wrong',
        gives: ['a', 'z', null],
        why: '`null` is not sorted as the text "null"',
      },
      emoji: {
        run: "const a: string[] = ['\\uFF5E', '\\u{1F600}']; a.sort(); return a;",
        gives: ['～', '😀'],
        status: 'differs',
        doc: 'javascript-names: Strings',
      },
      result: {
        run: 'const a: int[] = [3, 1, 2]; return a.sort();',
        status: 'refused',
        by: 'converter',
        says: 'changes the list and gives nothing back, so this is',
      },
      ...arrayTraps('sort', (list) => `${list}.sort(); return ${list};`, {
        negative: {
          status: 'differs',
          gives: [-7, -5, 3000000000],
          doc: 'javascript-names: Arrays',
        },
        special: {
          gives: ['<-0>', '<NaN>', 2.5, '<Infinity>'],
          status: 'differs',
          doc: 'javascript-names: Arrays',
        },
      }),
    },
  },
  map: {
    note: 'The callback gets the element only, not the index, and must not change the array: that can crash Godot.',
    cases: {
      basic: {
        run: 'const a: int[] = [1, 2, 3]; const b = a.map((x) => x * 2); return [a, b];',
      },
      empty: { run: 'const a: int[] = []; return a.map((x) => x * 2);' },
      order: {
        run: 'const seen: int[] = []; const a: int[] = [3, 1, 2]; a.map((x) => { seen.append(x); return x; }); return seen;',
      },
      nested: {
        run: 'const a: int[][] = [[1, 2], [3]]; return a.map((row) => row.map((x) => x + 1));',
      },
      same_objects: {
        run: 'const a: int[][] = [[1], [2]]; const b = a.map((x) => x); b[0]!.append(5); return a;',
      },
      chained: {
        run: 'const a: int[] = [1, 2, 3, 4]; return a.filter((x) => x % 2 == 0).map((x) => x * 10).slice(1);',
      },
      into_float: {
        run: 'const a: int[] = [1, 2, 3]; const b: float[] = a.map((x) => x); return b[0]! / 2;',
      },
      rest: {
        run: "const a: string[] = ['a', 'b']; return a.map((...all: any[]) => len(all));",
        status: 'refused',
        by: 'converter',
        says: 'passes only the element in Godot, not the index and the array. For',
      },
      any: {
        run: 'const a: any = [1, 2]; return a.map((x: int, i: int) => i);',
        status: 'fails',
        says: "Error calling method from 'map': 'GDScript::<anonymous lambda>': Method expected 2",
        why: 'on an `any` value, a callback with an index fails',
      },
      ...arrayTraps('map', (list) => `return ${list}.map((x: any) => x);`),
      ...callbackTraps((list, callback) => `${list}.map(${callback})`, {
        default_index: {
          status: 'refused',
          by: 'converter',
          says: 'passes only the element in Godot, not the index and the array. For',
        },
      }),
    },
  },
  filter: {
    note: 'The callback gets the element only and has to return a bool.',
    cases: {
      basic: {
        run: 'const a: int[] = [1, 2, 3, 4]; const b = a.filter((x) => x % 2 == 0); return [a, b];',
      },
      none: { run: 'const a: int[] = [1, 2]; return a.filter((x) => x > 5);' },
      strings: {
        run: "const a: string[] = ['a', '', 'b']; return a.filter((x) => x != '');",
      },
      typed: {
        run: 'const a: int[] = [1, 2, 3]; const b: int[] = a.filter((x) => x > 1); b.append(9); return [a, b];',
      },
      same_objects: {
        run: 'const a: int[][] = [[1], [2]]; const b = a.filter((x) => x.size() == 1); b[0]!.append(5); return a;',
      },
      truthy: {
        run: 'const a: int[] = [0, 1, 2]; return a.filter((x) => x);',
        status: 'refused',
        by: 'typescript',
        says: "Type 'int' is not assignable to type 'boolean'.",
      },
      empty_arrays: {
        run: 'const a: any[] = [[1], [], 0, 2]; return a.filter((x) => x);',
        gives: [[1], 2],
        status: 'differs',
        doc: 'javascript-names: Arrays',
      },
      ...arrayTraps(
        'filter',
        (list) => `return ${list}.filter((x: any) => x != null);`,
      ),
      ...callbackTraps((list, callback) => `${list}.filter(${callback})`, {
        default_index: {
          status: 'refused',
          by: 'converter',
          says: 'passes only the element in Godot, not the index and the array. For',
        },
      }),
    },
  },
  reduce: {
    note: 'The callback gets the result so far and the element, without the index.',
    cases: {
      sum: {
        run: 'const a: int[] = [1, 2, 3]; return a.reduce((sum, x) => sum + x, 0);',
      },
      no_start: {
        run: 'const a: int[] = [5, 2, 3]; return a.reduce((sum, x) => sum - x);',
      },
      one_no_start: {
        run: 'const a: int[] = [5]; return a.reduce((sum, x) => sum - x);',
      },
      empty: {
        run: 'const a: int[] = []; return a.reduce((sum, x) => sum + x, 7);',
      },
      text: {
        run: "const a: string[] = ['b', 'c']; return a.reduce((all, x) => all + x, 'a');",
      },
      into_float: {
        run: "const a: string[] = ['b', 'cc']; return a.reduce((n: float, x) => n + len(x), 0) / 2;",
      },
      into_object: {
        run: "const a: string[] = ['x', 'y']; return a.reduce((all: Record<string, int>, x) => { all[x] = 1; return all; }, {});",
      },
      into_array: {
        run: 'const a: int[] = [1, 2]; return a.reduce((all: int[], x) => { all.append(x * 2); return all; }, []);',
      },
      null_start: {
        run: 'const seen: int[] = []; const a: int[] = [1, 2]; a.reduce((last: int | null, x) => { seen.append(x); return x; }, null); return seen;',
        status: 'refused',
        by: 'converter',
        says: 'as the start of',
      },
      default_index: {
        run: 'const a: int[] = [5, 5, 5]; return a.reduce((sum, x, i: int = 0) => sum + i, 0);',
        status: 'refused',
        by: 'converter',
        says: 'passes only the sum and the element in Godot, not the index and the',
      },
      index: {
        run: 'const a: int[] = [5, 5, 5]; return a.reduce((sum: int, x: int, i: int) => sum + i, 0);',
        status: 'refused',
        by: 'converter',
        says: 'passes only the sum and the element in Godot, not the index and the',
      },
      ...arrayTraps(
        'reduce',
        (list) => `return ${list}.reduce((_last: any, x: any) => x);`,
      ),
      order: {
        ...orderOf(
          '[1, 2, 3] as int[]',
          'reduce((sum, x) => sum + x, this.value(1))',
        ),
      },
    },
  },
  find: {
    note: 'Godot’s `find()` looks for a value and gives its index. Use `const i = a.find_custom(f)`, then `i < 0 ? null : a[i]`.',
    cases: {
      callback: {
        run: 'const a: int[] = [1, 5, 8]; return a.find((x: int) => x > 4);',
        status: 'refused',
        by: 'converter',
        says: 'looks for the value it is given and returns its index, so it looks',
      },
      objects: {
        run: 'const a: { id: int }[] = [{ id: 1 }, { id: 2 }]; return a.find((x: { id: int }) => x.id == 2);',
        status: 'refused',
        by: 'converter',
        says: 'looks for the value it is given and returns its index, so it looks',
      },
      any: {
        run: 'const a: any[] = [1, 5, 8]; return a.find((x: int) => x > 4);',
        status: 'refused',
        by: 'converter',
        says: 'looks for the value it is given and returns its index, so it looks',
      },
      unknown: {
        run: 'const a: unknown[] = [1, 5, 8]; return a.find((x: unknown) => x == 5);',
        status: 'refused',
        by: 'converter',
        says: 'looks for the value it is given and returns its index, so it looks',
      },
      any_value: {
        run: 'const a: any = [1, 5, 8]; return a.find((x: int) => x > 4);',
        status: 'refused',
        by: 'converter',
        says: 'looks for the value it is given and returns its index, so it looks',
      },
      missing: {
        run: "const a: any[] = [1, 5]; return a.find((x: int) => x > 9) ? 'found' : 'none';",
        status: 'refused',
        by: 'converter',
        says: 'looks for the value it is given and returns its index, so it looks',
      },
    },
  },
  fill: {
    note: 'Always fills the whole array, and returns nothing.',
    cases: {
      all: {
        run: 'const a: int[] = [1, 2, 3]; const b = a; a.fill(0); return b;',
      },
      empty: { run: 'const a: int[] = []; a.fill(1); return a;' },
      shared: {
        run: 'const a: int[][] = [[], []]; a.fill([]); a[0]!.append(1); return a;',
      },
      into_float: {
        run: 'const a: float[] = [0.5, 1.5]; a.fill(1); return a[0]! / 2;',
      },
      result: {
        run: 'const a: int[] = [1, 2, 3]; return a.fill(0);',
        status: 'refused',
        by: 'converter',
        says: 'changes the list and gives nothing back, so this is',
      },
      range: {
        run: 'const a: int[] = [1, 2, 3]; a.fill(0, 1); return a;',
        status: 'refused',
        by: 'typescript',
        says: 'Expected 1 arguments, but got 2.',
      },
      range_end: {
        run: 'const a: int[] = [1, 2, 3]; a.fill(0, 1, 2); return a;',
        status: 'refused',
        by: 'typescript',
        says: 'Expected 1 arguments, but got 3.',
      },
      ...arrayTraps(
        'fill',
        (list) => `${list}.fill(${list}[1]!); return ${list};`,
      ),
    },
  },
};
