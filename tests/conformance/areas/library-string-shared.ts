import type { Entry } from '../library-names.ts';
import { orderOf, stringTraps } from './library-traps.ts';

/** The methods strings have in both languages: these compile, whatever they do. */
export const SHARED_STRING_METHODS: Record<string, Entry> = {
  length: {
    note: 'Use `length()`, which counts an emoji as one character.',
    cases: {
      number: {
        run: "const n: int = 'abc'.length; return n;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      condition: {
        run: "const s = 'abc' as string; if (s.length) return 1; return 2;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      compare: {
        run: "const s = 'abc' as string; return s.length > 2;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      loop: {
        run: "const s = 'abc'; let n: int = 0; for (let i: int = 0; i < s.length; i++) n += 1; return n;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      value: {
        run: "return 'abc'.length;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      template: {
        run: "const s = 'abc'; return `${s.length}`;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      equal: {
        run: "const s = 'abc'; return (s.length as unknown) === 3;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      in_object: {
        run: "const s = 'abc'; const o: Record<string, unknown> = { n: s.length }; return o;",
        status: 'refused',
        by: 'converter',
        says: 'is the method itself, not its result. Write',
      },
      any: {
        run: 'const s: any = this.text(); return s.length;',
        members: "  text(): any { return 'abc'; }",
        status: 'warned',
        says: 'Arrays and texts have no number',
        gives: '<function>',
      },
      any_loop: {
        run: 'const s: any = this.text(); let n: int = 0; for (let i: int = 0; i < s.length; i++) n += 1; return n;',
        members: "  text(): any { return 'ab'; }",
        status: 'warned',
        says: 'Arrays and texts have no number',
      },
    },
  },
  match: {
    note: 'Godot’s `match()` compares the whole string with a pattern of `*` and `?`; use `RegEx.create_from_string(pattern)!.search(text)`.',
    cases: {
      regex: {
        run: "return 'abc'.match(/b/) ? 'yes' : 'no';",
        status: 'refused',
        by: 'converter',
        says: 'Unsupported expression: RegularExpressionLiteral',
      },
      found: {
        run: "return 'abc'.match('b') ? 'yes' : 'no';",
        status: 'warned',
        says: 'compares the whole text with a pattern that knows only',
        gives: 'no',
      },
      whole: { run: "return 'abc'.match('abc') ? 'yes' : 'no';" },
      result: {
        run: "const m: any = 'abc'.match('abc'); return m[0];",
        status: 'refused',
        by: 'godot',
        says: 'Cannot use subscript operator on a base of type "bool".',
      },
      dot: {
        run: "return 'abc'.match('a.c') ? 'yes' : 'no';",
        status: 'warned',
        says: 'compares the whole text with a pattern that knows only',
        gives: 'no',
      },
      star: {
        run: "return 'aab'.match('^a*b$') ? 'yes' : 'no';",
        status: 'warned',
        says: 'compares the whole text with a pattern that knows only',
        gives: 'no',
      },
      not_found: {
        run: "return 'abc'.match('x') == null;",
        status: 'warned',
        says: 'compares the whole text with a pattern that knows only',
        gives: false,
      },
      ...stringTraps('match', (text) => `(${text}.match('a-b-c') ? 1 : 2)`),
    },
  },
  replace: {
    note: 'Replaces every match, not only the first one.',
    test262: ['Symbol.replace'],
    cases: {
      one: { run: "return 'a-b'.replace('-', '+');" },
      missing: { run: "return 'abc'.replace('x', 'y');" },
      delete: { run: "return 'a-b'.replace('-', '');" },
      copy: {
        run: "const s = 'a-b'; const t = s.replace('-', '+'); return [s, t];",
      },
      twice: {
        run: "return 'a-b-c'.replace('-', '+');",
        gives: 'a+b+c',
        status: 'differs',
        doc: 'javascript-names: Strings',
      },
      in_chain: {
        run: "return 'a-b-c'.replace('-', '+').replace('-', '=');",
        gives: 'a+b+c',
        status: 'differs',
        doc: 'javascript-names: Strings',
      },
      dollar: {
        run: "return 'abc'.replace('b', '[$&]');",
        status: 'warned',
        says: "has no special meaning in Godot's",
        gives: 'a[$&]c',
      },
      dollars: {
        run: "return 'price'.replace('price', '$$5');",
        status: 'warned',
        says: "has no special meaning in Godot's",
        gives: '$$5',
      },
      empty: {
        run: "return 'abc'.replace('', '-');",
        status: 'wrong',
        gives: 'abc',
        why: 'an empty text is not found at the start',
      },
      callback: {
        run: "return 'abc'.replace('b', (m: string) => m + m);",
        status: 'refused',
        by: 'typescript',
        says: "Argument of type '(m: string) => string' is not assignable to parameter of type 'string'.",
      },
      regex: {
        run: "return 'abc'.replace(/b/, 'x');",
        status: 'refused',
        by: 'converter',
        says: 'Unsupported expression: RegularExpressionLiteral',
      },
      any_callback: {
        run: "const s: any = this.text(); return s.replace('b', (m: string) => m + m);",
        status: 'refused',
        by: 'godot',
        says: 'Invalid argument for "replace()" function: argument 2 should be "String" but is "Callable".',
        members: "  text(): any { return 'abc'; }",
      },
      order: {
        ...orderOf("'a-b-c'", 'replace("a", this.value("x"))'),
      },
      ...stringTraps('replace', (text) => `${text}.replace('a', 'x')`),
    },
  },
  split: {
    note: 'Without an argument it splits into characters, and it has no limit.',
    test262: ['Symbol.split'],
    cases: {
      basic: { run: "return 'a,b,c'.split(',');" },
      longer: { run: "return 'a, b, c'.split(', ');" },
      empty_parts: { run: "return ',a,b,'.split(',');" },
      not_found: { run: "return 'abc'.split('x');" },
      characters: { run: "return 'abc'.split('');" },
      empty: { run: "return ''.split(',');" },
      mapped: {
        run: "const out: int[] = []; for (const part of 'a,bb'.split(',')) out.append(len(part)); return out;",
      },
      append: {
        run: "const a = 'a,b'.split(','); const b = a; b.append('c'); return [a, b];",
      },
      append_field: {
        run: "this.parts = 'a,b'.split(','); const b = this.parts; b.append('c'); return this.parts;",
        members: '  parts: any = null;',
      },
      append_twice: {
        run: "const o: Record<string, any> = { a: 'a,b'.split(',') }; o.a.append('c'); return o.a;",
      },
      into_array: {
        run: "const a: string[] = 'a,b'.split(','); a.append('c'); return a;",
        status: 'refused',
        by: 'typescript',
        says: "Type 'PackedStringArray' is missing the following properties from type 'string[]': all,",
      },
      array_method: {
        run: "return 'a,b'.split(',').map((x: string) => x + x);",
        status: 'refused',
        by: 'typescript',
        says: "Property 'map' does not exist on type 'PackedStringArray'.",
      },
      no_arguments: {
        run: "return 'abc'.split();",
        status: 'refused',
        by: 'converter',
        says: 'without a separator gives the single characters in Godot, not the',
      },
      empty_characters: {
        run: "return ''.split('');",
        gives: [''],
        status: 'differs',
        doc: 'javascript-names: Strings',
      },
      emoji: {
        run: "return len('\\u{1F600}'.split(''));",
        status: 'differs',
        gives: 1,
        doc: 'javascript-names: Strings',
      },
      limit: {
        run: "return 'a,b,c'.split(',', 2);",
        status: 'refused',
        by: 'converter',
        says: 'The second argument of',
      },
      regex: {
        run: "return 'a1b'.split(/\\d/);",
        status: 'refused',
        by: 'converter',
        says: 'Unsupported expression: RegularExpressionLiteral',
      },
      any_limit: {
        run: "const s: any = this.text(); return s.split(',', 2);",
        members: "  text(): any { return 'a,b,c'; }",
        status: 'refused',
        by: 'converter',
        says: 'The second argument of',
      },
      order: {
        ...orderOf("'a-b-c'", 'split(this.value("-"))'),
      },
      ...stringTraps('split', (text) => `${text}.split('-')`),
    },
  },
  substr: {
    note: 'The start may not be negative; use `right(n)` for the end of a string.',
    cases: {
      basic: {
        run: "return ['abcdef'.substr(1, 2), 'abcdef'.substr(2), 'abcdef'.substr(0, 0)];",
      },
      too_long: { run: "return ['abc'.substr(1, 100), 'abc'.substr(3)];" },
      after_end: { run: "return 'abc'.substr(5);" },
      after_end_length: { run: "return 'abc'.substr(5, 1);" },
      negative: {
        run: "return 'abcdef'.substr(-2);",
        status: 'refused',
        by: 'converter',
        says: 'does not count from the end in Godot, and gives an empty text. Write',
      },
      negative_length: {
        run: "return 'abcdef'.substr(-3, 2);",
        status: 'refused',
        by: 'converter',
        says: 'does not count from the end in Godot, and gives an empty text. Write',
      },
      minus_one: {
        run: "return 'abcdef'.substr(2, -1);",
        gives: 'cdef',
        status: 'differs',
        doc: 'javascript-names: Strings',
      },
      emoji: {
        run: "return 'a\\u{1F600}b'.substr(3);",
        status: 'differs',
        gives: '',
        doc: 'javascript-names: Strings',
      },
      order: {
        ...orderOf("'a-b-c'", 'substr(this.value(1), 2)'),
      },
      ...stringTraps('substr', (text) => `${text}.substr(1, 2)`, {
        emoji: {
          status: 'differs',
          gives: 'ab',
          doc: 'javascript-names: Strings',
        },
      }),
      fraction: {
        run: "const n: float = 1.7; return 'abcdef'.substr(n, n * 2);",
      },
      from_json_number: {
        run: "const d = JSON.parse_string('{\"n\": 2}') as { n: int }; return 'abcdef'.substr(d.n, d.n);",
        js: false,
        expect: 'cd',
      },
    },
  },
  repeat: {
    cases: {
      basic: {
        run: "return ['ab'.repeat(3), 'ab'.repeat(1), 'ab'.repeat(0), ''.repeat(5)];",
      },
      variable: { run: "const n: int = 2; return `[${'-'.repeat(n * 2)}]`;" },
      fraction: { run: "const n: float = 2.7; return 'a'.repeat(n);" },
      padding: { run: "const s = '7'; return '0'.repeat(3 - len(s)) + s;" },
      any: {
        run: 'const s: any = this.text(); return s.repeat(2);',
        members: "  text(): any { return 'ab'; }",
      },
      order: {
        ...orderOf("'a-b-c'", 'repeat(this.value(2))'),
      },
      ...stringTraps('repeat', (text) => `${text}.repeat(2)`),
      from_json_number: {
        run: "const d = JSON.parse_string('{\"n\": 2}') as { n: int }; return 'ab'.repeat(d.n);",
        js: false,
        expect: 'abab',
      },
      any_count: { run: "const n: any = 2.5; return 'ab'.repeat(n);" },
      null_count: {
        run: "const n: any = null; return 'ab'.repeat(n);",
        status: 'fails',
        says: "Invalid type in function 'repeat' in base 'String'.",
        why: 'on an `any` value, it fails only when it runs',
      },
    },
  },
};
