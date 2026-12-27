import type { Area, Feature } from '../feature.ts';
import { assignedValues } from './operators-values.ts';
import {
  assignmentTraps,
  DOC,
  fractionAssignmentTraps,
  LOGGED_INT,
  WHY,
  wholeAssignmentTraps,
  type Calc,
} from './operators-traps.ts';

const divide: Calc = (a, b) =>
  Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b;

/** An operator that Godot has only for whole numbers. */
const whole = (op: string, calc: Calc): Feature['cases'] => ({
  ...assignmentTraps(op),
  ...wholeAssignmentTraps(op, calc),
});

/** An operator that also takes fractions. */
const fractional = (op: string, calc: Calc): Feature['cases'] => ({
  ...assignmentTraps(op),
  ...fractionAssignmentTraps(op, calc),
});

/** A whole number over 32 bits, which JavaScript cuts off. */
const wide = (op: string, a: string, b: string, gives: number) => ({
  run: `
let n: int = ${a};
n ${op} ${b};
return n;`,
  status: 'differs' as const,
  gives,
  doc: DOC.wide,
});

/** An operator that writes only when what is there asks for it. */
function lazy(op: string): Feature['cases'] {
  return {
    variable: {
      run: `
let n: int = 0; let m: int = 3; let u: int | null = null as any; let v: int | null = 4 as any;
n ${op} 5; m ${op} 6; u ${op} 7; v ${op} 8;
return [n, m, u, v];`,
    },
    field: {
      run: `this.n ${op} 5; this.m ${op} 6;\nreturn [this.n, this.m];`,
      members: '  n: int | null = null;\n  m: int | null = 2;',
    },
    dictionary: {
      run: `
let d: { n?: int; m?: int } = { m: 2 }; let any: any = { b: 1 };
d.n ${op} 1; d['m'] ${op} 3; any['a'] ${op} 4; any.b ${op} 5;
return [d.n == null ? 'none' : d.n, d.m, any.a ?? 'none', any.b];`,
    },
    value: {
      run: `
let n: int = 0; let m: int = 2;
return [(n ${op} 5) + 1, (this.n ${op} 7), this.n, (m ${op} 3) + 1];`,
      members: '  n: int | null = null;',
    },
    runs_only_what_it_needs: {
      run: `
this.at().list[this.t('i', 0)]! ${op} this.t('a', 5);
this.at().list[this.t('j', 1)]! ${op} this.t('b', 6);
this.v ${op} this.t('c', 7);
return [this.list, this._v, this.log];`,
      members: `${LOGGED_INT}
  list: int[] = [0, 3];
  _v: int = 1;
  get v(): int {
    this.log.append('get');
    return this._v;
  }
  set v(x: int) {
    this.log.append('set');
    this._v = x;
  }
  at(): $C {
    this.log.append('at');
    return this;
  }`,
    },
    empty_array_is_true: {
      run: `
let list: int[] | null = [];
list ${op} [1];
return list;`,
    },
  };
}

