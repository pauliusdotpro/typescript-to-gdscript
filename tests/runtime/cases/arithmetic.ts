import type { CaseSource } from '../case.ts';

export const arithmetic: Record<string, CaseSource> = {
  ar_basic: {
    run: `
let a: int = 7; let b: int = 3;
return [a + b, a - b, a * b, a % b, -a % b, a - b - 1, a - (b - 1), -(-a), a - -b, +a];`,
  },
  ar_floatdiv: {
    run: `
let a: float = 7; let b: number = 2;
return [a / b, a / b / 2, a / (b / 2), 7.0 / 2];`,
  },
  ar_intdiv: {
    run: `
let a: int = 7; let b: int = 2;
return [a / b, 1 / 2, -a / b];`,
    expect: [3, 0, -3],
    doc: 'caveats: integer division',
  },
  ar_intdiv_float_target: {
    run: `
let r: float = 7 / 2;
return r;`,
    expect: 3,
    doc: 'caveats: integer division',
  },
  ar_field_float: {
    run: `
this.v = 5;
return this.v / 2;`,
    members: '  v: number = 0;',
  },
  ar_param_float: {
    run: 'return this.half(5);',
    members: `
  half(x: float): float {
    return x / 2;
  }`,
  },
  ar_typed_array_float: {
    run: `
let xs: float[] = [1, 2, 5];
return xs[2]! / 2;`,
  },
  ar_untyped_param_default: {
    run: 'return this.half();',
    members: `
  half(x = 5) {
    return x / 2;
  }`,
    expect: 2,
    doc: 'caveats: integer division',
  },
  ar_nullable_float: {
    run: `
let x: float | null = null;
x = 5;
return x / 2;`,
  },
  ar_dict_number: {
    run: `
let d: Record<string, float> = { a: 5 };
return d['a']! / 2;`,
  },
  ar_pow: {
    run: `
let a: int = 2;
return [a ** 3, a ** 3 + 1, 2 * a ** 3, (-a) ** 2, -(a ** 2), (a ** 3) ** 2];`,
  },
  ar_pow_chain: { run: 'return 2 ** 3 ** 2;' },
  ar_pow_neg_exp: {
    run: `
let a: int = 2;
return a ** -1;`,
    expect: 0,
    doc: 'caveats: other number arithmetic',
  },
  ar_mod_neg: {
    run: `
let a: int = -7;
return [a % 3, 7 % -3, a % -3];`,
  },
  ar_bitops: {
    run: `
let a: int = 12; let b: int = 10;
return [a & b, a | b, a ^ b, ~a, a << 2, a >> 1, -a >> 1, a & b | 1, a | b & 3, a ^ b & 6];`,
  },
  ar_shift_prec: {
    run: `
let a: int = 1;
return [a + 1 << 2, a << 2 + 1, 16 >> a - 1, (a & 3) === 1];`,
  },
  ar_shift_wide: {
    run: `
let a: int = 1;
return [a << 31, a << 40];`,
    expect: [2147483648, 1099511627776],
    doc: 'caveats: other number arithmetic',
  },
  ar_compound: {
    run: `
let a: int = 10;
a += 5; a -= 3; a *= 2; a %= 7; a <<= 3; a >>= 1; a |= 1; a &= 13; a ^= 6; a **= 2;
return a;`,
  },
  ar_compound_rhs_prec: {
    run: `
let a: int = 10; let f = true;
a -= f ? 1 : 2; a *= 1 + 2; a -= 5 - 2;
return a;`,
  },
  ar_incr_stmt: {
    run: `
let i: int = 0;
i++; ++i; i++; i--; --i; (i++);
this.n++; ++this.n; let a: int[] = [1, 2]; a[0]!++; a[1]! -= 5;
return [i, this.n, a];`,
    members: '  n: int = 0;',
  },
  ar_incr_value: {
    run: `
let i: int = 0; let j: int = i++;
return [i, j];`,
    reported: 'converter',
  },
  ar_float_mod: {
    run: `
let a: float = 5.5;
return a % 2;`,
    reported: 'godot',
  },
  ar_nan: {
    run: `
let n: float = NAN;
return [n === n, n !== n];`,
    js: false,
    expect: [false, true],
  },
  ar_unary_double: {
    run: `
let a: int = 3;
return [- -a, ~~a, - ~a, !(!a), !!a];`,
  },
};

