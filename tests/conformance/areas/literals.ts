import type { Area, Feature } from '../feature.ts';
import { DOC } from './operators-traps.ts';

/** A whole number written another way, in every place that can want a `float`. */
const inPlaces = (n: string): Feature['cases'] => ({
  in_places_for_a_float: {
    run: `
let a: float = ${n}; let list: float[] = [${n}, -${n}]; let f = (x: number) => x / 2; let d: Record<string, float> = { k: ${n} };
let o: { x: float; in: { y: float } } = { x: ${n}, in: { y: ${n} } }; let t: [float, string] = [${n}, 'a']; let u: float | null = ${n}; let grid: float[][] = [[${n}]];
a = ${n}; d['j'] = ${n}; o.x = ${n}; list.append(${n});
return [
  a / 2, list[0]! / 2, list[1]! / 2, list[2]! / 2, f(${n}), d['k']! / 2, d['j']! / 2, o.x / 2, o.in.y / 2, t[0] / 2, u / 2, grid[0]![0]! / 2,
  this.n / 2, this.def() / 2, this.made() / 2, $C.fixed / 2, (await this.later()) / 2, this.got / 2,
];`,
    members: `
  n: number = ${n};
  static fixed: float = ${n};
  def(x: float = ${n}): float {
    return x;
  }
  made(): float {
    return ${n};
  }
  get got(): float {
    return ${n};
  }
  async later(): Promise<float> {
    return ${n};
  }`,
    async: true,
  },
  as_int: {
    run: `
let a: int = ${n}; let list: int[] = [${n}]; let d: Dictionary<int, string> = { ${n}: 'x' };
return [a, a % 2, list, d[a], range(${n}).size(), str(a), ${n} === a, -${n}];`,
  },
});

const withoutType = (n: string): Feature['cases'] => ({
  without_a_type: {
    run: `
let a = ${n};
return a / 2;`,
  },
});

