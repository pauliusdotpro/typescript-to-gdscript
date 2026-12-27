import type { Area } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';

const RE = 'const re = /b/dg;';
const LITERAL = {
  by: 'converter',
  says: 'Unsupported expression: RegularExpressionLiteral',
} as const;
const onLiteral = (use: string, note?: string): Entry => ({
  use,
  ...LITERAL,
  ...(note && { note }),
});
const OLD = 'const m = RegExp("b(c)").exec("abcd");';

export const libraryRegExp: Area = {
  title: 'RegExp',
  section: 'library',
  features: featuresOf('RegExp', {
    rows: {
      li_regexp_flag_properties: {
        name: '`global`, `ignoreCase` and the other properties for flags',
        note: 'Flags go into the pattern of a `RegEx`: `(?i)abc`.',
        of: /^(global|ignoreCase|multiline|dotAll|sticky|unicode\w*|hasIndices)$/,
      },
      li_regexp_symbols: {
        name: '`RegExp.prototype[Symbol.replace]()` and the other methods named by a symbol',
        of: /^Symbol/,
      },
      li_regexp_last_result: {
        name: '`RegExp.$1`, `RegExp.lastMatch` and the like',
        note: 'They are out of date in JavaScript as well.',
        of: /^(\$1|input|last(Match|Paren)|\w+Context)$/,
      },
    },
    says: "'RegExp' only refers to a type, but is being used as a value here.",
    constructors: {
      RegExp: {
        use: "new RegExp('b', 'g').flags",
        note: "Use `RegEx.create_from_string('b')!`; without the `!`, it may be `null`, for a pattern with a mistake.",
      },
    },
    statics: {
      escape: { use: "RegExp.escape('a.b')", test262: ['RegExp.escape'] },
      $1: {
        use: `${OLD} return RegExp.$1;`,
        test262: ['legacy-regexp'],
      },
      input: { use: `${OLD} return RegExp.input;`, test262: ['legacy-regexp'] },
      lastMatch: {
        use: `${OLD} return RegExp.lastMatch;`,
        test262: ['legacy-regexp'],
      },
      lastParen: {
        use: `${OLD} return RegExp.lastParen;`,
        test262: ['legacy-regexp'],
      },
      leftContext: {
        use: `${OLD} return RegExp.leftContext;`,
        test262: ['legacy-regexp'],
      },
      rightContext: {
        use: `${OLD} return RegExp.rightContext;`,
        test262: ['legacy-regexp'],
      },
    },
    members: {
      exec: onLiteral(
        "/b(.)/.exec('abc') != null",
        'Use `search()` of a `RegEx`, then `get_string()`.',
      ),
      test: onLiteral(
        "/b/.test('abc')",
        'Use `search(text) != null` of a `RegEx`.',
      ),
      compile: onLiteral("/a/.compile('b', 'g') != null"),
      source: onLiteral(
        `${RE} return re.source;`,
        'Use `get_pattern()` of a `RegEx`.',
      ),
      flags: onLiteral(
        `${RE} return re.flags;`,
        'Flags go into the pattern of a `RegEx`: `(?i)abc`.',
      ),
      lastIndex: onLiteral(
        `${RE} re.test('abab'); return re.lastIndex;`,
        'Give `search()` of a `RegEx` an offset.',
      ),
      global: onLiteral(`${RE} return re.global;`),
      ignoreCase: onLiteral(`${RE} return re.ignoreCase;`),
      multiline: onLiteral(`${RE} return re.multiline;`),
      dotAll: {
        use: `${RE} return re.dotAll;`,
        ...LITERAL,
        test262: ['regexp-dotall'],
      },
      sticky: onLiteral(`${RE} return re.sticky;`),
      unicode: onLiteral(`${RE} return re.unicode;`),
      unicodeSets: {
        use: `${RE} return re.unicodeSets;`,
        ...LITERAL,
        test262: ['regexp-v-flag'],
      },
      hasIndices: {
        use: `${RE} return re.hasIndices;`,
        ...LITERAL,
        test262: ['regexp-match-indices'],
      },
      'Symbol.match': onLiteral("/b/[Symbol.match]('abc') != null"),
      'Symbol.matchAll': onLiteral("/b/g[Symbol.matchAll]('abc') != null"),
      'Symbol.replace': onLiteral("/b/[Symbol.replace]('abc', 'x')"),
      'Symbol.search': onLiteral("/b/[Symbol.search]('abc')"),
      'Symbol.split': onLiteral("/b/[Symbol.split]('abc')"),
    },
  }),
};
