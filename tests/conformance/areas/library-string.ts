import type { Area } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';
import { SHARED_STRING_METHODS } from './library-string-shared.ts';
import { placesOf } from './library-traps.ts';

/** Refused on a string, but an `any` value lets it through to the game. */
function onlyOnAny(call: string, note: string, test262?: string[]): Entry {
  const name = call.replace(/\(.*/, '');
  return {
    note,
    ...(test262 && { test262 }),
    cases: {
      refused: {
        run: `return ' abc '.${call};`,
        status: 'refused',
        by: 'typescript',
        says: `Property '${name}' does not exist on type`,
      },
      any: {
        run: `const s: any = this.text(); return s.${call};`,
        members: "  text(): any { return ' abc '; }",
        // An array has a `slice` in Godot, too.
        ...(name === 'slice'
          ? {
              status: 'fails',
              says: `Nonexistent function '${name}'`,
              why: 'on an `any` value, it fails only when it runs',
            }
          : { status: 'warned', says: `\`${name}\` is JavaScript's name.` }),
      },
    },
  };
}

export const libraryString: Area = {
  title: 'String',
  section: 'library',
  features: featuresOf('String', {
    rows: {
      li_string_html: {
        name: '`anchor()`, `bold()` and the other methods that make HTML',
        note: 'They are out of date in JavaScript as well.',
        of: /^(anchor|big|blink|bold|fixed|font\w+|italics|link|small|strike|sub|sup)$/,
      },
      li_string_code_units: {
        name: '`isWellFormed()` and `toWellFormed()`',
        note: 'A Godot string has whole characters, so there are no halves of an emoji.',
        of: /WellFormed$/,
      },
    },
    constructors: {
      String: {
        name: '`String()`',
        note: 'Becomes `str()`, which writes numbers, `null`, arrays and objects in Godot’s way; use `str(int(x))` for a whole number.',
        cases: {
          string: { run: "return String('a') + 'b';" },
          int: {
            run: 'const n: int = 12; return [String(n), String(-3), String(0)];',
          },
          bool: { run: 'return [String(true), String(false)];' },
          fraction: {
            run: 'return [String(1.5), String(-0.25), String(1234.5678)];',
          },
          large_int: {
            run: 'const n: int = 9007199254740991; return String(n);',
          },
          whole_float: {
            run: 'const n: float = 3; return String(n);',
          },
          divided: {
            run: 'const n: number = 6; return String(n / 2);',
          },
          rounding: {
            run: 'return String(0.1 + 0.2);',
          },
          third: {
            run: 'const n: float = 1; return String(n / 3);',
          },
          large: {
            run: 'const n: float = 1e21; return String(n);',
          },
          small: {
            run: 'const n: float = 0.0000001; return String(n);',
          },
          infinity: {
            run: 'const n: float = 1; return String(n / 0);',
          },
          nothing: {
            run: 'const x: RefCounted | null = null; return String(x);',
          },
          array: {
            run: 'const a: int[] = [1, 2]; return String(a);',
            status: 'differs',
            gives: '[1, 2]',
            doc: 'caveats: Text of a value',
          },
          object: {
            run: 'return String({ a: 1 });',
            status: 'differs',
            gives: '{ "a": 1 }',
            doc: 'caveats: Text of a value',
          },
          no_argument: { run: 'return String();' },
          new: {
            run: "return new String('a');",
            status: 'refused',
            by: 'typescript',
            says: "'new' expression, whose target lacks a construct signature, implicitly has an 'any' type.",
          },
          minus_zero: {
            run: 'const n: float = 0; return String(-n);',
          },
          nan: {
            run: 'const n: float = 0; return String(n / n);',
          },
          float_field: {
            run: 'return String(this.speed);',
            members: '  speed: float = 5;',
          },
          from_json: {
            run: "return String((JSON.parse_string('[5]') as int[])[0]!);",
            js: false,
            expect: '5',
          },
          any: {
            run: 'const n: any = this.n; return String(n);',
            members: '  n: any = 5;',
          },
          empty_array: {
            run: 'const a: string[] = []; return String(a);',
            status: 'differs',
            gives: '[]',
            doc: 'caveats: Text of a value',
          },
          array_of_strings: {
            run: "return String(['a', 'b']);",
            status: 'differs',
            gives: '["a", "b"]',
            doc: 'caveats: Text of a value',
          },
          text_object: {
            run: "return String(this) == '[object Object]';",
            status: 'differs',
            gives: false,
            doc: 'caveats: Text of a value',
          },
          function: {
            status: 'refused',
            by: 'converter',
            says: 'This writes the function itself into the text',
            run: "const f = () => 1; return String(f) == '() => 1';",
          },
          as_callback: {
            run: 'return ([1, 2] as int[]).map(String);',
            status: 'refused',
            by: 'godot',
            says: 'Builtin type cannot be used as a name on its own.',
          },
          in_concat: {
            run: "const n: int = 3; return 'a' + String(n) + String(true) + 'b';",
          },
          places: placesOf('String(5)'),
        },
      },
    },
    statics: {
      fromCharCode: {
        use: 'String.fromCharCode(65)',
        note: 'Use `String.chr(code)`, one character at a time.',
      },
      fromCodePoint: {
        use: 'String.fromCodePoint(65)',
        note: 'Use `String.chr(code)`, one character at a time.',
        test262: ['String.fromCodePoint'],
      },
      raw: 'String.raw({ raw: ["a", "b"] }, 1)',
    },
    members: {
      ...SHARED_STRING_METHODS,
      at: {
        use: "'abc'.at(-1)",
        note: 'Use `s[-1]`.',
        test262: ['String.prototype.at'],
      },
      charAt: { use: "'abc'.charAt(1)", note: 'Use `s[i]`.' },
      charCodeAt: { use: "'abc'.charCodeAt(1)", note: 'Use `unicode_at(i)`.' },
      codePointAt: {
        use: "'abc'.codePointAt(1)",
        note: 'Use `unicode_at(i)`.',
      },
      concat: { use: "'a'.concat('b')", note: 'Use `+`.' },
      includes: onlyOnAny("includes('b')", 'Use `contains()`.', [
        'String.prototype.includes',
      ]),
      startsWith: {
        use: "'abc'.startsWith('a')",
        note: 'Use `begins_with()`.',
      },
      endsWith: {
        use: "'abc'.endsWith('c')",
        note: 'Use `ends_with()`.',
        test262: ['String.prototype.endsWith'],
      },
      indexOf: onlyOnAny("indexOf('b')", 'Use `find()`.'),
      lastIndexOf: { use: "'abcb'.lastIndexOf('b')", note: 'Use `rfind()`.' },
      search: {
        use: "'abc'.search('b')",
        note: 'Use `find()` for a text, or `RegEx`.',
      },
      matchAll: {
        use: "'abab'.matchAll('a' as any)",
        note: 'Use `search_all()` of a `RegEx`.',
        test262: ['String.prototype.matchAll'],
      },
      replaceAll: {
        use: "'a-b-c'.replaceAll('-', '+')",
        note: 'Use `replace()`, which replaces every match.',
        test262: ['String.prototype.replaceAll'],
      },
      slice: onlyOnAny(
        'slice(1, 3)',
        'Use `substr(from, length)`; `left(-n)` and `right(n)` count from the end.',
      ),
      substring: {
        use: "'abcdef'.substring(1, 3)",
        note: 'Use `substr(from, length)`.',
      },
      toUpperCase: onlyOnAny('toUpperCase()', 'Use `to_upper()`.'),
      toLowerCase: onlyOnAny('toLowerCase()', 'Use `to_lower()`.'),
      toLocaleUpperCase: {
        use: "'abc'.toLocaleUpperCase()",
        note: 'Use `to_upper()`.',
      },
      toLocaleLowerCase: {
        use: "'ABC'.toLocaleLowerCase()",
        note: 'Use `to_lower()`.',
      },
      trim: onlyOnAny('trim()', 'Use `strip_edges()`.', ['u180e']),
      trimStart: {
        use: "' a '.trimStart()",
        note: 'Use `strip_edges(true, false)`.',
        test262: ['string-trimming', 'String.prototype.trimStart'],
      },
      trimEnd: {
        use: "' a '.trimEnd()",
        note: 'Use `strip_edges(false, true)`.',
        test262: ['string-trimming', 'String.prototype.trimEnd'],
      },
      padStart: { use: "'7'.padStart(3, '0')", note: 'Use `lpad()`.' },
      padEnd: { use: "'7'.padEnd(3, '0')", note: 'Use `rpad()`.' },
      localeCompare: {
        use: "'a'.localeCompare('b')",
        note: 'Use `casecmp_to()` or `naturalnocasecmp_to()`.',
      },
      normalize: "'\\u0041\\u030a'.normalize('NFC')",
      isWellFormed: {
        use: "'abc'.isWellFormed()",
        test262: ['String.prototype.isWellFormed'],
      },
      toWellFormed: {
        use: "'abc'.toWellFormed()",
        test262: ['String.prototype.toWellFormed'],
      },
      toString: "'abc'.toString()",
      valueOf: "'abc'.valueOf()",
      'Symbol.iterator': {
        use: "const s = 'abc'; const it = s[Symbol.iterator](); return it.next().value;",
        note: "Use `s.split('')` to loop over the characters.",
        status: 'refused',
        by: 'typescript',
        says: "Element implicitly has an 'any' type because index expression is not of type 'number'.",
      },
      anchor: { use: "'a'.anchor('top')" },
      big: { use: "'a'.big()" },
      blink: { use: "'a'.blink()" },
      bold: { use: "'a'.bold()" },
      fixed: { use: "'a'.fixed()" },
      fontcolor: { use: "'a'.fontcolor('red')" },
      fontsize: { use: "'a'.fontsize(7)" },
      italics: { use: "'a'.italics()" },
      link: { use: "'a'.link('https://example.com')" },
      small: { use: "'a'.small()" },
      strike: { use: "'a'.strike()" },
      sub: { use: "'a'.sub()" },
      sup: { use: "'a'.sup()" },
    },
  }),
};
