import type { Area } from '../feature.ts';
import { featuresOf } from '../library-names.ts';

const onlyAType = (name: string) =>
  `'${name}' only refers to a type, but is being used as a value here.`;
const noBigInt = "Cannot find name 'BigInt'";

export const libraryNumber: Area = {
  title: 'Number, Boolean and BigInt',
  section: 'library',
  features: {
    ...featuresOf('Number', {
      rows: {
        li_number_limits: {
          name: '`Number.MAX_VALUE` and `MIN_VALUE`',
          note: 'Use `INF` as a start for a search of the smallest value.',
          of: /^M(AX|IN)_VALUE$/,
        },
        li_number_safe_integers: {
          name: '`Number.MAX_SAFE_INTEGER`, `MIN_SAFE_INTEGER` and `isSafeInteger()`',
          note: 'An `int` has 64 bits, so whole numbers are exact up to 9223372036854775807.',
          of: /^(MAX_SAFE|MIN_SAFE|isSafe)/,
        },
        li_number_infinity: {
          name: '`Number.POSITIVE_INFINITY` and `NEGATIVE_INFINITY`',
          note: 'Use `INF` and `-INF`.',
          of: /INFINITY$/,
        },
      },
      constructors: {
        Number: {
          name: '`Number()`',
          note: 'Use `s.to_float()` after `s.is_valid_float()`: without the check, a text that is no number gives 0, and `12px` gives 12.',
          cases: {
            refused: {
              run: "return Number('12');",
              status: 'refused',
              by: 'typescript',
              says: "'Number' only refers to a type, but is being used as a value here.",
            },
            new: {
              run: 'return new Number(1) != null;',
              status: 'refused',
              by: 'typescript',
              says: "'Number' only refers to a type, but is being used as a value here.",
            },
          },
        },
      },
      statics: {
        MAX_VALUE: { use: 'Number.MAX_VALUE', says: onlyAType('Number') },
        MIN_VALUE: { use: 'Number.MIN_VALUE', says: onlyAType('Number') },
        NaN: {
          use: 'Number.NaN',
          says: onlyAType('Number'),
          note: 'Use `NAN`.',
        },
        NEGATIVE_INFINITY: {
          use: 'Number.NEGATIVE_INFINITY',
          says: onlyAType('Number'),
          note: 'Use `-INF`.',
        },
        POSITIVE_INFINITY: {
          use: 'Number.POSITIVE_INFINITY',
          says: onlyAType('Number'),
          note: 'Use `INF`.',
        },
        EPSILON: {
          use: 'Number.EPSILON',
          says: onlyAType('Number'),
          note: 'Use `is_equal_approx(a, b)` to compare fractions.',
        },
        MAX_SAFE_INTEGER: {
          use: 'Number.MAX_SAFE_INTEGER',
          says: onlyAType('Number'),
          note: 'An `int` has 64 bits in Godot.',
        },
        MIN_SAFE_INTEGER: {
          use: 'Number.MIN_SAFE_INTEGER',
          says: onlyAType('Number'),
          note: 'An `int` has 64 bits in Godot.',
        },
        isFinite: {
          use: 'Number.isFinite(1)',
          says: onlyAType('Number'),
          note: 'Use `is_finite()`.',
        },
        isInteger: {
          use: 'Number.isInteger(1.5)',
          says: onlyAType('Number'),
          note: 'Use `is_finite(x) && x == floor(x)`.',
        },
        isNaN: {
          use: 'Number.isNaN(1)',
          says: onlyAType('Number'),
          note: 'Use `is_nan()`.',
        },
        isSafeInteger: {
          use: 'Number.isSafeInteger(1)',
          says: onlyAType('Number'),
        },
        parseFloat: {
          use: "Number.parseFloat('1.5')",
          says: onlyAType('Number'),
          note: 'Use `s.to_float()`, which gives 0 for a text that is no number.',
        },
        parseInt: {
          use: "Number.parseInt('12')",
          says: onlyAType('Number'),
          note: 'Use `s.to_int()` after `s.is_valid_int()`: without the check, `1a2` gives 12.',
        },
      },
      members: {
        toString: {
          use: '(12).toString()',
          note: 'Use `str(n)`, or `String.num_int64(n, 16)` for another base.',
        },
        toFixed: {
          use: '(1.255).toFixed(2)',
          note: 'Use `String.num(x, 2).pad_decimals(2)`, which may round a half the other way: 0.105 gives 0.11, not 0.10.',
        },
        toExponential: { use: '(1234).toExponential(2)' },
        toPrecision: '(1234.5).toPrecision(3)',
        valueOf: '(12).valueOf()',
        toLocaleString: '(1234.5).toLocaleString()',
      },
    }),
    ...featuresOf('Boolean', {
      constructors: {
        Boolean: {
          name: '`Boolean()`',
          note: "Use `bool(x)` for a number, and `x != ''` for a text.",
          cases: {
            refused: {
              run: 'return Boolean(1);',
              status: 'refused',
              by: 'typescript',
              says: "'Boolean' only refers to a type, but is being used as a value here.",
            },
            new: {
              run: 'return new Boolean(true) != null;',
              status: 'refused',
              by: 'typescript',
              says: "'Boolean' only refers to a type, but is being used as a value here.",
            },
            as_callback: {
              run: "return (['a', ''] as string[]).filter(Boolean);",
              status: 'refused',
              by: 'typescript',
              says: "'Boolean' only refers to a type, but is being used as a value here.",
            },
          },
        },
      },
      members: { valueOf: 'true.valueOf()' },
    }),
    ...featuresOf('BigInt', {
      says: noBigInt,
      constructors: {
        BigInt: {
          use: 'BigInt(5) != null',
          name: '`BigInt()`',
          note: 'An `int` has 64 bits in Godot; there is nothing larger.',
          test262: ['BigInt'],
        },
      },
      statics: {
        asIntN: 'BigInt.asIntN(8, BigInt(255)) != null',
        asUintN: 'BigInt.asUintN(8, BigInt(256)) != null',
      },
      members: {
        toString: 'BigInt(5).toString()',
        toLocaleString: 'BigInt(5).toLocaleString()',
        valueOf: 'BigInt(5).valueOf() != null',
      },
    }),
  },
};
