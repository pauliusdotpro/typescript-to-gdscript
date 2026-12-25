import type { CaseSource } from '../case.ts';

export const precedence: Record<string, CaseSource> = {
  pr_not_eq: {
    run: `
let a = bool(1); let b = bool(0);
return [!a === b, !a === !b, !a !== b];`,
  },
  pr_not_eq_int: {
    run: `
let n: int = 2; let flag = bool(0);
return !n === flag;`,
  },
  pr_not_eq_false: {
    run: `
let hit = bool(0);
let out: int = 0;
if (!hit === false) out = 1;
return out;`,
  },
  pr_not_method_cmp: {
    run: `
let a: int[] = []; let want = bool(1);
return !a.is_empty() === want;`,
  },
  pr_xor_cmp: {
    run: `
let a: int = 5; let b: int = 1; let x: int = 2; let y: int = 3;
return [a > b !== x > y, a > b === x > y];`,
  },
  pr_eq_then_lt: {
    run: `
let a: int = 5; let b: int = 1; let f = true;
return f === a > b;`,
  },
  pr_in_eq: {
    run: `
let d = { k: 1 };
return ['k' in d === true, 'z' in d === false];`,
  },
  pr_in_and: {
    run: `
let d = { k: 1 };
return ['k' in d && 'z' in d, !('k' in d), !('z' in d) && true];`,
  },
  pr_logic: {
    run: `
let a = true; let b = false; let d = false;
return [a || b && d, (a || b) && d, !a && b || a, !(a && b), a && !b];`,
  },
  pr_ternary_nested_true: {
    run: `
let a = false; let b = true;
return a ? b ? 1 : 2 : 3;`,
  },
  pr_ternary_nested_true_all: {
    run: `
let r: int[] = [];
for (let a of [true, false]) for (let b of [true, false]) r.append(a ? b ? 1 : 2 : 3);
return r;`,
  },
  pr_ternary_nested_false: {
    run: `
let r: int[] = [];
for (let x of [1, 2, 3]) r.append(x === 1 ? 10 : x === 2 ? 20 : 30);
return r;`,
  },
  pr_ternary_cond_ternary: {
    run: `
let r: int[] = [];
for (let a of [true, false]) for (let b of [true, false]) r.append((a ? b : !b) ? 1 : 2);
return r;`,
  },
  pr_ternary_paren: {
    run: `
let a = true;
return [1 + (a ? 2 : 3), (a ? 2 : 3) * 2, (a ? 'x' : 'y') + 'z'];`,
  },
  pr_ternary_logic_cond: {
    run: `
let a = false; let b = true;
return [a || b ? 1 : 2, a && b ? 1 : 2, a === b ? 1 : 2];`,
    reported: 'typescript',
  },
  pr_ternary_assign_value: {
    run: `
let a: int = 3;
let v = a > 2 ? a > 5 ? 'big' : 'mid' : 'small';
return v;`,
  },
  pr_as_erased: {
    run: `
let a: int = 2; let b: int = 3;
return [(a + b as int) * 2, (a + b)! * 2, 2 * (a - b as int), (a satisfies int) + b];`,
  },
  pr_minus_group: {
    run: `
let a: int = 9;
return [a - (3 + 2), a / (1 + 2), a - 3 + 2, a * (2 % 3), -(a + 1), a % (2 * 2)];`,
  },
  pr_instanceof: {
    run: `
let n: RefCounted = this;
return [n instanceof $C, !(n instanceof $C), n instanceof $C === true, n instanceof $C && true];`,
  },
  pr_neg_pow_paren: {
    run: `
let a: int = 3;
return [(-a) ** 2, 2 ** -(-2), 10 - a ** 2];`,
  },
  pr_concat_template: {
    run: `
let x: int = 1;
return [\`a\${x}\` === 'a1', 'z' + \`a\${x}\`, \`a\${x + 1}b\`.to_upper(), \`a\${x > 0 ? 'p' : 'n'}\`];`,
  },
  pr_not_eq_null_obj: {
    run: `
let flag = bool(0);
return !this.target === flag;`,
    members: '  target: RefCounted | null = null;',
  },
  pr_not_eq_obj: {
    run: `
let flag = bool(0); this.target = this;
return !this.target === flag;`,
    members: '  target: RefCounted | null = null;',
  },
  pr_ternary_in_arg: {
    run: `
let hp: int = 0; let alive = hp > 0;
return str(alive ? hp < 10 ? 'low' : 'ok' : 'dead');`,
  },
  pr_ternary_lambda: {
    run: `
let f = (a: bool, b: bool) => a ? b ? 1 : 2 : 3;
return [f(true, true), f(true, false), f(false, true), f(false, false)];`,
  },
  pr_ternary_nested_paren: {
    run: `
let r: int[] = [];
for (let a of [true, false]) for (let b of [true, false]) r.append(a ? (b ? 1 : 2) : 3);
return r;`,
  },
  pr_await_ops: {
    run: `
let a = 1 + await this.f(2) * 2;
let b = await this.f(1) === 1;
let d = -(await this.f(3));
return [a, b, d, !(await this.f(0))];`,
    members: `
  async f(x: int): Promise<int> {
    return x;
  }`,
    async: true,
  },
};

