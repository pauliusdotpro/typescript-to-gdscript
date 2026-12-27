import { gives, same, type Check, type Checks } from './check.ts';

const FLOATS = [
  '1',
  '0',
  '-1',
  '1.5',
  '-1.5',
  '2.5',
  '-2.5',
  '0.49999',
  '1e10',
  '-3.7',
  'NAN',
  'INF',
  '-INF',
];
const INTS = ['1', '0', '-7', '3000000000'];
/** From -1 to 1, which every function here takes. */
const UNIT = ['0', '0.5', '-0.5', '0.999', '1e-9'];
const math = (name: string, godot = `${name}(x)`, values = FLOATS): Check =>
  same('x: float', `Math.${name}(x)`, godot, values);
const TWO = [
  '1, 2',
  '2, 1',
  '-1, -2',
  '0.5, 0.5',
  'NAN, 1',
  'INF, 1',
  '1e10, 3',
];

export const NUMBERS: Checks = {
  li_nan: gives('<NaN>', 'NAN'),
  li_infinity: gives('<Infinity>', 'INF'),
  li_number_static_nan: gives('<NaN>', 'NAN'),
  li_number_infinity: gives(['<Infinity>', '<-Infinity>'], '[INF, -INF]'),
  li_number_limits: same(
    'a: float[]',
    'let low = Number.MAX_VALUE; for (const x of a) low = Math.min(low, x); return low;',
    'let low: float = INF; for (const x of a) low = minf(low, x); return low;',
    ['[3, 1, 2]', '[-1e300]'],
  ),
  li_is_nan: same('x: float', 'isNaN(x)', 'is_nan(x)', FLOATS),
  li_is_finite: same('x: float', 'isFinite(x)', 'is_finite(x)', FLOATS),
  li_number_static_is_nan: same(
    'x: float',
    'Number.isNaN(x)',
    'is_nan(x)',
    FLOATS,
  ),
  li_number_static_is_finite: same(
    'x: float',
    'Number.isFinite(x)',
    'is_finite(x)',
    FLOATS,
  ),
  li_number_static_is_integer: same(
    'x: float',
    'Number.isInteger(x)',
    'is_finite(x) && x == floor(x)',
    FLOATS,
  ),
  li_number_static_epsilon: same(
    'a: float, b: float',
    'Math.abs(a - b) < 1e-9',
    'is_equal_approx(a, b)',
    ['0.1 + 0.2, 0.3', '1, 2', '0, 0', '-1, 1'],
  ),
  li_new_boolean: [
    same(
      'x: float',
      'Boolean(x)',
      'bool(x)',
      FLOATS.filter((x) => x !== 'NAN'),
    ),
    same('x: string', 'Boolean(x)', "x != ''", ["'a'", "''", "'0'", "'false'"]),
  ],

  li_math_static_pi: same(
    'x: float',
    '[x * Math.PI, x * 2 * Math.PI]',
    '[x * PI, x * TAU]',
    ['1', '-2'],
  ),
  li_math_constants: gives(
    [Math.E, Math.SQRT2, Math.LN2],
    '[exp(1), sqrt(2), log(2)]',
  ),
  li_math_static_abs: [
    math('abs', 'absf(x)'),
    same('x: int', 'Math.abs(x)', 'absi(x)', INTS),
  ],
  li_math_static_floor: [
    math('floor', 'floorf(x)'),
    same('x: float', 'Math.floor(x)', 'floori(x)', FLOATS.slice(0, 10)),
  ],
  li_math_static_ceil: [
    math('ceil', 'ceilf(x)'),
    same('x: float', 'Math.ceil(x)', 'ceili(x)', FLOATS.slice(0, 10)),
  ],
  li_math_static_round: [
    math('round', 'floorf(x + 0.5)'),
    same(
      'x: float',
      'Math.round(x)',
      'roundf(x)',
      ['1.5', '-1.4', '-2.5', '0.49999'],
      { '-2.5': -3 },
    ),
    same(
      'x: float',
      'Math.round(x)',
      'roundi(x)',
      ['1.5', '-1.4', '-2.5', '0.49999'],
      { '-2.5': -3 },
    ),
  ],
  li_math_static_trunc: same(
    'x: float',
    'Math.trunc(x)',
    'int(x)',
    FLOATS.slice(0, 10),
  ),
  li_math_static_sign: [
    math(
      'sign',
      'signf(x)',
      FLOATS.filter((x) => x !== 'NAN'),
    ),
    same('x: int', 'Math.sign(x)', 'signi(x)', INTS),
  ],
  li_math_static_sqrt: math('sqrt'),
  li_math_static_exp: math('exp'),
  li_math_static_log: math('log'),
  li_math_static_log2: same('x: float', 'Math.log2(x)', 'log(x) / log(2)', [
    '8',
    '1',
    '0.5',
    '536870912',
    '0',
    '-1',
  ]),
  li_math_static_log10: [
    same('x: float', 'Math.log10(x)', 'log(x) / log(10)', [
      '100',
      '1',
      '0.5',
      '1000',
      '1000000',
      '0',
      '-1',
    ]),
    same(
      'x: float',
      'Math.floor(Math.log10(x))',
      'int(log(x) / log(10))',
      ['100', '1000'],
      { 1000: 2 },
    ),
    same(
      'x: float',
      'Math.floor(Math.log10(x))',
      'floori(log(x) / log(10) + 1e-9)',
      ['100', '1000', '1000000', '999', '1', '1e15'],
    ),
  ],
  li_math_static_pow: same(
    'x: float, y: float',
    'Math.pow(x, y)',
    'pow(x, y)',
    ['2, 3', '2, -1', '-2, 3', '4, 0.5', '-1, 0.5', '0, 0'],
  ),
  li_math_static_max: [
    same(
      'a: float, b: float',
      'Math.max(a, b)',
      'maxf(a, b)',
      TWO.filter((x) => !x.includes('NAN')),
    ),
    same('a: int, b: int', 'Math.max(a, b)', 'maxi(a, b)', [
      '1, 2',
      '-1, -2',
      '0, 0',
    ]),
    same('a: float, b: float', 'Math.max(a, b, 1.5)', 'max(a, b, 1.5)', [
      '1, 2',
      '-1, -2',
    ]),
  ],
  li_math_static_min: [
    same(
      'a: float, b: float',
      'Math.min(a, b)',
      'minf(a, b)',
      TWO.filter((x) => !x.includes('NAN')),
    ),
    same('a: int, b: int', 'Math.min(a, b)', 'mini(a, b)', [
      '1, 2',
      '-1, -2',
      '0, 0',
    ]),
    same('a: float, b: float', 'Math.min(a, b, 1.5)', 'min(a, b, 1.5)', [
      '1, 2',
      '-1, -2',
    ]),
  ],
  li_math_static_random: gives(
    [true, true],
    'const x = randf(); const n = randi_range(1, 6); return [x >= 0 && x <= 1, n >= 1 && n <= 6];',
  ),
  li_math_static_hypot: same(
    'x: float, y: float',
    'Math.hypot(x, y)',
    'sqrt(x * x + y * y)',
    ['3, 4', '0.1, 0.2', '16777217, 0', '-3, 4', '0, 0'],
  ),
  li_math_static_sin: math('sin', 'sin(x)', UNIT.concat('100', '-7')),
  li_math_static_cos: math('cos', 'cos(x)', UNIT.concat('100', '-7')),
  li_math_static_tan: math('tan', 'tan(x)', UNIT.concat('100', '-7')),
  li_math_static_asin: math('asin', 'asin(x)', UNIT),
  li_math_static_acos: math('acos', 'acos(x)', UNIT),
  li_math_static_atan: math('atan'),
  li_math_static_atan2: same(
    'y: float, x: float',
    'Math.atan2(y, x)',
    'atan2(y, x)',
    ['1, 2', '-1, -2', '0, -1', '0, 0', '1, 0'],
  ),
  li_math_hyperbolic: ['sinh', 'cosh', 'tanh', 'asinh', 'atanh']
    .map((name) => math(name, `${name}(x)`, UNIT))
    .concat(math('acosh', 'acosh(x)', ['1', '1.5', '100'])),

  li_new_number: [
    same(
      's: string',
      'const n = Number(s); return s.trim() === "" || isNaN(n) ? null : n;',
      's.is_valid_float() ? s.to_float() : null',
      ["'12'", "'-1.5'", "'x'", "'12px'", "''", "'1e3'", "'.5'", "'1,5'"],
    ),
    same('s: string', 'Number(s)', 's.to_float()', ["'12'", "'x'", "'12px'"], {
      "'x'": 0,
      "'12px'": 12,
    }),
  ],
  li_parse_float: same(
    's: string',
    'parseFloat(s)',
    's.to_float()',
    ["'1.5'", "'12px'", "'-.5'", "'1e3'", "'3.14.15'", "'x'"],
    { "'x'": 0 },
  ),
  li_number_static_parse_float: same(
    's: string',
    'parseFloat(s)',
    's.to_float()',
    ["'1.5'", "'12px'", "'-.5'", "'1e3'", "'3.14.15'", "'x'"],
    { "'x'": 0 },
  ),
  li_parse_int: [
    same(
      's: string',
      'const n = parseInt(s, 10); return String(n) === s ? n : null;',
      's.is_valid_int() ? s.to_int() : null',
      ["'12'", "'-3'", "'1a2'", "'a1b2'", "''", "'1.5'"],
    ),
    same('s: string', 'parseInt(s, 10)', 's.to_int()', ["'12'", "'1a2'"], {
      "'1a2'": 12,
    }),
    same('s: string', 'parseInt(s, 16)', 's.hex_to_int()', [
      "'ff'",
      "'0xff'",
      "'-1a'",
    ]),
    same('s: string', 'parseInt(s, 2)', 's.bin_to_int()', [
      "'101'",
      "'-11'",
      "'0'",
    ]),
  ],
  li_number_static_parse_int: [
    same(
      's: string',
      'const n = parseInt(s, 10); return String(n) === s ? n : null;',
      's.is_valid_int() ? s.to_int() : null',
      ["'12'", "'-3'", "'1a2'", "'a1b2'", "''"],
    ),
    same('s: string', 'parseInt(s, 10)', 's.to_int()', ["'12'", "'1a2'"], {
      "'1a2'": 12,
    }),
  ],
  li_number_to_string: [
    same('n: int', 'n.toString()', 'str(n)', INTS),
    same('n: int', 'n.toString(16)', 'String.num_int64(n, 16)', INTS),
  ],
  li_number_to_fixed: same(
    'x: float',
    'x.toFixed(2)',
    'String.num(x, 2).pad_decimals(2)',
    ['1.5', '1', '0', '-1.255', '1234567.891', '0.001', '1.999', '0.105'],
    { 0.105: '0.11' },
  ),
};
