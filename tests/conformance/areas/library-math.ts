import type { Area } from '../feature.ts';
import { featuresOf } from '../library-names.ts';

export const libraryMath: Area = {
  title: 'Math',
  section: 'library',
  features: featuresOf('Math', {
    says: "Cannot find name 'Math'",
    rows: {
      li_math_constants: {
        name: '`Math.E`, `Math.SQRT2` and the other constants',
        note: 'Use `exp(1)`, `sqrt(2)` and `log(2)`.',
        of: /^(E|LN2|LN10|LOG2E|LOG10E|SQRT1_2|SQRT2)$/,
      },
      li_math_hyperbolic: {
        name: '`Math.sinh()`, `cosh()`, `tanh()` and their inverses',
        note: 'Use `sinh()`, `cosh()`, `tanh()`, `asinh()`, `acosh()` and `atanh()`.',
        of: /^a?(sin|cos|tan)h$/,
      },
      li_math_bits: {
        name: '`Math.imul()`, `clz32()`, `fround()` and `f16round()`',
        of: /^(imul|clz32|fround|f16round)$/,
      },
      li_math_near_zero: {
        name: '`Math.expm1()` and `log1p()`',
        of: /^(expm1|log1p)$/,
      },
    },
    statics: {
      E: 'Math.E',
      LN10: 'Math.LN10',
      LN2: 'Math.LN2',
      LOG2E: 'Math.LOG2E',
      LOG10E: 'Math.LOG10E',
      PI: { use: 'Math.PI', note: 'Use `PI` or `TAU`.' },
      SQRT1_2: 'Math.SQRT1_2',
      SQRT2: 'Math.SQRT2',
      abs: { use: 'Math.abs(-1.5)', note: 'Use `absf()` or `absi()`.' },
      acos: { use: 'Math.acos(0.5)', note: 'Use `acos()`.' },
      acosh: 'Math.acosh(1.5)',
      asin: { use: 'Math.asin(0.5)', note: 'Use `asin()`.' },
      asinh: 'Math.asinh(0.5)',
      atan: { use: 'Math.atan(0.5)', note: 'Use `atan()`.' },
      atan2: { use: 'Math.atan2(1, 2)', note: 'Use `atan2()`.' },
      atanh: 'Math.atanh(0.5)',
      cbrt: 'Math.cbrt(8)',
      ceil: {
        use: 'Math.ceil(1.2)',
        note: 'Use `ceilf()`, or `ceili()` for an `int`.',
      },
      clz32: 'Math.clz32(1)',
      cos: { use: 'Math.cos(1)', note: 'Use `cos()`.' },
      cosh: 'Math.cosh(1)',
      exp: { use: 'Math.exp(1)', note: 'Use `exp()`.' },
      expm1: 'Math.expm1(1)',
      f16round: {
        use: 'Math.f16round(1.1)',
        test262: ['Float16Array'],
        js: false,
      },
      floor: {
        use: 'Math.floor(1.8)',
        note: 'Use `floorf()`, or `floori()` for an `int`.',
      },
      fround: 'Math.fround(1.1)',
      hypot: {
        use: 'Math.hypot(3, 4)',
        note: 'Use `sqrt(x * x + y * y)`.',
      },
      imul: 'Math.imul(3, 4)',
      log: { use: 'Math.log(2)', note: 'Use `log()`.' },
      log10: {
        use: 'Math.log10(100)',
        note: 'Use `log(x) / log(10)`, which is a little under 3 for 1000: write `floori(log(x) / log(10) + 1e-9)` for the number of digits.',
      },
      log1p: 'Math.log1p(1)',
      log2: {
        use: 'Math.log2(8)',
        note: 'Use `log(x) / log(2)`, whose last digits may differ: round it before you drop the fraction.',
      },
      max: {
        use: 'Math.max(1, 2, 3)',
        note: 'Use `maxf()` or `maxi()` for two values, `max()` for more.',
      },
      min: {
        use: 'Math.min(1, 2, 3)',
        note: 'Use `minf()` or `mini()` for two values, `min()` for more.',
      },
      pow: { use: 'Math.pow(2, 3)', note: 'Use `pow()`.' },
      random: {
        use: 'Math.random() < 2',
        note: 'Use `randf()`, or `randi_range(1, 6)` for whole numbers.',
      },
      round: {
        note: 'Use `floorf(x + 0.5)`; `roundf()` and `roundi()` round -2.5 to -3, not to -2.',
        cases: {
          refused: {
            run: 'return Math.round(2.5);',
            status: 'refused',
            by: 'typescript',
            says: "Cannot find name 'Math'.",
          },
        },
      },
      sign: { use: 'Math.sign(-3)', note: 'Use `signf()` or `signi()`.' },
      sin: { use: 'Math.sin(1)', note: 'Use `sin()`.' },
      sinh: 'Math.sinh(1)',
      sqrt: { use: 'Math.sqrt(4)', note: 'Use `sqrt()`.' },
      sumPrecise: {
        use: 'Math.sumPrecise([0.1, 0.2])',
        test262: ['Math.sumPrecise'],
        js: false,
      },
      tan: { use: 'Math.tan(1)', note: 'Use `tan()`.' },
      tanh: 'Math.tanh(1)',
      trunc: { use: 'Math.trunc(-1.8)', note: 'Use `int(x)`.' },
    },
  }),
};
