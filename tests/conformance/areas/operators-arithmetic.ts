import type { Area, Feature, FeatureCase } from '../feature.ts';
import {
  assignmentTraps,
  binaryTraps,
  DOC,
  fractionTraps,
  WHY,
  wholeTraps,
} from './operators-traps.ts';

/** `/` between whole numbers, as Godot does it. */
const divide = (a: number, b: number) =>
  Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b;

/** `++` and `--`. */
function step(op: '++' | '--'): Feature['cases'] {
  const by = op === '++' ? 1 : -1;
  const traps = assignmentTraps(op === '++' ? '+=' : '-=');
  return {
    statement: {
      run: `
let i: int = 5; let f: float = 0.5;
i${op}; ${op}i; (i${op}); f${op};
return [i, f];`,
    },
    loop_step: {
      run: `
let r: int[] = [];
for (let i: int = 3; i > 0 && i < 6; i${op}) r.append(i);
for (let i: int = 3; i > 0 && i < 6; ${op}i) r.append(i);
return r;`,
    },
    targets: {
      file: traps['targets']!.file!.replaceAll(/(\S+) [+-]= 2/g, `$1${op}`)
        .replaceAll(/ [+-]= (1 \+ 1|1)\b/g, op)
        .replaceAll(
          /waited [+-]= await this\.wait\(\)/g,
          `waited${op}; await this.wait()`,
        ),
    },
    target_runs_once: {
      ...traps['target_runs_once'],
      run: traps['target_runs_once']!.run!.replace(/ [+-]= 2/, op),
    },
    floats: {
      run: `
let n: number = 3; let list: float[] = [1.5]; let d: Record<string, float> = { k: 2 }; let zero: float = 0; let nan = zero / zero;
n${op}; list[0]!${op}; d['k']!${op}; nan${op}; this.f${op};
return [n / 5, list, d['k']! / 2, nan, this.f / 2];`,
      members: '  f: number = 6;',
    },
    json: {
      run: `
let d = JSON.parse_string('{"n": 2}') as { n: int };
d.n${op};
return d.n;`,
      js: false,
      expect: 2 + by,
    },
    captured_variable: {
      run: `
let n: int = 12;
let change = () => { n${op}; };
change();
return n;`,
    },
    beyond_53_bits: {
      run: `
let n: int = ${op === '++' ? '' : '-'}9007199254740992;
n${op};
return n;`,
      status: 'differs',
      gives: `<int ${op === '++' ? '' : '-'}9007199254740993>`,
      doc: DOC.wide,
    },
    without_a_type: {
      run: `
let n = 6;
n${op};
return n / 2;`,
    },
    missing_key: {
      run: `
let d: Record<string, int> = {};
d['a']!${op};
return d;`,
      status: 'fails',
      says: 'Invalid access',
      why: WHY.missing,
    },
    any_string: {
      run: `
let x: any = '6';
x${op};
return x;`,
      status: 'fails',
      says: 'Invalid operands',
      why: WHY.convert,
    },
    postfix_value: {
      run: `
let i: int = 0;
let j: int = i${op};
return [i, j];`,
    },
    prefix_value: {
      run: `
let i: int = 0;
return ${op}i + 1;`,
    },
    index_value: {
      run: `
let i: int = 1; let list: int[] = [0, 0];
list[i${op}] = 5;
return [i, list];`,
    },
    arrow_body: {
      run: `
let f = () => this.n${op};
f(); f();
return this.n;`,
      members: '  n: int = 0;',
    },
    loop_condition: {
      run: `
let n: int = ${-3 * by}; let r: int[] = [];
while (n${op}) r.append(n);
return r;`,
    },
  };
}

/** `+a` and `-a`. */
const sign = (op: '+' | '-'): Feature['cases'] => ({
  numbers: {
    run: `
let a: int = 5; let b: float = 0.5;
return [${op}a, ${op}b, - ${op}a, ${op}(-a), a - ${op}a, ${op}(a + 1), ${op}a * 2, ${op}this.n, ${op}[3][0]!, ${op}0x1f, ${op}0b11, ${op}0o17];`,
    members: '  n: int = 4;',
  },
  floats: {
    run: `
let zero: float = 0; let n: number = 3; let list: float[] = [${op}3];
return [${op}zero, 1 / ${op}zero, ${op}(zero / zero), ${op}n / 2, list[0]! / 2, this.f / 2, this.half(${op}7)];`,
    members: `
  f: float = ${op}5;
  half(x: float = ${op}1): float {
    return x / 2;
  }`,
  },
  json: {
    run: `
let d = JSON.parse_string('{"n": 2}') as { n: int };
return ${op}d.n;`,
    js: false,
    expect: op === '-' ? -2 : 2,
  },
  ...Object.fromEntries(
    Object.entries({
      string: "'42'",
      boolean: 'bool(1)',
      null: 'null as any',
    }).map(([name, value]) => [
      name,
      {
        run: `let x = ${value};\nreturn ${op}x;`,
        ...(name === 'null'
          ? { status: 'fails', says: `unary${op}`, why: WHY.convert }
          : {
              status: 'refused',
              by: 'converter',
              says: `\`${op}\` makes no number of a`,
            }),
      } satisfies FeatureCase,
    ]),
  ),
});

