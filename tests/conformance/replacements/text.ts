import { gives, same, type Checks } from './check.ts';

const TEXTS = ["'abc'", "''", "'Ab-Cd'", "' é😀 '"];
const PLAIN = ["'abc'", "'aXbX'", "'a.b'"];
const PAIRS = ["'abcb', 'b'", "'abc', 'x'", "'', 'a'", "'a😀b', 'b'"];
const HAS = [...PAIRS, "'abc', 'abc'"];

export const TEXT: Checks = {
  li_string_length: same(
    's: string',
    's.length',
    's.length()',
    ["'abc'", "''", "'a😀'"],
    { "'a😀'": 2 },
  ),
  li_string_at: same('s: string', 's.at(-1)', 's[-1]', PLAIN),
  li_string_char_at: same('s: string, i: int', 's.charAt(i)', 's[i]', [
    "'abc', 1",
    "'abc', 0",
    "'é', 0",
  ]),
  li_string_char_code_at: same(
    's: string, i: int',
    's.charCodeAt(i)',
    's.unicode_at(i)',
    ["'abc', 1", "'é', 0"],
  ),
  li_string_code_point_at: same(
    's: string, i: int',
    's.codePointAt(i)',
    's.unicode_at(i)',
    ["'abc', 1", "'😀', 0"],
  ),
  li_string_static_from_char_code: same(
    'n: int',
    'String.fromCharCode(n)',
    'String.chr(n)',
    ['65', '233', '10'],
  ),
  li_string_static_from_code_point: same(
    'n: int',
    'String.fromCodePoint(n)',
    'String.chr(n)',
    ['65', '128512'],
  ),
  li_string_concat: same('a: string, b: string', 'a.concat(b)', 'a + b', [
    "'a', 'b'",
    "'', ''",
  ]),
  li_string_includes: same(
    's: string, t: string',
    's.includes(t)',
    's.contains(t)',
    HAS,
  ),
  li_string_starts_with: same(
    's: string, t: string',
    's.startsWith(t)',
    's.begins_with(t)',
    [...HAS, "'abc', 'a'", "'abc', ''"],
  ),
  li_string_ends_with: same(
    's: string, t: string',
    's.endsWith(t)',
    's.ends_with(t)',
    [...HAS, "'abc', ''"],
  ),
  li_string_index_of: same(
    's: string, t: string',
    's.indexOf(t)',
    's.find(t)',
    HAS,
    { "'a😀b', 'b'": 2 },
  ),
  li_string_last_index_of: same(
    's: string, t: string',
    's.lastIndexOf(t)',
    's.rfind(t)',
    HAS,
    { "'a😀b', 'b'": 2 },
  ),
  li_string_search: [
    same('s: string, t: string', 's.search(t)', 's.find(t)', [
      "'abc', 'b'",
      "'abc', 'x'",
    ]),
    same(
      's: string',
      's.search(/b+/)',
      "const m = RegEx.create_from_string('b+')!.search(s); return m != null ? m.get_start() : -1;",
      ["'abbc'", "'xyz'"],
    ),
  ],
  li_string_replace_all: same(
    's: string, t: string',
    "s.replaceAll(t, '+')",
    "s.replace(t, '+')",
    HAS,
  ),
  li_string_slice: [
    same('s: string, a: int, b: int', 's.slice(a, b)', 's.substr(a, b - a)', [
      "'abcdef', 1, 3",
      "'abcdef', 0, 6",
      "'abc', 1, 1",
    ]),
    same('s: string, n: int', 's.slice(0, -n)', 's.left(-n)', [
      "'abcdef', 2",
      "'ab', 5",
    ]),
    same('s: string, n: int', 's.slice(-n)', 's.right(n)', [
      "'abcdef', 2",
      "'ab', 5",
    ]),
  ],
  li_string_substring: same(
    's: string, a: int, b: int',
    's.substring(a, b)',
    's.substr(a, b - a)',
    ["'abcdef', 1, 3", "'abc', 0, 3", "'abc', 1, 1"],
  ),
  li_string_substr: same('s: string, n: int', 's.substr(-n)', 's.right(n)', [
    "'abcdef', 2",
    "'ab', 5",
  ]),
  li_string_to_upper_case: same(
    's: string',
    's.toUpperCase()',
    's.to_upper()',
    TEXTS,
  ),
  li_string_to_lower_case: same(
    's: string',
    's.toLowerCase()',
    's.to_lower()',
    [...TEXTS, "'É'"],
  ),
  li_string_to_locale_upper_case: same(
    's: string',
    's.toLocaleUpperCase()',
    's.to_upper()',
    TEXTS,
  ),
  li_string_to_locale_lower_case: same(
    's: string',
    's.toLocaleLowerCase()',
    's.to_lower()',
    TEXTS,
  ),
  li_string_trim: same('s: string', 's.trim()', 's.strip_edges()', [
    "' a b '",
    "'\\n\\ta\\r\\n'",
    "''",
    "'  '",
  ]),
  li_string_trim_start: same(
    's: string',
    's.trimStart()',
    's.strip_edges(true, false)',
    ["' a '", "'\\ta\\n'", "''"],
  ),
  li_string_trim_end: same(
    's: string',
    's.trimEnd()',
    's.strip_edges(false, true)',
    ["' a '", "'\\ta\\n'", "''"],
  ),
  li_string_pad_start: same(
    's: string, n: int',
    "s.padStart(n, '0')",
    "s.lpad(n, '0')",
    ["'7', 3", "'1234', 3", "'', 2"],
  ),
  li_string_pad_end: same(
    's: string, n: int',
    "s.padEnd(n, '0')",
    "s.rpad(n, '0')",
    ["'7', 3", "'1234', 3", "'', 2"],
  ),
  li_string_locale_compare: [
    same(
      'a: string, b: string',
      'a < b ? -1 : a > b ? 1 : 0',
      'a.casecmp_to(b)',
      ["'a', 'b'", "'b', 'a'", "'a', 'a'", "'B', 'a'"],
    ),
    same(
      'a: string, b: string',
      "a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })",
      'a.naturalnocasecmp_to(b)',
      ["'a', 'B'", "'a10', 'a9'", "'A', 'a'"],
    ),
  ],
  li_intl_collator: same(
    'a: string, b: string',
    "a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })",
    'a.naturalnocasecmp_to(b)',
    ["'a', 'B'", "'a10', 'a9'", "'A', 'a'"],
  ),
  li_string_symbol_iterator: same(
    's: string',
    '[...s]',
    "const out: string[] = []; for (const c of s.split('')) out.append(c); return out;",
    ["'abc'", "'a😀'", "'a'"],
  ),
  li_new_string: [
    gives(
      ['1', '1.5', '<null>', '[1, 2]', '{ "a": 1 }', '3.0', '3'],
      'const n: float = 3; return [str(1), str(1.5), str(null), str([1, 2]), str({ a: 1 }), str(n), str(int(n))];',
    ),
  ],
  li_object_to_string: gives(
    ['5', 'mine'],
    'return [str(5), str(this)];',
    "  _to_string(): string { return 'mine'; }",
  ),
  li_encode_uri_component: [
    same('s: string', 'encodeURIComponent(s)', 's.uri_encode()', [
      "'a b'",
      "'é/&?=+'",
      "''",
      "'a-b_c.d~'",
    ]),
    same('s: string', 'decodeURIComponent(s)', 's.uri_decode()', [
      "'a%20b'",
      "'%C3%A9'",
      "''",
    ]),
  ],

  li_json_static_parse: [
    same('s: string', 'JSON.parse(s)', 'JSON.parse_string(s)', [
      '\'{"a": [1.5, null, true]}\'',
      "'[]'",
      '\'"x"\'',
      "'-2e3'",
      "' {} '",
    ]),
    gives(
      true,
      "const save = JSON.parse_string('{\"n\": 5}') as { n: int }; return str(save.n) == '5';",
    ),
  ],
  li_json_static_stringify: same(
    'x: any',
    'JSON.stringify(x)',
    "JSON.stringify(x, '', false, true)",
    ['{ b: 1, a: 2 }', '[0.1 + 0.2, 0.1 / 3]', "['a', null, true]", '{}', '[]'],
  ),
  li_console_dir: gives(
    '{\n  "a": [\n    1\n  ]\n}',
    "const text = JSON.stringify({ a: [1] }, '  '); print(text); return text;",
  ),

  li_new_regexp: same(
    's: string',
    "new RegExp('b').test(s)",
    "return RegEx.create_from_string('b')!.search(s) != null;",
    PLAIN.concat("''"),
  ),
  li_regexp_test: same(
    's: string',
    '/b+$/.test(s)',
    "return RegEx.create_from_string('b+$')!.search(s) != null;",
    ["'abb'", "'abc'", "''"],
  ),
  li_regexp_exec: same(
    's: string',
    'return /b(.)/.exec(s)?.[1] ?? null;',
    "const m = RegEx.create_from_string('b(.)')!.search(s); return m != null ? m.get_string(1) : null;",
    ["'abc'", "'xyz'", "''", "'b😀'"].slice(0, 3),
  ),
  li_string_match: [
    gives(
      [true, true, false],
      "return ['abc'.match('a*'), 'abc'.match('a?c'), 'abc'.match('b')];",
    ),
    same(
      's: string',
      'return s.match(/b./)?.[0] ?? null;',
      "const m = RegEx.create_from_string('b.')!.search(s); return m != null ? m.get_string() : null;",
      ["'abc'", "'xyz'"],
    ),
  ],
  li_string_match_all: same(
    's: string',
    'return [...s.matchAll(/b./g)].map((m) => m[0]);',
    "return RegEx.create_from_string('b.')!.search_all(s).map((m) => m.get_string());",
    ["'abcbd'", "'xyz'"],
  ),
  li_regexp_source: gives(
    'b+',
    "return RegEx.create_from_string('b+')!.get_pattern();",
  ),
  li_regexp_flags: same(
    's: string',
    '/b/i.test(s)',
    "return RegEx.create_from_string('(?i)b')!.search(s) != null;",
    ["'aBc'", "'abc'", "'ac'"],
  ),
  li_regexp_flag_properties: same(
    's: string',
    '/b/i.test(s)',
    "return RegEx.create_from_string('(?i)b')!.search(s) != null;",
    ["'aBc'", "'abc'", "'ac'"],
  ),
  li_regexp_last_index: gives(
    [1, 3],
    "const re = RegEx.create_from_string('b')!; return [re.search('abab')!.get_start(), re.search('abab', 2)!.get_start()];",
  ),
};
