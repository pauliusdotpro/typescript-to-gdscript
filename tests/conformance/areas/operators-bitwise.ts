import type { Area, Feature } from '../feature.ts';
import {
  binaryTraps,
  DOC,
  WHY,
  wholeTraps,
  type Calc,
} from './operators-traps.ts';

const traps = (op: string, calc: Calc): Feature['cases'] => ({
  ...binaryTraps(op),
  ...wholeTraps(op, calc),
  any_fraction: {
    run: `
let x: any = 6.5;
return x ${op} 2;`,
    status: 'fails',
    says: 'Invalid operands',
    why: 'a bitwise operator on a fraction stops the function when TypeScript does not know the type',
  },
});

/** Numbers that JavaScript cuts off at 32 bits. */
const wide = (values: string, gives: unknown) => ({
  run: `
let big: int = 4294967296; let max: int = 4294967295; let one: int = 1;
return ${values};`,
  status: 'differs' as const,
  gives,
  doc: DOC.wide,
});

export const operatorsBitwise: Area = {
  title: 'Bitwise operators',
  section: 'syntax',
  features: {
    op_bitwise_and: {
      name: 'Bitwise AND `a & b`',
      cases: {
        ints: {
          run: `
let a: int = 12; let b: int = 10;
return [a & b, a & b | 1, (a & 4) === 4, a & b + 1, -1 & 255, -8 & -3];`,
        },
        flags: {
          file: `
export class $C extends RefCounted {
  run(): unknown {
    let mask: int = $C.Flag.A | $C.Flag.C;
    return [(mask & $C.Flag.A) !== 0, (mask & $C.Flag.B) !== 0, mask & $C.Flag.C ? 'c' : '-', mask & ~$C.Flag.A];
  }
}
export namespace $C {
  export enum Flag { A = 1, B = 2, C = 4 }
}`,
        },
        ...traps('&', (a, b) => a & b),
        beyond_32_bits: wide(
          '[big & big, max & max, max & -1]',
          [4294967296, 4294967295, 4294967295],
        ),
      },
    },
    op_bitwise_or: {
      name: 'Bitwise OR `a | b`',
      cases: {
        ints: {
          run: `
let a: int = 12; let b: int = 3;
return [a | b, a | b & 1, (a | b) & 1, a | 0, -8 | 3];`,
        },
        ...traps('|', (a, b) => a | b),
        beyond_32_bits: wide('[max | 0, big | 1]', [4294967295, 4294967297]),
        truncate: {
          run: `
let x: float = 7.9;
return x | 0;`,
        },
      },
    },
    op_bitwise_xor: {
      name: 'Bitwise XOR `a ^ b`',
      cases: {
        ints: {
          run: `
let a: int = 12; let b: int = 10;
return [a ^ b, a ^ b ^ b, a ^ b & 6, a | b ^ 1, a ^ -1];`,
        },
        ...traps('^', (a, b) => a ^ b),
        beyond_32_bits: wide('[max ^ 0, big ^ 1]', [4294967295, 4294967297]),
      },
    },
    op_bitwise_not: {
      name: 'Bitwise NOT `~a`',
      cases: {
        ints: {
          run: `
let a: int = 5; let list: int[] = [6];
return [~a, ~~a, -~a, ~(a + 1), a & ~1, ~-1, ~0, ~list[0]!, ~this.n, this.def()];`,
          members: `
  n: int = ~7;
  def(x: int = ~this.n): int {
    return x;
  }`,
        },
        beyond_32_bits: wide('[~max, ~big]', [-4294967296, -4294967297]),
        without_a_type: {
          run: `
let n = ~5;
return n / 4;`,
        },
        float_variable: {
          run: `
let x: number = 7;
return ~x;`,
        },
        json: {
          run: `
let d = JSON.parse_string('{"n": 7}') as { n: int };
return ~d.n;`,
          js: false,
          expect: -8,
        },
        any_string: {
          run: `
let x: any = '7';
return ~x;`,
          status: 'fails',
          says: 'Invalid operands',
          why: WHY.convert,
        },
        any_null: {
          run: `
let x: any = null;
return ~x;`,
          status: 'fails',
          says: 'Invalid operands',
          why: WHY.convert,
        },
      },
    },
    op_left_shift: {
      name: 'Left shift `a << b`',
      cases: {
        ints: {
          run: `
let a: int = 3;
return [a << 2, a + 1 << 2, a << 2 + 1, -a << 1, 1 << 30, a << 0];`,
        },
        ...traps('<<', (a, b) => a << b),
        beyond_32_bits: wide(
          '[one << 31, one << 32, one << 40, max << 1]',
          [2147483648, 4294967296, 1099511627776, 8589934590],
        ),
        hash: {
          run: `
let h: int = 5381;
for (let c of [104, 101, 108, 108, 111, 33]) h = (h << 5) + h + c | 0;
return h;`,
          status: 'differs',
          gives: 6953583002586,
          doc: DOC.wide,
        },
        negative_count: {
          run: `
let a: int = 1; let n: int = -1;
return a << n;`,
          status: 'differs',
          gives: -9223372036854776000,
          doc: DOC.wide,
        },
        negative_literal: {
          run: 'return -8 << 1;',
          status: 'refused',
          by: 'godot',
          says: 'Only positive operands are supported',
        },
      },
    },
    op_right_shift: {
      name: 'Right shift `a >> b`',
      cases: {
        ints: {
          run: `
let a: int = -9;
return [a >> 1, 9 >> 1, 16 >> 2 - 1, a >> 0, a >> 31, 5 >> 10];`,
        },
        ...traps('>>', (a, b) => a >> b),
        beyond_32_bits: wide(
          '[big >> 4, max >> 1, one >> 33]',
          [268435456, 2147483647, 0],
        ),
        negative_count: {
          run: `
let a: int = 5; let n: int = -30;
return a >> n;`,
          status: 'differs',
          gives: 0,
          doc: DOC.wide,
        },
        negative_literal: {
          run: 'return -8 >> 1;',
          status: 'refused',
          by: 'godot',
          says: 'Only positive operands are supported',
        },
      },
    },
    op_unsigned_right_shift: {
      name: 'Unsigned right shift `a >>> b`',
      note: 'Becomes `(a & 0xFFFFFFFF) >> b`.',
      cases: {
        value: {
          run: `
let a: int = -1;
return a >>> 28;`,
        },
        to_unsigned: {
          run: `
let x: float = -7.9;
return x >>> 0;`,
        },
        in_condition: {
          run: `
let a: int = 8;
if (a >>> 0 > 7) return 'big';
return 'small';`,
        },
      },
    },
  },
};
