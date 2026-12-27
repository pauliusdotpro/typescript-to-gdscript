import { gives, same, type Checks } from './check.ts';

const LISTS = ['[1, 2, 3]', '[]', '[-1]', '[3, 1, 3, 2]'];
const DICTS = ['{ a: 1, b: 2 }', '{}', '{ b: 1, a: 2 }'];
const KEYS = ["{ a: 1 }, 'a'", "{ a: 1 }, 'b'", "{}, ''"];

export const DICTIONARIES: Checks = {
  li_new_map: same(
    '_n: int',
    "const m = new Map([['b', 1], ['a', 2]]); m.delete('b'); m.set('b', 3); return [...m.keys()];",
    "const d: Dictionary<string, int> = { b: 1, a: 2 }; d.erase('b'); d.set('b', 3); return d.keys();",
    ['0'],
  ),
  li_map_get: same(
    'd: Dictionary<string, int>, k: string',
    'd[k]',
    'd.get(k)',
    KEYS,
  ),
  li_map_has: same(
    'd: Dictionary<string, int>, k: string',
    'Object.hasOwn(d, k)',
    'd.has(k)',
    KEYS,
  ),
  li_map_set: same(
    'd: Dictionary<string, int>, k: string',
    'd[k] = 9; return d;',
    'd.set(k, 9); return d;',
    KEYS,
  ),
  li_map_delete: same(
    'd: Dictionary<string, int>, k: string',
    'const had = k in d; delete d[k]; return [had, d];',
    'return [d.erase(k), d];',
    KEYS,
  ),
  li_map_clear: same(
    'd: Dictionary<string, int>',
    '{}',
    'd.clear(); return d;',
    DICTS.slice(0, 1).concat("{ '': 0 }"),
    {},
  ),
  li_map_size: same(
    'd: Dictionary<string, int>',
    'Object.keys(d).length',
    'd.size()',
    DICTS,
  ),
  li_map_keys: same(
    'd: Dictionary<string, int>',
    'Object.keys(d)',
    'd.keys()',
    DICTS,
  ),
  li_map_values: same(
    'd: Dictionary<string, int>',
    'Object.values(d)',
    'd.values()',
    DICTS,
  ),
  li_map_for_each: same(
    'd: Dictionary<string, int>',
    'Object.entries(d)',
    'const out: any[] = []; for (const k of d.keys()) out.append([k, d.get(k)]); return out;',
    DICTS,
  ),
  li_map_entries: same(
    'd: Dictionary<string, int>',
    'Object.entries(d)',
    'const out: any[] = []; for (const k of d.keys()) out.append([k, d.get(k)]); return out;',
    DICTS,
  ),
  li_map_get_or_insert: same(
    'd: Dictionary<string, int>, k: string',
    'd[k] ??= 9; return [d[k], d];',
    'const x = d.get_or_add(k, 9); return [x, d];',
    KEYS,
  ),
  li_new_set: same(
    'a: int[]',
    '[...new Set(a)]',
    'const d = Dictionary<int, bool>(); for (const x of a) if (!d.has(x)) d.set(x, true); return d.keys();',
    LISTS,
  ),
  li_set_add: same(
    'a: int[]',
    'return new Set(a).size;',
    'const d = Dictionary<int, bool>(); for (const x of a) d.set(x, true); return d.size();',
    LISTS,
  ),
  li_set_delete: gives(
    [true, false, 1],
    'const d = gd.dict<int, bool>([[1, true], [2, true]]); return [d.erase(1), d.erase(1), d.size()];',
  ),
  li_set_has: gives(
    [true, false],
    'const d = gd.dict<int, bool>([[1, true]]); return [d.has(1), d.has(2)];',
  ),
  li_set_keys: gives(
    [2, 1],
    'const d = gd.dict<int, bool>([[2, true], [1, true]]); return d.keys();',
  ),
  li_set_values: gives(
    [2, 1],
    'const d = gd.dict<int, bool>([[2, true], [1, true]]); return d.keys();',
  ),
  li_set_union: gives(
    [1, 2, 3],
    'const d = gd.dict<int, bool>([[1, true], [2, true]]); return d.merged(gd.dict<int, bool>([[2, true], [3, true]])).keys();',
  ),
  li_set_is_superset_of: gives(
    [true, false, true],
    'const d = gd.dict<int, bool>([[1, true], [2, true]]); return [d.has_all([1]), d.has_all([1, 3]), d.has_all([])];',
  ),

  li_object_static_keys: same(
    'd: Dictionary<string, int>',
    'Object.keys(d)',
    'd.keys()',
    [...DICTS, '{ 2: 1, 1: 1 }'],
    { '{ 2: 1, 1: 1 }': ['2', '1'] },
  ),
  li_object_static_values: same(
    'd: Dictionary<string, int>',
    'Object.values(d)',
    'd.values()',
    DICTS,
  ),
  li_object_static_entries: same(
    'd: Dictionary<string, int>',
    'Object.entries(d)',
    'return d.keys().map((k) => [k, d.get(k)]);',
    DICTS,
  ),
  li_object_static_get_own_property_names: [
    same(
      'd: Dictionary<string, int>',
      'Object.getOwnPropertyNames(d)',
      'd.keys()',
      DICTS,
    ),
    gives(
      true,
      "return this.get_property_list().any((p) => p['name'] == 'script');",
    ),
  ],
  li_object_static_assign: [
    same(
      'd: Dictionary<string, int>, e: Dictionary<string, int>',
      'return Object.assign(d, e);',
      'd.merge(e, true); return d;',
      ['{ a: 1 }, { a: 2, b: 3 }', '{}, {}', '{ a: 1 }, {}'],
    ),
    same(
      'd: Dictionary<string, int>, e: Dictionary<string, int>',
      'return [Object.assign({}, d, e), d];',
      'return [d.merged(e, true), d];',
      ['{ a: 1 }, { a: 2, b: 3 }', '{}, {}', '{ a: 1 }, {}'],
    ),
  ],
  li_object_static_has_own: same(
    'd: Dictionary<string, int>, k: string',
    'Object.hasOwn(d, k)',
    'd.has(k)',
    KEYS,
  ),
  li_object_has_own_property: same(
    'd: Dictionary<string, int>, k: string',
    'd.hasOwnProperty(k)',
    'd.has(k)',
    KEYS,
  ),
  li_object_static_is: same(
    'a: any, b: any',
    'Object.is(a, b)',
    'is_same(a, b)',
    [
      '1, 1',
      "'a', 'a'",
      '[1], [1]',
      'null, null',
      '1, 2',
      "1, 'a'",
      'NAN, NAN',
    ],
  ),
  li_object_static_freeze: gives(
    [true, false],
    'const d = { a: 1 }; const before = d.is_read_only(); d.make_read_only(); return [d.is_read_only(), before];',
  ),
  li_object_static_is_frozen: gives(
    [true, false],
    'const d = { a: 1 }; const before = d.is_read_only(); d.make_read_only(); return [d.is_read_only(), before];',
  ),
  li_structured_clone: same(
    'a: any[]',
    'const b = JSON.parse(JSON.stringify(a)); b[0].push(9); return [a, b];',
    'const b = a.duplicate(true); b[0].append(9); return [a, b];',
    ['[[1], 2]', '[[]]'],
  ),
  li_reflect_static_delete_property: same(
    'd: Dictionary<string, int>',
    "Reflect.deleteProperty(d, 'a'); return d;",
    "d.erase('a'); return d;",
    DICTS,
  ),
  li_reflect_static_get: same(
    'd: Dictionary<string, int>',
    "Reflect.get(d, 'a')",
    "d.get('a')",
    DICTS,
  ),
  li_reflect_static_set: same(
    'd: Dictionary<string, int>',
    "Reflect.set(d, 'a', 2); return d;",
    "d.set('a', 2); return d;",
    DICTS,
  ),
  li_reflect_static_own_keys: [
    same('d: Dictionary<string, int>', 'Reflect.ownKeys(d)', 'd.keys()', DICTS),
    gives(true, 'return this.get_property_list().size() > 0;'),
  ],
  li_reflect_static_apply: same(
    'n: int',
    'const f = (x) => x * 2; return Reflect.apply(f, null, [n]);',
    'const f = (x: int) => x * 2; return f.callv([n]);',
    ['4', '-1'],
  ),
  li_function_apply: same(
    'n: int',
    'const f = (x, y) => x - y; return f.apply(null, [n, 1]);',
    'const f = (x: int, y: int) => x - y; return f.callv([n, 1]);',
    ['4', '-1'],
  ),
  li_function_call: gives(8, 'const f = (x: int) => x * 2; return f.call(4);'),
  li_function_bind: gives(
    [[2, 1], 1],
    'const f = (a: int, b: int) => [a, b]; const g = f.bind(1); return [g(2), this.get_instance_id.bind()() == this.get_instance_id() ? 1 : 0];',
  ),
  li_function_length: gives(
    [0, 2],
    'const f = () => 1; const g = (a: int, b: int) => a + b; return [f.get_argument_count(), g.get_argument_count()];',
  ),
  li_function_name: gives('get_class', 'return this.get_class.get_method();'),
};
