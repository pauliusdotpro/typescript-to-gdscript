import type { FeatureCase } from '../feature.ts';

/**
 * What goes wrong with one operator of a family goes wrong with the others, so
 * each of them gets these cases.
 */
type Cases = Record<string, FeatureCase>;

export const WHY = {
  negativeZero: 'an `int` has no `-0`',
  negativeCount: 'a shift by a negative count gives another number',
  types: 'comparing values of different types stops the function',
  convert:
    'a string, a boolean or `null` in a calculation stops the function when TypeScript does not know the type',
  missing:
    'a missing key gives `null`, and calculating with it stops the function',
  text: 'text of a number, `null` or object differs',
  emoji: 'emoji count as one character',
  receiver: 'arguments run before the object they are passed to',
} as const;

export const DOC = {
  order: 'caveats: Order of evaluation',
  wide: 'caveats: Other number arithmetic',
  division: 'caveats: Integer division',
  truthy: 'SYNTAX: Silent traps',
} as const;

/** The operator as Godot has it, for two whole numbers. */
export type Calc = (a: number, b: number) => number;

const withFloats = (op: string, calc: Calc) =>
  op.startsWith('/') ? 7 / 2 : calc(7, 2);

/** Everywhere an expression can stand, with an operator between two `int`. */
const places = (op: string) => `
export class $C extends RefCounted {
  static fixed: int = 12 ${op} 2;
  static of(n: int): int {
    return n ${op} 2;
  }
  two: int = 2;
  field: int = 12 ${op} 2;
  later(n: int = 12 ${op} 2): int {
    return n;
  }
  get got(): int {
    return this.field ${op} this.two;
  }
  set got(v: int) {
    this.field = v ${op} 2;
  }
  async wait(n: int): Promise<int> {
    return n;
  }
  async run() {
    let f = (n: int) => n ${op} this.two;
    let list: int[] = [12 ${op} 2]; let d: Record<string, int> = { k: 12 ${op} 2 };
    let before = this.field;
    this.got = 24;
    let after = [this.field, this.got];
    let r: int[] = [];
    if ((12 ${op} 2) >= 0) r.append(12 ${op} 2);
    for (let i: int = 0; i < (3 ${op} 1); i++) r.append(i);
    return [
      f(12), list, d, before, after, this.later(), $C.fixed, $C.of(12), new $C.Child().run_it(8),
      (await this.wait(12)) ${op} 2, str(12 ${op} 2), r,
    ];
  }
}
export namespace $C {
  export class Child extends $C {
    run_it(n: int): int {
      return super.later(n) ${op} this.two;
    }
  }
}
`;

export const LOGGED_INT = `
  log: string[] = [];
  t(n: string, v: int): int {
    this.log.append(n);
    return v;
  }`;

/** An `any` that is no number: JavaScript converts it. */
const converted = (use: (value: string) => string, op: string): Cases =>
  Object.fromEntries(
    Object.entries({
      any_string: "'6'",
      any_boolean: 'true',
      any_null: 'null',
    }).map(([name, value]): [string, FeatureCase] => [
      name,
      {
        run: use(value),
        status: 'fails',
        // In Godot `text % x` fills in the text.
        says:
          op.startsWith('%') && name === 'any_string'
            ? 'not all arguments converted'
            : 'Invalid operands',
        why: WHY.convert,
      },
    ]),
  );

/** The cases of `a + b`, `a & b` and the like. */
export function binaryTraps(op: string): Cases {
  return {
    places: {
      file: places(op),
      // `str(12 / 2)`: a division gives a float, and `str` is Godot's.
      ...(op === '/' && {
        status: 'differs',
        gives: [
          6,
          [6],
          { k: 6 },
          6,
          [12, 6],
          6,
          6,
          6,
          4,
          6,
          '6.0',
          [6, 0, 1, 2],
        ],
        doc: DOC.division,
      }),
    },
    operands_run_in_order: {
      run: `
let r = this.t('a', 12) ${op} this.t('b', 2);
return [r, this.log];`,
      members: LOGGED_INT,
    },
    right_side_changes_the_left: {
      run: `return this.n ${op} this.bump();`,
      members: `
  n: int = 7;
  bump(): int {
    this.n = 20;
    return 2;
  }`,
    },
    ...converted((value) => `let x: any = ${value};\nreturn x ${op} 2;`, op),
    missing_key: {
      run: `
let d: Record<string, int> = {};
return d['a']! ${op} 2;`,
      status: 'fails',
      says: 'Invalid operands',
      why: WHY.missing,
    },
    result_without_a_type: {
      run: `
let n = 7 ${op} 2;
return n / 100;`,
    },
  };
}

/** Only for operators that take fractions. */
export function fractionTraps(op: string, calc: Calc): Cases {
  return {
    floats: {
      run: `
let a: float = 7; let b: number = 2.5; let i: int = 3; let r: float = i ${op} 1;
let zero: float = 0; let nan = zero / zero;
return [a ${op} b, a ${op} i, i ${op} b, r / 2, (a ${op} 1) / 4, nan ${op} 1, 1 / zero ${op} 1, (-a) ${op} 2];`,
    },
    fraction_into_int: {
      run: `
let b: float = 2.5;
let n: int = 13 ${op} b; this.n = 13 ${op} b;
return [n, this.n];`,
      members: '  n: int = 0;',
      status: 'warned',
      gives: Array(2).fill(Math.trunc(calc(13, 2.5))),
      says: 'may have a fraction',
    },
    json: {
      run: `
let d = JSON.parse_string('{"a": 7, "b": 2}') as { a: int; b: int };
return d.a ${op} d.b;`,
      js: false,
      expect: withFloats(op, calc),
    },
  };
}