export const operatorsArithmetic: Area = {
  title: 'Arithmetic operators',
  section: 'syntax',
  features: {
    op_addition: {
      name: 'Addition `a + b`',
      note: 'Write `str(n)` or a template to join a number to a string.',
      cases: {
        numbers: {
          run: `
let a: int = 7; let b: float = 0.5;
return [a + b, a + 1 + 2, b + b, a + -b, -a + a, 0.1 + 0.2];`,
        },
        strings: {
          run: `
let s = 'ab'; let t = ''; let x: any = 'q';
return [s + 'cd', 'x' + s + t + 'y', t + t, x + s, '😀' + s];`,
        },
        ...binaryTraps('+'),
        ...fractionTraps('+', (a, b) => a + b),
        string_and_number: {
          run: "return 'x' + 1;",
        },
        number_to_unknown_string: {
          run: "return this.label('hp ', 5);",
          members: `
  label(text: any, n: any) {
    return text + n;
  }`,
          status: 'fails',
          says: 'Invalid operands',
          why: WHY.convert,
        },
        arrays: {
          run: `
let a: any = [1]; let b: any = [2];
return a + b;`,
          gives: [1, 2],
          status: 'differs',
          doc: 'javascript-names: Arrays',
        },
        beyond_53_bits: {
          run: `
let a: int = 9007199254740992;
return a + 1;`,
          status: 'differs',
          gives: '<int 9007199254740993>',
          doc: DOC.wide,
        },
      },
    },
    op_subtraction: {
      name: 'Subtraction `a - b`',
      cases: {
        numbers: {
          run: `
let a: int = 7; let b: float = 0.5;
return [a - b, a - 1 - 2, a - (1 - 2), a - -b, -a - a, 0.3 - 0.1, 0 - a + a];`,
        },
        ...binaryTraps('-'),
        ...fractionTraps('-', (a, b) => a - b),
        beyond_53_bits: {
          run: `
let a: int = -9007199254740992;
return a - 1;`,
          status: 'differs',
          gives: '<int -9007199254740993>',
          doc: DOC.wide,
        },
      },
    },
    op_multiplication: {
      name: 'Multiplication `a * b`',
      cases: {
        numbers: {
          run: `
let a: int = 7; let b: float = 0.5; let big: float = 1e200;
return [a * b, a * 2 * 3, a * -b, a + 2 * 3, (a + 2) * 3, a * 0, big * big, -big * big];`,
        },
        ...binaryTraps('*'),
        ...fractionTraps('*', (a, b) => a * b),
        beyond_53_bits: {
          run: `
let a: int = 94906267;
return a * a;`,
          status: 'differs',
          gives: '<int 9007199515875289>',
          doc: DOC.wide,
        },
        beyond_64_bits: {
          run: `
let a: int = 4294967296;
return a * a > 0;`,
          status: 'differs',
          gives: false,
          doc: DOC.wide,
        },
        negative_zero: {
          run: `
let a: int = 0;
return a * -1;`,
          status: 'differs',
          gives: 0,
          doc: DOC.wide,
        },
      },
    },
    op_division: {
      name: 'Division `a / b`',
      note: 'Straight into an `int` it drops the fraction. `gd.ops.div(a, b)` is GDScript’s own division.',
      cases: {
        numbers: {
          run: `
let a: float = 7; let b: number = 2;
return [a / b, a / b / 2, a / (b / 2), 1 / b, 7.0 / 2, this.half(3), -a / b];`,
          members: `
  half(x: float): float {
    return x / 2;
  }`,
        },
        ints: {
          run: `
let a: int = 7; let b: int = 2;
return [a / b, -a / b, 7 / 2];`,
        },
        ints_into_float: {
          run: `
let done: int = 1; let total: int = 4;
let part: float = done / total;
return [part * 100, this.percent(done / total)];`,
          members: `
  percent(x: float): float {
    return x * 100;
  }`,
        },
        unannotated: {
          run: `
let a = 7; const b = 7;
return [a / 2, b / 2, this.speed / 4, this.half(), this.width() / 2, ((x = 9) => x / 2)()];`,
          members: `
  speed = 10;
  half(x = 5) {
    return x / 2;
  }
  width() {
    return 5;
  }`,
        },
        ...binaryTraps('/'),
        ...fractionTraps('/', divide),
        float_by_zero: {
          run: `
let a: float = 1; let zero: float = 0;
return [a / zero, -a / zero, zero / zero];`,
        },
        int_by_zero: {
          run: `
let a: int = 1; let zero: int = 0;
return a / zero;`,
        },
        scaled_into_an_int: {
          run: `
let hp: int = 40; let max: int = 100;
const percent: int = hp / max * 100;
const said: int = int(hp / max) * 100, exact: int = float(hp) / max * 100;
return [percent, said, exact];`,
          status: 'warned',
          says: 'is dropped before the rest is computed',
          gives: [0, 0, 40],
        },
      },
    },
    op_remainder: {
      name: 'Remainder `a % b`',
      note: 'Becomes `fmod(a, b)` for a `float` or `number`.',
      cases: {
        numbers: {
          run: `
let a: int = 7;
return [a % 3, -a % 3, a % -3, -a % -3, 2 + a % 4 * 2, (a + 1) % 2, 3 % a];`,
        },
        ...binaryTraps('%'),
        ...wholeTraps('%', (a, b) => a % b),
        fraction: {
          run: `
let a: any = 5.5;
return a % 2;`,
          status: 'fails',
          says: 'Invalid operands',
          why: '`%` on a fraction stops the function when TypeScript does not know the type',
        },
        by_zero: {
          run: `
let a: int = 7; let zero: int = 0;
return a % zero;`,
          status: 'fails',
          says: 'Modulo by zero',
          why: 'dividing an `int` by zero stops the function, where JavaScript gives `Infinity` or `NaN`',
        },
        negative_zero: {
          run: `
let a: int = -7;
return a % 7;`,
          status: 'differs',
          gives: 0,
          doc: DOC.wide,
        },
      },
    },
    op_exponentiation: {
      name: 'Exponentiation `a ** b`',
      note: 'Gives a `float`, unless the exponent is a written number or the result goes into an `int`.',
      test262: ['exponentiation'],
      cases: {
        numbers: {
          run: `
let a: int = 2; let b: float = 0.25;
return [a ** 3, 2 * a ** 3, (-a) ** 2, -(a ** 2), b ** 2, 4 ** 0.5, a ** 0, 0 ** 0, 2.0 ** -1];`,
        },
        right_to_left: {
          run: `
let a: int = 2;
return [a ** 3 ** 2, (a ** 3) ** 2, 2.0 ** -(1 ** 5)];`,
        },
        ...binaryTraps('**'),
        ...fractionTraps('**', (a, b) => a ** b),
        negative_exponent: {
          run: `
let a: int = 2;
return [a ** -1, 10 ** -2];`,
        },
        beyond_64_bits: {
          run: `
let a: int = 2;
return a ** 64 > 1000;`,
          status: 'differs',
          gives: false,
          doc: DOC.wide,
        },
        one_and_infinity: {
          run: `
let one: float = 1; let zero: float = 0;
return [one ** (one / zero), one ** (zero / zero), (zero / zero) ** 0];`,
          status: 'differs',
          gives: [1, 1, 1],
          doc: 'caveats: Other number arithmetic',
        },
      },
    },
    op_unary_plus: {
      name: 'Unary plus `+a`',
      note: 'It converts nothing. Use `float(x)`, which gives 0 for text it can’t read.',
      cases: sign('+'),
    },
    op_unary_minus: {
      name: 'Unary minus `-a`',
      cases: {
        ...sign('-'),
        negative_zero: {
          run: `
let zero: int = 0; let f: float = -0;
return [-zero, f];`,
          status: 'differs',
          gives: [0, '<-0>'],
          doc: DOC.wide,
        },
      },
    },
    op_increment: {
      name: 'Increment `x++`, `++x`',
      note: 'As a value it takes a line of its own in the `.gd`.',
      cases: step('++'),
    },
    op_decrement: {
      name: 'Decrement `x--`, `--x`',
      note: 'As a value it takes a line of its own in the `.gd`.',
      cases: step('--'),
    },
  },
};
