import type { Area } from '../feature.ts';
import { featuresOf } from '../library-names.ts';
import { placesOf } from './library-traps.ts';

export const libraryJson: Area = {
  title: 'JSON',
  section: 'library',
  features: featuresOf('JSON', {
    statics: {
      parse: {
        note: 'Use `JSON.parse_string(text)`, which gives `null` for a text that is no JSON, and floats for all numbers, also where the type says `int`.',
        cases: {
          refused: {
            run: 'return JSON.parse(\'{"a": 1}\');',
            status: 'refused',
            by: 'typescript',
            says: "Property 'parse' does not exist on type 'typeof JSON'.",
          },
          reviver: {
            run: "return JSON.parse('[1]', (k: string, v: any) => v);",
            status: 'refused',
            by: 'typescript',
            says: "Property 'parse' does not exist on type 'typeof JSON'.",
          },
        },
      },
      stringify: {
        test262: ['well-formed-json-stringify'],
        note: "Sorts the keys and shortens fractions: write `JSON.stringify(x, '', false, true)` to keep both.",
        cases: {
          object: {
            run: "return JSON.stringify({ a: 1, b: 'x', c: [true, null] });",
          },
          empty: {
            run: "return [JSON.stringify({}), JSON.stringify([]), JSON.stringify('')];",
          },
          values: {
            run: "return [JSON.stringify(1), JSON.stringify('a'), JSON.stringify(null), JSON.stringify(false), JSON.stringify(1.5)];",
          },
          escapes: { run: "return JSON.stringify('a\"b\\\\c\\n\\t/é😀');" },
          control: {
            run: "return JSON.stringify('a\\u0001b') == '\"a\\\\u0001b\"';",
            gives: false,
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          vertical_tab: {
            run: "return JSON.stringify('a\\vb') == '\"a\\\\u000bb\"';",
            gives: false,
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          form_feed: { run: "return JSON.stringify('a\\bc\\fd');" },
          nested: {
            run: 'const a: int[][] = [[1], [2, 3]]; return JSON.stringify({ a: { b: a } });',
          },
          key_order: {
            run: 'return JSON.stringify({ z: 1, a: 2 });',
            gives: '{"a":2,"z":1}',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          fraction: {
            run: 'return JSON.stringify({ x: 0.1 + 0.2 });',
            gives: '{"x":0.3}',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          whole_float: {
            run: 'const n: number = 3; return JSON.stringify({ n: n });',
            gives: '{"n":3.0}',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          large: {
            run: 'const n: float = 1e21; return JSON.stringify(n);',
            gives: '1000000000000000000000.0',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          nan: { run: 'const n: float = 0; return JSON.stringify([n / 0]);' },
          infinity: {
            run: 'const n: float = 0; return JSON.stringify([1 / n, -1 / n]);',
            gives: '[1e99999,-1e99999]',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          class: {
            run: "return JSON.stringify(new $C()).begins_with('\"');",
            members: '  hp: int = 1;',
            js: false,
            expect: false,
            status: 'refused',
            by: 'converter',
            says: 'writes only the number of an object,',
          },
          to_json: {
            run: 'return JSON.stringify(new $C()) == \'"saved"\';',
            members: "  toJSON(): string { return 'saved'; }",
            status: 'refused',
            by: 'converter',
            says: 'writes only the number of an object,',
          },
          function: {
            run: 'return JSON.stringify({ a: 1, f: () => 1 }) == \'{"a":1}\';',
            status: 'refused',
            by: 'converter',
            says: 'writes the name of a function as text. Give it an object with only',
          },
          number_keys: {
            run: 'const d: Record<number, string> = { 2: "b", 1: "a" }; return JSON.stringify(d);',
          },
          indent: {
            run: 'return JSON.stringify({ a: 1 }, null, 2);',
            status: 'refused',
            by: 'typescript',
            says: "Argument of type 'null' is not assignable to parameter of type 'string | NodePath | undefined'.",
          },
          indent_text: {
            run: "return JSON.stringify({ a: [1, 2], b: {} }, '  ');",
            js: false,
            expect: '{\n  "a": [\n    1,\n    2\n  ],\n  "b": {}\n}',
          },
          replacer: {
            run: "return JSON.stringify({ a: 1, b: 2 }, ['a']);",
            status: 'refused',
            by: 'typescript',
            says: "Argument of type 'string[]' is not assignable to parameter of type 'string | NodePath | undefined'.",
          },
          copy: {
            run: 'const a = { n: 5 as int }; const b = JSON.parse_string(JSON.stringify(a)) as { n: int }; return b.n / 2;',
            js: false,
            expect: 2.5,
          },
          float_field: {
            run: 'return JSON.stringify(this.stats);',
            members: '  stats: { hp: float } = { hp: 5 };',
            gives: '{"hp":5.0}',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          minus_zero: {
            run: 'const n: float = 0; return JSON.stringify([-n]);',
            gives: '[0.0]',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          small: {
            run: 'const n: float = 0.0000001; return JSON.stringify(n);',
            gives: '0.0000001',
            status: 'differs',
            doc: 'javascript-names: Objects and JSON',
          },
          large_int: {
            run: 'const n: int = 4294967296; return JSON.stringify([n, -n]);',
          },
          emoji: {
            run: "return JSON.stringify({ '\\u{1F600}': 'a\\u{1F600}' });",
          },
          name_key: { run: "return JSON.stringify({ 'a b': 1, 'c-d': 2 });" },
          any: {
            run: "const x: any = [1, 'a', null]; return JSON.stringify(x);",
          },
          number_key_order: {
            run: "const d: Record<number, string> = { 10: 'b', 9: 'a' }; return JSON.stringify(d);",
          },
          from_json: {
            run: "return JSON.stringify(JSON.parse_string('[1, 2]'));",
            js: false,
            expect: '[1,2]',
            status: 'differs',
            gives: '[1.0,2.0]',
            doc: 'javascript-names: Objects and JSON',
          },
          read_back: {
            run: "const o = { a: [1.5, 'x'], b: null }; return JSON.parse_string(JSON.stringify(o));",
            js: false,
            expect: { a: [1.5, 'x'], b: null },
          },
          places: placesOf("JSON.stringify({ a: [1, 'x'] })"),
        },
      },
      rawJSON: {
        use: "JSON.rawJSON('1') != null",
        test262: ['json-parse-with-source'],
        js: false,
      },
      isRawJSON: {
        use: 'JSON.isRawJSON(1)',
        test262: ['json-parse-with-source'],
        js: false,
      },
    },
  }),
};