export const operatorsAssignment: Area = {
  title: 'Assignment operators',
  section: 'syntax',
  features: {
    op_assignment: {
      name: 'Assignment `a = b`',
      cases: {
        targets: {
          run: `
let a: int; let list: int[] = [1, 2]; let d: Record<string, int> = {}; let o = { in: { n: 1 } }; let e: any = {};
a = 3; list[0] = 5; d['x'] = 1; d['x'] = 2; o.in.n = 7; o['in'].n = 8; this.n = 4; $C.count = 9; (a) = 6; this.v = 1; e.k = 1;
let change = () => { this.n = this.n + 1; };
change();
return [a, list, d, o, this.n, $C.count, this.log, e];`,
          members: `
  static count: int = 0;
  n: int = 0;
  log: string[] = [];
  get v(): int {
    this.log.append('get');
    return 1;
  }
  set v(x: int) {
    this.log.append('set');
  }`,
        },
        ...assignedValues,
        shares_objects: {
          run: `
let a: int[] = [1]; let b = a; let o = { n: 1 }; let p = o;
b.append(2); p.n = 5; b = [9];
return [a, b, o, this.keep(a), a];`,
          members: `
  keep(list: int[]): int {
    list[0] = 7;
    list = [];
    return list.size();
  }`,
        },
        whole_into_float: {
          run: `
let f: float = 0.5; let n: number = 1.5; let i: int = 3; let list: float[] = [0.5]; let d: { x: float } = { x: 0.5 }; let e: Record<string, float> = {}; let u: float | null = null;
f = 7; n = i; list[0] = 5; d.x = 3; e['k'] = i; this.f = 9; u = 5;
return [f / 2, n / 2, list[0]! / 2, d.x / 2, e['k']! / 2, this.f / 2, u / 2];`,
          members: '  f: number = 0.5;',
        },
        loop_parts: {
          run: `
let i: int = 9; let r: int[] = [];
for (i = 0; i < 6; i = i + 2) r.append(i);
return [i, r];`,
        },
        without_a_type: {
          run: `
let f = 0;
f = 7;
return f / 2;`,
        },
        fraction_into_int: {
          run: `
let half: float = 7.5;
let n: int = 0; let list: int[] = [0];
n = half; this.n = half; list[0] = half;
return [n, this.n, list];`,
          members: '  n: int = 0;',
          status: 'warned',
          says: 'may have a fraction',
          gives: [7, 7, [7]],
        },
        index_after_value: {
          run: `
this.list[this.t('index', 1)] = this.t('value', 9);
return [this.list, this.log];`,
          members: `${LOGGED_INT}
  list: int[] = [0, 0];`,
        },
        captured_variable: {
          run: `
let n: int = 1;
let change = () => { n = 5; };
change();
return n;`,
        },
        chained: {
          run: `
let a: int; let b: int;
a = b = 3;
return [a, b];`,
        },
        in_condition: {
          run: `
let line: int = 0; let n: int = 3;
while ((line = n) > 0) n -= 1;
return line;`,
        },
        arrow_body: {
          run: `
let f = () => (this.n = 1);
f();
return this.n;`,
          members: '  n: int = 0;',
        },
      },
    },
    op_addition_assignment: {
      name: 'Addition assignment `a += b`',
      cases: {
        ...fractional('+=', (a, b) => a + b),
        strings: {
          run: `
let s = 'a'; let d = { s: 'x' };
s += 'b'; s += \`\${1}\`; s += s; d.s += '😀';
return [s, d];`,
        },
        beyond_53_bits: {
          run: `
let n: int = 9007199254740992;
n += 1;
return n;`,
          status: 'differs',
          gives: '<int 9007199254740993>',
          doc: DOC.wide,
        },
        number_to_string: {
          run: `
let s = 'hp ';
s += 5;
return s;`,
        },
      },
    },
    op_subtraction_assignment: {
      name: 'Subtraction assignment `a -= b`',
      cases: {
        ...fractional('-=', (a, b) => a - b),
        fraction_again_and_again: {
          run: `
let cooldown: int = 3;
for (let i of range(4)) cooldown -= 0.25;
return cooldown;`,
          status: 'warned',
          says: 'may have a fraction',
          gives: 0,
        },
        beyond_53_bits: {
          run: `
let n: int = -9007199254740992;
n -= 1;
return n;`,
          status: 'differs',
          gives: '<int -9007199254740993>',
          doc: DOC.wide,
        },
      },
    },
    op_multiplication_assignment: {
      name: 'Multiplication assignment `a *= b`',
      cases: {
        ...fractional('*=', (a, b) => a * b),
        beyond_53_bits: {
          run: `
let n: int = 94906267;
n *= n;
return n;`,
          status: 'differs',
          gives: '<int 9007199515875289>',
          doc: DOC.wide,
        },
        negative_zero: {
          run: `
let n: int = 0;
n *= -1;
return n;`,
          status: 'differs',
          gives: 0,
          doc: DOC.wide,
        },
      },
    },
    op_division_assignment: {
      name: 'Division assignment `a /= b`',
      note: 'On an `int` it drops the fraction.',
      cases: {
        ...fractional('/=', divide),
        int: {
          run: `
let a: int = 7;
a /= 2;
return a;`,
          status: 'differs',
          gives: 3,
          doc: DOC.division,
        },
        by_zero: {
          run: `
let a: int = 7; let zero: int = 0;
a /= zero;
return a;`,
          status: 'fails',
          says: 'Division by zero',
          why: 'dividing an `int` by zero stops the function, where JavaScript gives `Infinity` or `NaN`',
        },
      },
    },
    op_remainder_assignment: {
      name: 'Remainder assignment `a %= b`',
      note: 'Becomes `a = fmod(a, b)` for a `float` or `number`.',
      cases: {
        ...whole('%=', (a, b) => a % b),
        by_zero: {
          run: `
let a: int = 7; let zero: int = 0;
a %= zero;
return a;`,
          status: 'fails',
          says: 'Modulo by zero',
          why: 'dividing an `int` by zero stops the function, where JavaScript gives `Infinity` or `NaN`',
        },
        negative_zero: {
          run: `
let a: int = -7;
a %= 7;
return a;`,
          status: 'differs',
          gives: 0,
          doc: DOC.wide,
        },
      },
    },
    op_exponentiation_assignment: {
      name: 'Exponentiation assignment `a **= b`',
      cases: {
        ...fractional('**=', (a, b) => a ** b),
        negative_exponent: {
          run: `
let a: float = 2; let b: int = 2;
a **= -1; b **= -1;
return [a, b];`,
          status: 'differs',
          gives: [0.5, 0],
          doc: DOC.wide,
        },
      },
    },
    op_left_shift_assignment: {
      name: 'Left shift assignment `a <<= b`',
      cases: {
        ...whole('<<=', (a, b) => a << b),
        beyond_32_bits: wide('<<=', '1', '31', 2147483648),
        count_over_31: wide('<<=', '1', '33', 8589934592),
        negative_count: {
          run: `
let a: int = 1; let n: int = -1;
a <<= n;
return a;`,
          status: 'differs',
          gives: -9223372036854776000,
          doc: DOC.wide,
        },
      },
    },
    op_right_shift_assignment: {
      name: 'Right shift assignment `a >>= b`',
      cases: {
        ...whole('>>=', (a, b) => a >> b),
        negative: { run: 'let a: int = -9;\na >>= 1;\nreturn a;' },
        beyond_32_bits: wide('>>=', '4294967295', '1', 2147483647),
        count_over_31: wide('>>=', '5', '33', 0),
        negative_count: {
          run: `
let a: int = 5; let n: int = -30;
a >>= n;
return a;`,
          status: 'differs',
          gives: 0,
          doc: DOC.wide,
        },
      },
    },
    op_unsigned_right_shift_assignment: {
      name: 'Unsigned right shift assignment `a >>>= b`',
      cases: {
        ...wholeAssignmentTraps('>>>=', (a, b) => a >>> b),
        variable: {
          run: `
let a: int = -1; let b: int = 7; let c: int = 5; let d: int = -9;
a >>>= 28; b >>>= 0; c >>>= 33; d >>>= this.two;
return [a, b, c, d, (a >>>= 1) + 1];`,
          members: '  two: int = 2;',
        },
        float_variable: { run: 'let x: number = 5.7;\nx >>>= 2;\nreturn x;' },
        in_order: {
          run: `
this.list[this.t('index', 1)]! >>>= this.t('value', 2);
return [this.list, this.log];`,
          members: `${LOGGED_INT}\n  list: int[] = [1, 12];`,
        },
        missing_key: {
          run: `
let d: { n?: int } = {};
(d as any)['n'] >>>= 1;
return d;`,
          status: 'fails',
          says: 'Invalid access',
          why: WHY.missing,
        },
      },
    },
    op_bitwise_and_assignment: {
      name: 'Bitwise AND assignment `a &= b`',
      cases: {
        ...whole('&=', (a, b) => a & b),
        negative: {
          run: 'let a: int = -1; let b: int = 7;\na &= 255; b &= ~2;\nreturn [a, b];',
        },
        beyond_32_bits: wide('&=', '8589934593', '8589934592', 8589934592),
      },
    },
    op_bitwise_or_assignment: {
      name: 'Bitwise OR assignment `a |= b`',
      cases: {
        ...whole('|=', (a, b) => a | b),
        negative: { run: 'let a: int = -8;\na |= 3;\nreturn a;' },
        beyond_32_bits: wide('|=', '4294967296', '1', 4294967297),
      },
    },
    op_bitwise_xor_assignment: {
      name: 'Bitwise XOR assignment `a ^= b`',
      cases: {
        ...whole('^=', (a, b) => a ^ b),
        negative: { run: 'let a: int = 5;\na ^= -1;\nreturn a;' },
        beyond_32_bits: wide('^=', '2147483648', '1', 2147483649),
      },
    },
    op_logical_and_assignment: {
      name: 'Logical AND assignment `a &&= b`',
      test262: ['logical-assignment-operators'],
      cases: lazy('&&='),
    },
    op_logical_or_assignment: {
      name: 'Logical OR assignment `a ||= b`',
      test262: ['logical-assignment-operators'],
      cases: lazy('||='),
    },
    op_nullish_assignment: {
      name: 'Nullish coalescing assignment `a ??= b`',
      test262: ['logical-assignment-operators'],
      cases: lazy('??='),
    },
  },
};