export const numbers: Record<string, CaseSource> = {
  nu_hex_bin: { run: 'return [0xff, 0XFF, 0b1010, 0B11, 1_000_000, 0xff_ff];' },
  nu_octal: { run: 'return 0o17;' },
  nu_exp: { run: 'return [1e3, 1.5e-2, 1E3, .5, 5., 1_000.5];' },
  nu_exp_div: {
    run: `
let n: number = 1e3;
return n / 16;`,
  },
  nu_exp_int: {
    run: `
let n: int = 1e3;
return n + 1;`,
  },
  nu_bigint: {
    run: `
let x = 10n;
return x;`,
    reported: 'converter',
  },
  nu_big_literal: { run: 'return 9007199254740991;' },
};

export const comparison: Record<string, CaseSource> = {
  eq_basic: {
    run: `
let a: int = 1; let s = 'a';
return [a === 1, a !== 1, a == 1, s === 'a', a < 2, a <= 1, a >= 2, a > 0, 'a' < 'b'];`,
  },
  eq_array_content: {
    run: `
let a: int[] = [1, 2]; let b: int[] = [1, 2];
return [a === b, a !== b];`,
    expect: [true, false],
    doc: 'caveats: == and ===',
  },
  eq_dict_content: {
    run: `
let a = { x: 1 }; let b = { x: 1 };
return a === b;`,
    expect: true,
    doc: 'caveats: == and ===',
  },
  eq_objects: {
    run: `
let a = new RefCounted(); let b = new RefCounted(); let d = a;
return [a === b, a === d];`,
  },
  eq_null: {
    run: `
let a: RefCounted | null = null;
return [a === null, a !== null, a == null];`,
  },
  eq_int_float: {
    run: `
let a: int = 1; let b: float = 1.0;
return a === b;`,
  },
  eq_bool_of_cmp: {
    run: `
let a: int = 1; let b: int = 2;
return [(a < b) === true, a < b === true];`,
  },
  eq_unknown_types: {
    run: `
let a: unknown = 5; let b: unknown = 'x';
return a === b;`,
    reported: 'godot at runtime',
  },
};

export const evaluationOrder: Record<string, CaseSource> = {
  ev_binary: {
    run: `
let r = this.t('a', 1) + this.t('b', 2) * this.t('c', 3);
return [r, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
  },
  ev_args: {
    run: `
let r = maxi(this.t('a', 1), this.t('b', 2));
return [r, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
  },
  ev_ternary: {
    run: `
let r = this.t('c', 1) ? this.t('x', 5) : this.t('y', 6);
return [r, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
  },
  ev_assign_index: {
    run: `
this.arr[this.t('i', 1)] = this.t('v', 9);
return [this.arr, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
    expect: [
      [0, 9, 0],
      ['v', 'i'],
    ],
    doc: 'caveats: order of evaluation',
  },
  ev_assign_base: {
    run: `
this.o('o')[this.t('i', 1)] = this.t('v', 9);
return [this.arr, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
    expect: [
      [0, 9, 0],
      ['o', 'v', 'i'],
    ],
    doc: 'caveats: order of evaluation',
  },
  ev_compound_index_once: {
    run: `
this.arr[this.t('i', 1)]! += this.t('v', 5);
return [this.arr, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
    expect: [
      [0, 5, 0],
      ['v', 'i'],
    ],
    doc: 'caveats: order of evaluation',
  },
  ev_incr_index_once: {
    run: `
this.arr[this.t('i', 2)]!++;
return [this.arr, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
  },
  ev_dict_literal: {
    run: `
let d = { b: this.t('1', 1), a: this.t('2', 2) };
return [d, this.log];`,
    members: `
  log: string[] = [];
  arr: int[] = [0, 0, 0];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }
  o(n: string): int[] {
    this.log.append(n);
    return this.arr;
  }`,
  },
  ev_compound_self_mod: {
    run: `
this.n += this.bump();
return this.n;`,
    members: `
  n: int = 1;
  bump(): int {
    this.n = 10;
    return 5;
  }`,
    expect: 15,
    doc: 'caveats: order of evaluation',
  },
  ev_local_plus_call: {
    run: `
let r = this.n + this.bump();
return r;`,
    members: `
  n: int = 1;
  bump(): int {
    this.n = 10;
    return 5;
  }`,
    expect: 15,
    doc: 'caveats: order of evaluation',
  },
  ev_args_mutation: {
    run: `
let a: int[] = [1];
return this.f(a.size(), a.append(2), a.size());`,
    members: `
  f(x: int, y: any, z: int): int[] {
    return [x, z];
  }`,
    reported: 'godot',
  },
};
