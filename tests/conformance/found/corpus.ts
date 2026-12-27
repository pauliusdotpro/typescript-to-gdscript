import type { FeatureCase } from '../feature.ts';

const WIDE = 'caveats: Other number arithmetic';

/**
 * Where test262 and the conformance tests of TypeScript get another result in
 * Godot, as `../corpus/run.ts` finds it, each cut down to a few lines.
 */
export const found: {
  /** The feature of the language it belongs to. */
  feature: string;
  name: string;
  case: FeatureCase;
}[] = [
  // ─── Numbers ───────────────────────────────────────────────
  {
    feature: 'Exponents `1e3`',
    name: 'co_exponent_last_digit',
    case: {
      run: 'return [1.0e-100, 1.0e-100 * 1e100 === 1];',
      status: 'differs',
      gives: [9.999999999999999e-101, false],
      doc: 'caveats: Other number arithmetic',
    },
  },
  {
    feature: 'Unary minus `-a`',
    name: 'co_negative_zero',
    case: {
      run: 'const zero = -0; return 1.0 / zero < 0;',
    },
  },
  {
    feature: 'Multiplication `a * b`',
    name: 'co_multiplication_negative_zero',
    case: {
      run: 'const zero = 0 * -5; return 1.0 / zero < 0;',
      status: 'differs',
      gives: false,
      doc: 'caveats: Other number arithmetic',
    },
  },
  {
    feature: 'Remainder `a % b`',
    name: 'co_remainder_negative_zero',
    case: {
      run: 'const zero = -1 % 1; return 1.0 / zero < 0;',
      status: 'differs',
      gives: false,
      doc: 'caveats: Other number arithmetic',
    },
  },
  {
    feature: 'Exponentiation `a ** b`',
    name: 'co_exponentiation_negative_exponent',
    case: {
      run: 'const base: int = 2; return base ** -1 * 2;',
    },
  },
  {
    feature: 'Left shift `a << b`',
    name: 'co_left_shift_wraps_at_32_bits',
    case: {
      run: 'return [65535 << 16, 2147483648 << 0];',
      status: 'differs',
      gives: [4294901760, 2147483648],
      doc: WIDE,
    },
  },
  {
    feature: 'Bitwise NOT `~a`',
    name: 'co_bitwise_not_wraps_at_32_bits',
    case: {
      run: 'return [~2147483648, ~4294967296];',
      status: 'differs',
      gives: [-2147483649, -4294967297],
      doc: WIDE,
    },
  },

  // ─── Conditions ────────────────────────────────────────────
  {
    feature: 'Logical NOT `!a`',
    name: 'co_not_of_nan',
    case: {
      run: 'const zero: float = 0.0; const nan = zero / zero; return !nan;',
      status: 'differs',
      gives: false,
      doc: 'caveats: `NaN` in a condition',
    },
  },
  {
    feature: '`for (init; condition; step)`',
    name: 'co_for_condition_nan',
    case: {
      run: `
const zero: float = 0.0;
let rounds: int = 0;
for (let left: float = 2.0; left / zero - left / zero; left -= 1.0) {
  rounds += 1;
  if (rounds === 5) break;
}
return rounds;`,
      status: 'differs',
      gives: 5,
      doc: 'caveats: `NaN` in a condition',
    },
  },
  {
    feature: '`while`',
    name: 'co_while_empty_object',
    case: {
      run: `
const settings: any = {};
let rounds: int = 0;
while (settings) {
  rounds += 1;
  if (rounds === 2) break;
}
return rounds;`,
      status: 'refused',
      by: 'converter',
      says: 'An object is always true in JavaScript',
    },
  },
  {
    feature: 'Logical NOT `!a`',
    name: 'co_not_of_an_empty_object',
    case: {
      run: 'const settings: any = {}; return !settings;',
      status: 'refused',
      by: 'converter',
      says: 'An object is always true in JavaScript',
    },
  },

  // ─── Objects ───────────────────────────────────────────────
  {
    feature: '`key in object`',
    name: 'co_in_inherited_name',
    case: {
      status: 'refused',
      by: 'converter',
      says: 'in JavaScript, so this is always true there',
      run: "return 'valueOf' in {};",
    },
  },
  {
    feature: '`key in object`',
    name: 'co_in_array_of_any',
    case: {
      run: "const list: any = ['a', 'b']; return [0 in list, 'a' in list];",
      status: 'refused',
      by: 'converter',
      says: '`in` on an array checks for an index',
    },
  },
  {
    feature: '`value instanceof Class`',
    name: 'co_instanceof_object',
    case: {
      run: 'const o: any = {}; return o instanceof Object;',
      gives: false,
      status: 'differs',
      doc: 'javascript-names: Objects and JSON',
    },
  },
  {
    feature: '`value instanceof Class`',
    name: 'co_instanceof_string',
    case: {
      run: "const text: any = 'a'; return text instanceof String;",
      gives: true,
      status: 'differs',
      doc: 'javascript-names: Objects and JSON',
    },
  },
  {
    feature: 'Property access `a.b`, `a[b]`',
    name: 'co_string_index_negative',
    case: {
      run: "const text = 'hello'; return text[-1];",
      gives: 'o',
      status: 'differs',
      doc: 'javascript-names: Strings',
    },
  },

  {
    feature: 'Escapes in names `\\u0061b`',
    name: 'co_escape_in_key',
    case: {
      run: "const o = { w\\u0069dth: 42 }; return o['width'];",
    },
  },

  // ─── Classes ───────────────────────────────────────────────
  {
    feature: '`set`',
    name: 'co_setter_without_getter',
    case: {
      members: `
x: int = 10;
set twice(value: int) {
  this.x = value * 2;
}`,
      run: 'return this.twice;',
    },
  },
  {
    feature: '`declare` fields',
    name: 'co_declare_field',
    case: {
      status: 'refused',
      by: 'converter',
      says: '`declare` only gives a field of a parent another type, and no parent',
      members: 'declare label: string;',
      run: 'return this.label;',
    },
  },
  {
    feature: 'Static fields',
    name: 'co_static_field_not_set',
    case: {
      status: 'warned',
      gives: 0,
      says: '`count` has no first value: it is `undefined` in TypeScript, which',
      members: 'static count: int;',
      run: 'return $C.count;',
    },
  },
  {
    feature: 'Definite assignment, `x!: T`',
    name: 'co_definite_function_not_set',
    case: {
      run: 'let action!: () => void; return action;',
    },
  },

  // ─── Functions ─────────────────────────────────────────────
  {
    feature: 'Lambdas',
    name: 'co_lambda_reads_a_later_value',
    case: {
      run: `
let x: int = 0;
const read = () => x;
x = 1;
return read();`,
    },
  },
  {
    feature: 'Lambdas',
    name: 'co_lambda_in_lambda_writes',
    case: {
      run: `
const outer = () => {
  let place = 'outside';
  const move = () => {
    place = 'inside';
  };
  move();
  return place;
};
return outer();`,
    },
  },
  {
    feature: '`Function.prototype.call()`',
    name: 'co_call_with_rest_parameter',
    case: {
      members: 'static count(...values: any[]): int { return len(values); }',
      run: 'return [$C.count.call(null), $C.count.call(null, 1)];',
      status: 'warned',
      says: 'has no argument for',
      gives: [1, 2],
    },
  },

  // ─── Text ──────────────────────────────────────────────────
  {
    feature: 'Conversion to a string',
    name: 'co_text_not_finite',
    case: {
      run: `
const zero: float = 0.0;
return [String(1 / zero), String(-1 / zero), String(zero / zero)];`,
    },
  },
  {
    feature: 'Conversion to a string',
    name: 'co_text_large_and_small',
    case: {
      run: 'return [String(1e20), String(1e21), String(0.0000001)];',
    },
  },
  {
    feature: 'Conversion to a string',
    name: 'co_text_null',
    case: {
      run: 'return String(null);',
    },
  },
  {
    feature: '`toString()` of a class',
    name: 'co_text_own_to_string',
    case: {
      run: "const o = { toString: () => 'mine' }; return `${o}` === 'mine';",
      status: 'refused',
      by: 'converter',
      says: 'Godot never calls `toString()`',
    },
  },
  {
    feature: 'Template literals `` `a ${b}` ``',
    name: 'co_template_array',
    case: {
      run: 'return `a ${[1, 2, 3]}`;',
      status: 'differs',
      gives: 'a [1, 2, 3]',
      doc: 'caveats: Text of a value',
    },
  },
  {
    feature: 'Template literals `` `a ${b}` ``',
    name: 'co_template_object',
    case: {
      run: 'return `a ${{ x: 10 }}`;',
      status: 'differs',
      gives: 'a { "x": 10 }',
      doc: 'caveats: Text of a value',
    },
  },
  {
    feature: 'Template literals `` `a ${b}` ``',
    name: 'co_template_whole_number',
    case: {
      run: 'const add = (n: number) => `${n}`; return add(4);',
    },
  },

  // ─── Library names of both languages ───────────────────────
  {
    feature: '`String.prototype.length`',
    name: 'co_string_length_without_call',
    case: {
      status: 'refused',
      by: 'converter',
      says: '`text.length` is the method itself',
      run: "const text = 'abc'; return text.length;",
    },
  },
  {
    feature: '`String.prototype.match()`',
    name: 'co_string_match_is_false',
    case: {
      run: "const text = 'a,b'; return text.match(',') as unknown === false;",
      status: 'warned',
      says: 'compares the whole text with a pattern that knows only',
      gives: true,
    },
  },
  {
    feature: '`String.prototype.replace()`',
    name: 'co_string_replace_all',
    case: {
      run: "return 'a,b,c'.replace(',', 'X');",
      gives: 'aXbXc',
      status: 'differs',
      doc: 'javascript-names: Strings',
    },
  },
  {
    feature: '`String.prototype.substr()`',
    name: 'co_string_substr_negative',
    case: {
      run: "return ['abc'.substr(-1), 'abc'.substr(0, -1)];",
      status: 'refused',
      by: 'converter',
      says: 'does not count from the end in Godot, and gives an empty text. Write',
    },
  },
  {
    feature: '`Array.prototype.find()`',
    name: 'co_array_find_in_any',
    case: {
      run: "const list: any = ['a', 'b']; return list.find((x: string) => x === 'b');",
      status: 'refused',
      by: 'converter',
      says: 'looks for the value it is given and returns its index, so it looks',
    },
  },
  {
    feature: '`Array.prototype.sort()`',
    name: 'co_array_sort_calls_to_string',
    case: {
      status: 'refused',
      by: 'converter',
      says: 'Godot never calls `toString()`',
      members: 'static calls: int = 0;',
      run: `
const o = { toString: () => { $C.calls += 1; return ''; } };
[o, o].sort();
return $C.calls > 0;`,
    },
  },
  {
    feature: '`JSON.stringify()`',
    name: 'co_json_function',
    case: {
      run: 'const list: any = [() => 1]; return JSON.stringify(list);',
      status: 'refused',
      by: 'converter',
      says: 'writes the name of a function as text. Give it an object with only',
    },
  },
  {
    feature: '`JSON.stringify()`',
    name: 'co_json_infinity',
    case: {
      run: 'const zero: float = 0.0; return JSON.stringify(1 / zero);',
      gives: '1e99999',
      status: 'differs',
      doc: 'javascript-names: Objects and JSON',
    },
  },
  {
    feature: '`JSON.stringify()`',
    name: 'co_json_large_number',
    case: {
      run: 'return JSON.stringify(1e20);',
      gives: '100000000000000000000.0',
      status: 'differs',
      doc: 'javascript-names: Objects and JSON',
    },
  },
  {
    feature: '`JSON.stringify()`',
    name: 'co_json_own_to_json',
    case: {
      run: "const o: any = { toJSON: () => 1 }; return JSON.stringify(o) === '1';",
      status: 'refused',
      by: 'converter',
      says: 'Give it an object with only the values to save.',
    },
  },
];