export const truthiness: Record<string, CaseSource> = {
  tr_empty_array: {
    run: `
let a: int[] = [];
return a ? 1 : 2;`,
    expect: 2,
    doc: 'SYNTAX: silent traps',
  },
  tr_empty_dict: {
    run: `
let a = {};
let r: int = 0;
if (a) r = 1;
return r;`,
    expect: 0,
    doc: 'SYNTAX: silent traps',
  },
  tr_vec_zero: {
    run: 'return Vector2.ZERO ? 1 : 2;',
    js: false,
    expect: 2,
    doc: 'SYNTAX: silent traps',
  },
  tr_numbers_strings: {
    run: `
let z: int = 0; let s = ''; let t = '0';
return [z ? 1 : 2, s ? 1 : 2, t ? 1 : 2, !z, !s, !t];`,
  },
  tr_null: {
    run: `
let o: RefCounted | null = null;
return [o ? 1 : 2, !o];`,
  },
  tr_nan: {
    run: `
let n: float = NAN;
return n ? 1 : 2;`,
    js: false,
    expect: 1,
  },
};

export const logicalValues: Record<string, CaseSource> = {
  lo_or_value: {
    run: `
let s = ''; let r = s || 'def';
return r;`,
    reported: 'converter',
  },
  lo_and_value: {
    run: `
let s = 'x'; let r = s && 'def';
return r;`,
    reported: 'converter',
  },
  lo_or_return: {
    run: `
let n: int = 0;
return n || 5;`,
    reported: 'converter',
  },
  lo_or_arg: {
    run: `
let a: int[] = []; let n: int = 0;
a.append(n || 5);
return a;`,
    reported: 'converter',
  },
  lo_or_lambda: {
    run: `
let n: int = 0; let f = () => n || 5;
return f();`,
    reported: 'converter',
  },
  lo_bool_ok: {
    run: `
let a = true; let b = false; let r = a || b;
return [r, a && b, bool(1 || 0)];`,
  },
  lo_short_circuit: {
    run: `
let r = this.t('a', false) && this.t('b', true); let q = this.t('c', true) || this.t('d', true);
return [r, q, this.log];`,
    members: `
  log: string[] = [];
  t(n: string, v: bool): bool {
    this.log.append(n);
    return v;
  }`,
  },
  lo_stmt_short_circuit: {
    run: `
let a = false;
a && this.t('b'); !a && this.t('c');
return this.log;`,
    members: `
  log: string[] = [];
  t(n: string): bool {
    this.log.append(n);
    return true;
  }`,
  },
  lo_mixed_in_cond: {
    run: `
let n: int = 3; let s = '';
if (n && !s) return 'yes';
return 'no';`,
  },
  lo_ternary_operand: {
    run: `
let n: int = 0; let s = 'q';
let r = n || s ? 'a' : 'b';
return r;`,
  },
  lo_eq_of_or: {
    run: `
let n: int = 0;
return (n || 5) === 5;`,
    reported: 'converter',
  },
};
