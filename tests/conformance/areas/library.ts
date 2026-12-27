import type { Area } from '../feature.ts';
import { featuresOf, unclaimedFeatures } from '../library-names.ts';
import './library-array.ts';
import './library-binary.ts';
import './library-collections.ts';
import './library-date.ts';
import './library-error.ts';
import './library-function.ts';
import './library-intl.ts';
import './library-iterator.ts';
import './library-json.ts';
import './library-math.ts';
import './library-next.ts';
import './library-number.ts';
import './library-object.ts';
import './library-promise.ts';
import './library-reflect.ts';
import './library-regexp.ts';
import './library-string.ts';

const missing = (name: string) => `Cannot find name '${name}'`;

export const libraryGlobals: Area = {
  title: 'Global functions and values',
  section: 'library',
  features: {
    ...featuresOf('', {
      rows: {
        li_escape: {
          name: '`escape()` and `unescape()`',
          note: 'They are out of date in JavaScript as well.',
          of: /escape$/,
        },
        li_encode_uri: {
          name: '`encodeURI()` and `decodeURI()`',
          of: /^(en|de)codeURI$/,
        },
        li_encode_uri_component: {
          name: '`encodeURIComponent()` and `decodeURIComponent()`',
          note: 'Use `s.uri_encode()` and `s.uri_decode()`.',
          of: /URIComponent$/,
        },
      },
      globals: {
        NaN: {
          use: 'const x: number = NaN; return x;',
          says: missing('NaN'),
          note: 'Use `NAN`.',
        },
        Infinity: {
          use: 'const x: number = Infinity; return x;',
          says: missing('Infinity'),
          note: 'Use `INF`.',
        },
        eval: {
          use: "eval('1 + 1')",
          says: missing('eval'),
          note: 'Godot has the `Expression` class for simple formulas.',
        },
        parseInt: {
          use: "parseInt('12px', 10)",
          says: missing('parseInt'),
          note: 'Use `s.to_int()` after `s.is_valid_int()`: without the check, `1a2` gives 12. For other bases, there are `s.hex_to_int()` and `s.bin_to_int()`.',
        },
        parseFloat: {
          use: "parseFloat('1.5')",
          says: missing('parseFloat'),
          note: 'Use `s.to_float()`, which gives 0 for a text that is no number.',
        },
        isNaN: {
          use: 'isNaN(1)',
          says: missing('isNaN'),
          note: 'Use `is_nan()`.',
        },
        isFinite: {
          use: 'isFinite(1)',
          says: missing('isFinite'),
          note: 'Use `is_finite()`.',
        },
        decodeURI: { use: "decodeURI('a%20b')", says: missing('decodeURI') },
        decodeURIComponent: {
          use: "decodeURIComponent('a%20b')",
          says: missing('decodeURIComponent'),
          note: 'Use `s.uri_decode()`.',
        },
        encodeURI: { use: "encodeURI('a b')", says: missing('encodeURI') },
        encodeURIComponent: {
          use: "encodeURIComponent('a b')",
          says: missing('encodeURIComponent'),
          note: 'Use `s.uri_encode()`.',
        },
        escape: { use: "escape('a b')", says: missing('escape') },
        unescape: { use: "unescape('a%20b')", says: missing('unescape') },
      },
    }),
    // TypeScript knows it by itself, so no `.d.ts` file has it.
    li_global_this: {
      name: 'globalThis',
      note: 'Use an autoload for what every script shares.',
      test262: ['globalThis'],
      cases: {
        refused: {
          run: 'return globalThis != null;',
          status: 'refused',
          by: 'godot',
          says: 'Identifier "globalThis" not declared in the current scope.',
        },
        member: {
          run: 'return (globalThis as any).score;',
          status: 'refused',
          by: 'godot',
          says: 'Identifier "globalThis" not declared in the current scope.',
        },
      },
    },
    ...unclaimedFeatures(),
  },
};