/** Only for operators that Godot has for whole numbers. */
export function wholeTraps(op: string, calc: Calc): Cases {
  return {
    float_variable: {
      run: `
let x: number = 6;
return x ${op} 2;`,
    },
    json: {
      run: `
let d = JSON.parse_string('{"a": 7}') as { a: int };
return d.a ${op} 2;`,
      js: false,
      expect: calc(7, 2),
    },
  };
}

/** The cases of every assignment operator. */
export function assignmentTraps(op: string): Cases {
  return {
    targets: {
      file: `
export class $C extends RefCounted {
  static count: int = 12;
  n: int = 12;
  log: string[] = [];
  _v: int = 12;
  get v(): int {
    this.log.append('get');
    return this._v;
  }
  set v(x: int) {
    this.log.append('set');
    this._v = x;
  }
  static up(): void {
    this.count ${op} 2;
  }
  async wait(): Promise<int> {
    return 2;
  }
  async run() {
    let a: int = 12; let list: int[] = [1, 12]; let d = { n: 12, in: { n: 12 } }; let e: Dictionary<string, int> = { k: 12 }; let any: any = { n: 12 };
    a ${op} 2; list[1]! ${op} 2; d.n ${op} 2; d['n'] ${op} 1 + 1; d.in.n ${op} 2; e['k']! ${op} 2; any.n ${op} 2; (a) ${op} 1;
    this.v ${op} 2; $C.count ${op} 2; $C.up();
    let change = () => { this.n ${op} 2; };
    change();
    let child = new $C.Child(); child.change();
    let waited: int = 12;
    waited ${op} await this.wait();
    return [a, list, d, e, any, this._v, $C.count, this.n, child.n, waited, this.log];
  }
}
export namespace $C {
  export class Child extends $C {
    change(): void {
      this.n ${op} 2;
    }
  }
}
`,
    },
    target_runs_once: {
      run: `
this.at().list[this.t('index', 1)]! ${op} 2;
return [this.list, this.log];`,
      members: `${LOGGED_INT}
  list: int[] = [1, 12];
  at(): $C {
    this.log.append('at');
    return this;
  }`,
    },
    index_after_value: {
      run: `
this.list[this.t('index', 1)]! ${op} this.t('value', 2);
return [this.list, this.log];`,
      members: `${LOGGED_INT}
  list: int[] = [1, 12];`,
    },
    right_side_changes_the_target: {
      run: `
this.n ${op} this.bump();
return this.n;`,
      members: `
  n: int = 7;
  bump(): int {
    this.n = 20;
    return 2;
  }`,
      // The int it is stored in drops the fraction.
      ...(op === '/=' && { status: 'differs', gives: 3, doc: DOC.division }),
    },
    captured_variable: {
      run: `
let n: int = 12;
let change = () => { n ${op} 2; };
change();
return n;`,
    },
    without_a_type: {
      run: `
let n = 7;
n ${op} 2;
return n / 100;`,
    },
    missing_key: {
      run: `
let d: Record<string, int> = {};
d['a']! ${op} 2;
return d;`,
      status: 'fails',
      says: 'Invalid access',
      why: WHY.missing,
    },
    ...converted(
      (value) => `let x: any = ${value};\nx ${op} 2;\nreturn x;`,
      op,
    ),
    value: {
      run: `
let n: int = 12;
return [(n ${op} 2), n];`,
    },
  };
}

/** Only for assignment operators that take fractions. */
export function fractionAssignmentTraps(op: string, calc: Calc): Cases {
  return {
    floats: {
      run: `
let a: float = 7; let i: int = 3; let zero: float = 0; let nan = zero / zero; let inf = 1 / zero; let list: float[] = [7]; let d: Record<string, float> = { k: 7 };
a ${op} 2.5; nan ${op} 1; inf ${op} 2; list[0]! ${op} 0.5; d['k']! ${op} 0.5; this.f ${op} 2; this.f ${op} i;
return [a, nan, inf, list, d, this.f / 2];`,
      members: '  f: number = 9;',
    },
    fraction_into_int: {
      run: `
let hp: int = 13; let list: int[] = [13];
hp ${op} 2.5; this.n ${op} 2.5; list[0]! ${op} 2.5;
return [hp, this.n, list];`,
      members: '  n: int = 13;',
      status: 'warned',
      gives: [
        Math.trunc(calc(13, 2.5)),
        Math.trunc(calc(13, 2.5)),
        [Math.trunc(calc(13, 2.5))],
      ],
      says: 'may have a fraction',
    },
    json: {
      run: `
let d = JSON.parse_string('{"a": 7}') as { a: int };
d.a ${op} 2;
return d.a;`,
      js: false,
      expect: withFloats(op, calc),
      ...(op === '/=' && { status: 'differs', gives: 3, doc: DOC.division }),
    },
  };
}

/** Only for assignment operators that Godot has for whole numbers. */
export function wholeAssignmentTraps(op: string, calc: Calc): Cases {
  return {
    float_variable: {
      run: `
let x: number = 5.7;
x ${op} 2;
return x;`,
    },
    json: {
      run: `
let d = JSON.parse_string('{"a": 7}') as { a: int };
d.a ${op} 2;
return d.a;`,
      js: false,
      expect: calc(7, 2),
    },
  };
}
