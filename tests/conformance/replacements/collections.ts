import { gives, same, type Checks } from './check.ts';

const LISTS = ['[1, 2, 3]', '[]', '[-1]', '[3, 1, 3, 2]'];
const FULL = ['[1, 2, 3]', '[-1]', '[3, 1, 3, 2]'];

export const COLLECTIONS: Checks = {
  li_new_array: [
    same(
      'n: int',
      'return new Array(n).length;',
      'const a: int[] = []; a.resize(n); return a.size();',
      ['3', '0'],
    ),
    gives([1], 'const a = Array<int>(); a.append(1); return a;'),
  ],
  li_array_static_is_array: same(
    'x: unknown',
    'Array.isArray(x)',
    'x instanceof Array',
    ['[1]', '[]', '5', "'a'", 'null', '{}'],
  ),
  li_array_static_from: [
    same(
      'a: int[]',
      'const b = Array.from(a); b.push(9); return [a, b];',
      'const b = a.duplicate(); b.append(9); return [a, b];',
      LISTS,
    ),
    same('n: int', 'Array.from({ length: n }, (_, i) => i)', 'range(n)', [
      '3',
      '0',
    ]),
  ],
  li_array_length: same('a: int[]', 'a.length', 'a.size()', LISTS),
  li_array_pop: same(
    'a: int[]',
    'const x = a.pop(); return [x, a];',
    'const x = a.pop_back(); return [x, a];',
    LISTS,
  ),
  li_array_shift: same(
    'a: int[]',
    'const x = a.shift(); return [x, a];',
    'const x = a.pop_front(); return [x, a];',
    LISTS,
  ),
  li_array_push: same(
    'a: any[], x: any',
    'a.push(x); return a;',
    'a.append(x); return a;',
    ['[1], 2', '[], null', '[1], [2]'],
  ),
  li_array_unshift: same(
    'a: any[], x: any',
    'a.unshift(x); return a;',
    'a.push_front(x); return a;',
    ['[1], 2', '[], null', '[1], [2]'],
  ),
  li_array_concat: [
    same(
      'a: int[], b: int[]',
      '[a.concat(b), a]',
      'return [gd.ops.add(a, b), a];',
      ['[1], [2, 3]', '[], []', '[1], []'],
    ),
    same(
      'a: int[], b: int[]',
      'a.push(...b); return a;',
      'a.append_array(b); return a;',
      ['[1], [2, 3]', '[], []'],
    ),
  ],
  li_array_join: same('a: string[], s: string', 'a.join(s)', 's.join(a)', [
    "['a', 'b'], '-'",
    "[], '-'",
    "['a'], ', '",
    "['', ''], '😀'",
  ]),
  li_array_sort: [
    same(
      'a: int[]',
      'return a.sort((x, y) => x - y);',
      'a.sort_custom((x, y) => x < y); return a;',
      [...LISTS, '[10, 9, -1, 100]'],
    ),
    same(
      'n: int',
      'return Array.from({ length: n }, (_, i) => ({ k: 0, i })).sort((x, y) => x.k - y.k).map((x) => x.i);',
      'const a: { k: int; i: int }[] = []; for (const i of range(n)) a.append({ k: 0, i: i }); a.sort_custom((x, y) => x.k < y.k); return a.map((x) => x.i);',
      ['3', '17'],
      { 17: [16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0] },
    ),
  ],
  li_array_splice: [
    same(
      'a: int[], i: int',
      'a.splice(i, 1); return a;',
      'a.remove_at(i); return a;',
      ['[1, 2, 3], 1', '[1, 2, 3], 0', '[1, 2, 3], 2'],
    ),
    same(
      'a: int[], i: int',
      'a.splice(i, 0, 9); return a;',
      'a.insert(i, 9); return a;',
      ['[1, 2, 3], 1', '[1, 2, 3], 3', '[], 0'],
    ),
  ],
  li_array_index_of: same('a: int[], x: int', 'a.indexOf(x)', 'a.find(x)', [
    '[1, 2, 2], 2',
    '[1], 5',
    '[], 0',
  ]),
  li_array_last_index_of: same(
    'a: int[], x: int',
    'a.lastIndexOf(x)',
    'a.rfind(x)',
    ['[1, 2, 2], 2', '[1], 5', '[], 0'],
  ),
  li_array_includes: [
    same(
      'a: any[], x: any',
      'a.includes(x)',
      'a.has(x)',
      ['[1, 2], 2', '[1], 5', '[], null', '[null], null', '[[1]], [1]'],
      { '[[1]], [1]': true },
    ),
    same('a: any[], x: float', 'a.includes(x)', 'a.has(x)', [
      '[1.5], 1.5',
      '[2], 2',
    ]),
  ],
  li_array_every: same(
    'a: int[]',
    'a.every((x) => x > 1)',
    'a.all((x) => x > 1)',
    LISTS,
  ),
  li_array_some: same(
    'a: int[]',
    'a.some((x) => x > 1)',
    'a.any((x) => x > 1)',
    LISTS,
  ),
  li_array_find: [
    same(
      'a: int[]',
      'a.find((x) => x > 1)',
      'const i = a.find_custom((x) => x > 1); return i < 0 ? null : a[i];',
      LISTS,
    ),
    gives([1, -1], 'const a: int[] = [5, 7]; return [a.find(7), a.find(1)];'),
  ],
  li_new_object: gives(
    { a: 1 },
    'const o: Record<string, int> = {}; o.a = 1; const other = new Object(); other.free(); return o;',
  ),
  li_array_find_index: same(
    'a: int[]',
    'a.findIndex((x) => x > 1)',
    'a.find_custom((x) => x > 1)',
    LISTS,
  ),
  li_array_find_last_index: same(
    'a: int[]',
    'a.findLastIndex((x) => x > 1)',
    'a.rfind_custom((x) => x > 1)',
    LISTS,
  ),
  li_array_keys: same('a: int[]', '[...a.keys()]', 'range(a.size())', LISTS),
  li_array_entries: same(
    'a: int[]',
    '[...a.entries()]',
    'const out: int[][] = []; for (const i of range(a.size())) out.append([i, a[i]!]); return out;',
    LISTS,
  ),
  li_array_flat: same(
    'a: int[][]',
    'a.flat()',
    'const out: int[] = []; for (const x of a) out.append_array(x as int[]); return out;',
    ['[[1], [], [2, 3]]', '[]'],
  ),
  li_array_at: [
    same('a: int[]', 'a.at(-1)', 'a[-1]', FULL),
    same('a: int[]', 'a.at(-1)', 'a.back()', FULL),
  ],
  li_array_slice: same(
    'a: int[]',
    'const b = a.slice(); b.push(9); return [a, b];',
    'const b = a.duplicate(); b.append(9); return [a, b];',
    LISTS,
  ),
  li_array_to_reversed: same(
    'a: int[]',
    '[a.toReversed(), a]',
    'const b = a.duplicate(); b.reverse(); return [b, a];',
    LISTS,
  ),
  li_array_to_sorted: same(
    'a: int[]',
    'return [a.toSorted((x, y) => x - y), a];',
    'const b = a.duplicate(); b.sort(); return [b, a];',
    LISTS,
  ),
  li_array_with: same(
    'a: int[]',
    '[a.with(0, 9), a]',
    'const b = a.duplicate(); b[0] = 9; return [b, a];',
    FULL,
  ),
  li_array_to_string: gives(
    ['[1, 2, 3]', '[]', '["a"]'],
    "return [str([1, 2, 3]), str([]), str(['a'])];",
  ),
  li_iterator_map: same(
    'a: int[]',
    'a.values().map((x) => x * 2).toArray()',
    'a.map((x) => x * 2)',
    LISTS,
  ),
  li_iterator_filter: same(
    'a: int[]',
    'a.values().filter((x) => x > 1).toArray()',
    'a.filter((x) => x > 1)',
    LISTS,
  ),
  li_iterator_take: same(
    'a: int[], n: int',
    'a.values().take(n).toArray()',
    'a.slice(0, n)',
    ['[1, 2, 3], 2', '[1], 5', '[1, 2], 0', '[], 1'],
  ),
  li_iterator_drop: same(
    'a: int[], n: int',
    'a.values().drop(n).toArray()',
    'a.slice(n)',
    ['[1, 2, 3], 2', '[1], 5', '[1, 2], 0', '[], 1'],
  ),
  li_iterator_reduce: same(
    'a: int[]',
    'a.values().reduce((x, y) => x - y)',
    'a.reduce((x, y) => x - y)',
    FULL,
  ),
  li_iterator_some: same(
    'a: int[]',
    'a.values().some((x) => x > 1)',
    'a.any((x) => x > 1)',
    LISTS,
  ),
  li_iterator_every: same(
    'a: int[]',
    'a.values().every((x) => x > 1)',
    'a.all((x) => x > 1)',
    LISTS,
  ),
  li_iterator_find: same(
    'a: int[]',
    'a.findIndex((x) => x > 1)',
    'a.find_custom((x) => x > 1)',
    LISTS,
  ),
  li_iterator_chunks: gives(
    [[1, 2], [3]],
    'const a: int[] = [1, 2, 3]; return range(0, a.size(), 2).map((i) => a.slice(i, i + 2));',
  ),
  li_iterator_includes: same('a: int[]', 'a.includes(1)', 'a.has(1)', LISTS),
  li_iterator_static_zip: gives(
    [
      [1, 3],
      [2, 4],
    ],
    'const a: int[] = [1, 2]; const b: int[] = [3, 4]; return range(a.size()).map((i) => [a[i], b[i]]);',
  ),
  li_new_iterator: gives(
    [0, 1, 'k'],
    'const out: any[] = []; for (const i of range(2)) out.append(i); for (const k of { k: 1 }.keys()) out.append(k); return out;',
  ),
};