export const literalsNumbers: Area = {
  title: 'Numbers and constants',
  section: 'syntax',
  features: {
    op_lit_decimal: {
      name: 'Decimal numbers `10`, `0.5`',
      cases: {
        forms: {
          run: 'return [0, 7, 1.5, .5, 5., 0.25, 100, -3, 9007199254740991];',
        },
        fraction_is_float: {
          run: `
let a = 7.0; let b = .5; let c = 5.;
a = 3;
return [a / 2, b / 2, c / 2, 1.0 / 4];`,
        },
        beyond_53_bits: {
          run: `
let a: int = 9007199254740993;
return a - 9007199254740992;`,
          status: 'differs',
          gives: 1,
          doc: DOC.wide,
        },
        all_digits: {
          run: `
return [
  0.1 + 0.2 === 0.30000000000000004, 3.141592653589793, 0.1234567890123456, 1.7976931348623157e308,
  123456789.12345678, 4.35, 0.00001234, 5.0e-10, 2.675 * 100, 1.1 * 1.1,
];`,
        },
        digits_after_zeros: {
          run: `
let x: float = 0.000001234567890123;
return x * 1e6;`,
        },
        beyond_64_bits: {
          run: 'return [18446744073709551616, 1 / 18446744073709551616];',
        },
        ...inPlaces('7'),
        ...withoutType('7'),
      },
    },
    op_lit_exponent: {
      name: 'Exponents `1e3`',
      cases: {
        forms: { run: 'return [1e3, 1E3, 1.5e-2, 2e+2, 1e21, 1e-300, 1e308];' },
        is_a_float: {
          run: `
let n = 1e3;
return [n / 16, 1e1 / 4];`,
        },
        very_small: {
          run: 'return [5e-324 > 0, 1e-310 > 0, 1e-307 > 0];',
          status: 'differs',
          gives: [false, false, true],
          doc: 'caveats: Other number arithmetic',
        },
        too_big: { run: 'return [1e400, -1e400];' },
        ...inPlaces('5e0'),
      },
    },
    op_lit_hex: {
      name: 'Hexadecimal numbers `0xff`',
      cases: {
        forms: {
          run: 'return [0xff, 0XFF, 0xDeadBeef, 0x0, -0x10, +0x1f, 0xff & 0x0f];',
        },
        beyond_64_bits: { run: 'return 0xffffffffffffffff > 0;' },
        ...inPlaces('0x7'),
        ...withoutType('0x7'),
        beyond_32_bits: { run: 'return [0xffffffff, 0x1fffffffffffff];' },
      },
    },
    op_lit_octal: {
      name: 'Octal numbers `0o17`',
      cases: {
        forms: { run: 'return [0o17, 0O7, 0o0, -0o10, 0o7_7];' },
        ...inPlaces('0o7'),
        ...withoutType('0o7'),
        beyond_64_bits: { run: 'return 0o2000000000000000000000;' },
      },
    },
    op_lit_binary: {
      name: 'Binary numbers `0b101`',
      cases: {
        forms: {
          run: 'return [0b1010, 0B11, 0b0, -0b10, 0b1111_0000, 0b101 | 0b010];',
        },
        ...inPlaces('0b111'),
        ...withoutType('0b111'),
      },
    },
    op_lit_separator: {
      name: 'Numeric separators `1_000`',
      test262: ['numeric-separator-literal'],
      cases: {
        forms: {
          run: 'return [1_000_000, 1_000.5, 0.000_1, 1_0e1_0, 0xff_ff, 0b1_1, 0o1_7];',
        },
        beyond_64_bits: { run: 'return 18_446_744_073_709_551_616;' },
        ...inPlaces('1_1'),
        ...withoutType('1_1'),
      },
    },
    op_lit_bigint: {
      name: 'BigInt `10n`',
      note: 'An `int` has 64 bits.',
      test262: ['BigInt'],
      cases: {
        literal: {
          run: `
let x = 10n;
return x === 10n;`,
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: BigIntLiteral',
        },
        arithmetic: {
          run: 'return 2n ** 64n > 0xffn;',
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: BigIntLiteral',
        },
      },
    },
    op_lit_boolean: {
      name: '`true` and `false`',
      cases: {
        places: {
          run: `
let list = [true, false]; let d = { on: true };
return [list, d, this.on, this.f(), !true, true === list[0], true ? 1 : 2];`,
          members: `
  on: boolean = false;
  f(x: bool = true): boolean {
    return x;
  }`,
        },
        any_text_and_json: {
          run: `
let any: any = true; let d = JSON.parse_string('{"on": true, "off": false}') as { on: bool; off: bool }; let k: { true: int } = { true: 1 };
return [any === true, any ? 1 : 2, d.on === true, d.off === false, !d.off, \`\${true} \${d.off}\`, k.true, k['true']];`,
          js: false,
          expect: [true, 1, true, true, true, 'true false', 1, 1],
        },
      },
    },
    op_lit_null: {
      name: '`null`',
      cases: {
        places: {
          run: `
let a: int | null = null; let list: (int | null)[] = [null, 1]; let d = { x: null as int | null };
let before = a === null; a = 0;
return [before, a === null, list, d, this.o, this.f(), this.f(null), null === null];`,
          members: `
  o: RefCounted | null = null;
  f(x: string | null = 'default'): string | null {
    return x;
  }`,
        },
        value_type_reset: {
          run: `
this.n = 5; this.s = 'x';
let set = [this.n, this.s];
this.n = null; this.s = null;
return [set, this.n, this.s];`,
          members: '  n: int | null = null;\n  s: string | null = null;',
        },
        any_and_json: {
          run: `
let d = JSON.parse_string('{"a": null}') as { a: int | null }; let x: any = null; let r: any[] = [null];
return [d.a === null, 'a' in d, x === null, x == false, r[0] === null, r.has(null)];`,
          js: false,
          expect: [true, true, true, false, true, true],
        },
        in_a_typed_place: {
          run: `
let n: int = null as any;
return n;`,
          status: 'refused',
          by: 'godot',
          says: 'Cannot assign a value of type "null"',
        },
        any_in_a_typed_place: {
          run: `
let none: any = null; let n: int = none;
return n;`,
          status: 'fails',
          says: 'Trying to assign value of type',
          why: '`null` in an `any` stops the function when it goes into a variable of a type without `null`',
        },
      },
    },
    op_lit_undefined: {
      name: '`undefined`',
      note: 'Use `null`.',
      cases: {
        value: {
          run: `
let x: any = undefined;
return x;`,
          status: 'refused',
          by: 'converter',
          says: '`undefined` is restricted',
        },
        comparison: {
          run: 'return this.x === undefined;',
          members: '  x?: int;',
          status: 'refused',
          by: 'converter',
          says: '`undefined` is restricted',
        },
      },
    },
  },
};
