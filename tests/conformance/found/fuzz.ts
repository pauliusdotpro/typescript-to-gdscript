import type { FeatureCase } from '../feature.ts';

/**
 * Differences that the generated programs of `../fuzz` led to, each cut down
 * to a few lines. None was listed before.
 */
export const found: {
  /** The feature of the language it belongs to. */
  feature: string;
  name: string;
  case: FeatureCase;
}[] = [
  // Names: Godot has no block of its own for `{ … }` and for the head of `for`.
  {
    feature: 'Module-level variables',
    name: 'fz_module_variable_after_for',
    case: {
      top: `import { after } from './fz_after_for';`,
      run: `return after();`,
      files: {
        fz_after_for: `
let i: int = 70;
export function after(): int {
  for (let i: int = 0; i < 3; i++) {}
  return i;
}`,
      },
    },
  },
  {
    feature: 'Module-level variables',
    name: 'fz_module_variable_write_after_block',
    case: {
      top: `import { add, total } from './fz_after_block';`,
      run: `add();\nadd();\nreturn total;`,
      files: {
        fz_after_block: `
export let total: int = 5;
export function add(): void {
  {
    let total: int = 1;
    total += 1;
  }
  total += 10;
}`,
      },
    },
  },
  {
    feature: 'Static fields',
    name: 'fz_static_after_for_without_class_name',
    case: {
      top: `import { _FzCounter } from './fz_counter';`,
      run: `return _FzCounter.after();`,
      files: {
        fz_counter: `
export class _FzCounter extends RefCounted {
  static n: int = 5;
  static after(): int {
    for (let n: int = 0; n < 2; n++) {}
    return _FzCounter.n;
  }
}`,
      },
    },
  },
  {
    feature: 'Block scope of `let` and `const`',
    name: 'fz_class_after_block',
    case: {
      top: `import { FzEnemy } from './fz_enemy';`,
      run: `
{ const FzEnemy = 1; }
return new FzEnemy().hp;`,
      files: {
        fz_enemy: `export class FzEnemy extends RefCounted { hp: int = 3; }`,
      },
    },
  },
  {
    feature: 'Identifiers',
    name: 'fz_local_named_match',
    case: {
      run: `
const match: int[] = [1];
match.append(2);
return match;`,
    },
  },
  {
    feature: 'Identifiers',
    name: 'fz_local_named_like_a_value_type',
    case: {
      run: `
const Color: int[] = [1];
return Color.size();`,
    },
  },
  {
    feature: 'Static fields',
    name: 'fz_static_and_own_field_of_one_name',
    case: {
      members: `static n: int = 1;\nn: int = 2;`,
      run: `return [this.n, $C.n];`,
      status: 'refused',
      by: 'godot',
      says: 'has the same name as a previously declared variable',
    },
  },
  // Whole numbers where a float is meant. Dividing shows them.
  {
    feature: 'Conditional operator `? :`',
    name: 'fz_choice_between_float_and_whole_number',
    case: {
      members: `half(x: float | null): float { return (x != null ? x : 1) / 2; }`,
      run: `return [this.half(3), this.half(null)];`,
    },
  },
  {
    feature: '`Array.prototype.reduce`',
    name: 'fz_reduce_floats_from_whole_number',
    case: {
      members: `sum(l: float[]): float { return l.reduce((a, b) => a + b, 1) / 2; }`,
      run: `return [this.sum([]), this.sum([2])];`,
    },
  },
  {
    feature: 'Generic classes',
    name: 'fz_generic_class_of_float',
    case: {
      file: `
export class $C extends RefCounted {
  run() {
    const box = new $C.Box<float>();
    box.put(3);
    return box.held / 2;
  }
}
export namespace $C {
  export class Box<T> extends RefCounted {
    held!: T;
    put(value: T): void { this.held = value; }
  }
}`,
    },
  },
  {
    feature: 'Generic functions',
    name: 'fz_array_of_float_from_generic_function',
    case: {
      members: `list<T>(first: T): T[] { const l: T[] = [first]; return l; }`,
      run: `
const l = this.list<float>(3);
l.append(5);
return [l[0]! / 2, l[1]! / 2];`,
    },
  },
  {
    feature: 'Function type expressions',
    name: 'fz_int_function_as_float_function',
    case: {
      members: `five(): int { return 5; }`,
      run: `
const f: () => float = this.five;
return f() / 2;`,
    },
  },
  {
    feature: 'Function type expressions',
    name: 'fz_int_parameter_called_with_float',
    case: {
      members: `twice(x: int): int { return x * 2; }`,
      run: `
const f: (x: float) => float = this.twice;
return f(2.5);`,
      status: 'warned',
      gives: 4,
      says: 'may have a fraction',
    },
  },
  {
    feature: '`Record<K, V>`',
    name: 'fz_record_of_int_as_record_of_float',
    case: {
      run: `
const ints: Record<string, int> = { a: 1 };
const floats: Record<string, float> = ints;
return floats['a']! / 2;`,
    },
  },
  // Numbers.
  {
    feature: 'Numeric literals',
    name: 'fz_exponent_in_text',
    case: {
      run: `return [str(1e3), \`\${2e2}\`];`,
      status: 'differs',
      gives: ['1000.0', '200'],
      doc: 'caveats: Text of a value',
    },
  },
  {
    feature: 'Numeric literals',
    name: 'fz_exponent_as_int_value_of_a_record',
    case: {
      run: `
const d: Record<string, int> = { a: 1e3 };
return str(d['a']!);`,
    },
  },
  {
    feature: 'Numeric literals',
    name: 'fz_exponent_with_remainder',
    case: {
      run: `return 1e3 % 7;`,
    },
  },
  {
    feature: 'Number to string conversion',
    name: 'fz_float_digits_in_text',
    case: {
      run: `
const third: float = 1 / 3.0;
return [str(third), \`\${0.1 + 0.2}\`];`,
      status: 'differs',
      gives: ['0.33333333333333', '0.30000000000000004'],
      doc: 'caveats: Text of a value',
    },
  },
  {
    feature: 'Number to string conversion',
    name: 'fz_float_exponent_in_text',
    case: {
      run: `
const small: float = 1.0e-7;
return str(small);`,
      status: 'differs',
      gives: '0.0000001',
      doc: 'caveats: Text of a value',
    },
  },
  {
    feature: 'Bitwise shift operators `<<` and `>>`',
    name: 'fz_shift_of_negative_constant',
    case: {
      run: `
const n: int = -8;
return [n >> 1, n << 1];`,
      status: 'refused',
      by: 'godot',
      says: 'Only positive operands are supported',
    },
  },
  {
    feature: 'Bitwise operators `&`, `|`, `^` and `~`',
    name: 'fz_float_or_zero',
    case: {
      members: `whole(x: float): int { return x | 0; }`,
      run: `return this.whole(7.9);`,
    },
  },
  {
    feature: 'Unary minus `-`',
    name: 'fz_minus_zero',
    case: {
      run: `
const n: int = 0;
return [1.0 / -n, 1.0 / (-4 % 2)];`,
      status: 'differs',
      gives: ['<Infinity>', '<Infinity>'],
      doc: 'caveats: Other number arithmetic',
    },
  },
  // Text.
  {
    feature: 'Relational operators on strings',
    name: 'fz_order_of_characters_beyond_16_bits',
    case: {
      run: `
const face = '😀';
return face < '\\uFFFD';`,
      gives: false,
      status: 'differs',
      doc: 'javascript-names: Strings',
    },
  },
  // Accessors.
  {
    feature: 'Setters',
    name: 'fz_read_of_a_property_with_only_a_setter',
    case: {
      members: `
seen: int = 0;
set volume(v: int) { this.seen = v; }`,
      run: `
this.volume = 3;
return [this.volume == null, this.seen];`,
    },
  },
  // Collections.
  {
    feature: '`Array.prototype.reduce`',
    name: 'fz_reduce_over_a_growing_array',
    case: {
      run: `
const list: int[] = [1, 2];
const seen: int[] = [];
list.reduce((sum, x) => {
  seen.append(x);
  if (list.size() < 5) list.append(x * 10);
  return sum;
}, 0);
return seen;`,
      status: 'refused',
      by: 'converter',
      says: 'This changes the list that',
    },
  },
  {
    feature: '`Array.prototype.map`',
    name: 'fz_map_over_a_growing_array',
    case: {
      run: `
const list: int[] = [1, 2, 3];
const twice = list.map((x) => {
  for (const i of range(50)) list.append(i);
  return x * 2;
});
return twice;`,
      status: 'refused',
      by: 'converter',
      says: 'This changes the list that',
    },
  },
  {
    feature: 'Enums',
    name: 'fz_comment_in_enum_value',
    case: {
      file: `
export class $C extends RefCounted {
  run() {
    return $C.Flag.BOTH;
  }
}
export namespace $C {
  export enum Flag { ONE = 1, BOTH = 1 | /* two */ 2 }
}`,
    },
  },
  {
    feature: 'Namespaces',
    name: 'fz_append_to_array_constant_of_namespace',
    case: {
      file: `
export class $C extends RefCounted {
  run() {
    $C.LIST.append(2);
    return $C.LIST;
  }
}
export namespace $C {
  export const LIST: int[] = [1];
}`,
    },
  },
  {
    feature: '`in` operator',
    name: 'fz_read_after_in_with_the_name_of_a_method',
    case: {
      run: `
const d: Record<string, int> = { a: 1 };
return 'get' in d ? 1 : d['b'] != null ? 2 : 3;`,
      status: 'fails',
      says: "Invalid access to property or key 'b'",
      why: 'reading a missing key fails after `in` with the name of a dictionary method',
    },
  },
  // Functions.
  {
    feature: 'Rest parameters',
    name: 'fz_rest_parameter_passed_on',
    case: {
      members: `
count(list: int[]): int { return list.size(); }
all(...list: int[]): int { return this.count(list); }`,
      run: `return this.all(1, 2);`,
      status: 'fails',
      says: 'does not have the same element type',
      why: 'a rest parameter does not fit where an array with a type is expected',
    },
  },
  {
    feature: 'Optional parameters',
    name: 'fz_optional_parameter_of_a_callback_type',
    case: {
      run: `
const f: (a: int, b?: int) => int = (a, b) => (b == null ? a : b);
return [f(1, 2), f(1)];`,
      status: 'fails',
      says: 'Expected 2 argument(s)',
      why: 'a lambda needs every argument, also one its type calls optional',
    },
  },
];
