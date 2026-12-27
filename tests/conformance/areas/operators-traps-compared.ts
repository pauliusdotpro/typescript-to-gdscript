import type { FeatureCase } from '../feature.ts';
import { DOC, LOGGED_INT, WHY } from './operators-traps.ts';

type Cases = Record<string, FeatureCase>;

const COMPARED = `
let zero: float = 0; let nan = zero / zero; let i: int = 2; let f: float = 2;`;

/** Everywhere a comparison can stand. */
const comparedPlaces = (op: string) => `
export class $C extends RefCounted {
  static fixed: bool = 1 ${op} int('2');
  static of(n: int): bool {
    return n ${op} 2;
  }
  n: int = 2;
  field: bool = 2 ${op} int('2');
  later(b: bool = 3 ${op} int('2')): bool {
    return b;
  }
  count(): int {
    return this.n;
  }
  get got(): bool {
    return this.n ${op} 2;
  }
  async wait(n: int): Promise<int> {
    return n;
  }
  async run() {
    let f = (n: int) => n ${op} this.n; let list: int[] = [1, 2, 3]; let d: Record<string, int> = { k: 2 };
    let r: int[] = [];
    for (let x of list) if (x ${op} 2) r.append(x);
    let i: int = 0;
    while (i ${op} 2 && i < 5) i += 1;
    return [
      f(1), f(2), f(3), d['k']! ${op} 2, this.field, this.later(), this.got, $C.fixed, $C.of(3), r, i,
      (await this.wait(1)) ${op} 2, !(1 ${op} i), i ${op} 2 ? 'yes' : 'no', new $C.Child().run_it(),
    ];
  }
}
export namespace $C {
  export class Child extends $C {
    run_it(): bool {
      return this.n + 1 ${op} super.count();
    }
  }
}
`;

/** The cases of `==`, `!=`, `===` and `!==`. */
export function equalityTraps(op: string): Cases {
  /** What the operator gives for two values that Godot finds equal, or not. */
  const says = (equal: boolean) => equal === op.startsWith('=');
  const strict = op.length === 3;
  const stops = (run: string, more: FeatureCase = {}): FeatureCase => ({
    run,
    status: 'fails',
    says: 'Invalid operands',
    why: WHY.types,
    ...more,
  });
  /** `===` takes every value, `==` would have to convert. */
  const mixed = (run: string) => (strict ? { run } : stops(run));
  return {
    values: {
      run: `
let a: int = 1; let s = 'a'; let yes = bool(1); let e: any = 'x';
return [a ${op} 1, a ${op} 2, s ${op} 'a', s ${op} 'A', '' ${op} s, s + 'b' ${op} 'ab', yes ${op} true, e ${op} 'x', '😀' ${op} '\\u{1F600}'];`,
    },
    numbers: {
      run: `${COMPARED}
return [i ${op} f, f ${op} 2, i ${op} 2.5, nan ${op} nan, nan ${op} 0, zero ${op} -zero, 0.1 + 0.2 ${op} 0.3, 1 / zero ${op} 1 / zero];`,
    },
    places: { file: comparedPlaces(op) },
    null: {
      run: `
let o: RefCounted | null = this.o; let values: any[] = [0, '', false, null, [], this];
let r = [o ${op} null, this ${op} null, null ${op} o];
for (let x of values) r.append(x ${op} null);
return r;`,
      members: '  o: RefCounted | null = null;',
    },
    objects: {
      run: `
let a = new RefCounted(); let b = new RefCounted(); let c = a; let x: any = a;
return [a ${op} b, a ${op} c, this ${op} this, x ${op} c, a ${op} this];`,
    },
    functions: {
      run: `
let f = () => 1; let g = f; let h = () => 1;
return [f ${op} g, f ${op} h, f ${op} f];`,
    },
    json: {
      run: `
let d = JSON.parse_string('{"n": 2, "s": "a", "none": null}') as { n: int; s: string; none: int | null };
let i: int = 2;
return [d.n ${op} 2, d.n ${op} i, d.s ${op} 'a', d.none ${op} null];`,
      js: false,
      expect: [says(true), says(true), says(true), says(true)],
    },
    arrays: {
      status: 'refused',
      by: 'converter',
      says: 'whether both are the very same array or dictionary',
      run: `
let a: int[] = [1, 2]; let b: int[] = [1, 2]; let c = a; let d: any = [[1]]; let e: any = [[1]];
return [a ${op} b, a ${op} c, d ${op} e];`,
    },
    plain_objects: {
      status: 'refused',
      by: 'converter',
      says: 'whether both are the very same array or dictionary',
      run: `
let a = { x: 1 }; let b = { x: 1 }; let c = a;
return [a ${op} b, a ${op} c];`,
    },
    beyond_53_bits: {
      run: `
let a: int = 9007199254740993;
return a ${op} 9007199254740992;`,
      status: 'differs',
      gives: says(false),
      doc: DOC.wide,
    },
    missing_key: strict
      ? {
          run: `
let d: Record<string, int> = {}; let o: { x?: int } = {};
return [(d['a'] as int | null | undefined) ${op} null, o.x ${op} null];`,
          status: 'refused',
          by: 'converter',
          says: 'may be `undefined`, which is `null` in GDScript',
        }
      : {
          run: `
let o: { x?: int } = {};
return [o.x ${op} null, this.opt ${op} null];`,
          members: '  opt?: int;',
        },
    number_and_string: mixed(`let a: any = 1;\nreturn a ${op} '1';`),
    number_and_boolean: mixed(`let a: any = 1;\nreturn a ${op} true;`),
    unknown_types: mixed(
      `let a: unknown = 5; let b: unknown = 'x';\nreturn a ${op} b;`,
    ),
    union: {
      run: `let id: int | string = this.id();\nreturn [id ${op} 'none', id ${op} 5, 5 ${op} id, 5.5 ${op} id];`,
      members: '  id(): int | string {\n    return 5;\n  }',
    },
    array_and_string: mixed(`let a: any = [1];\nreturn a ${op} 'x';`),
    undefined: {
      run: `
let x: any = null;
return x ${op} undefined;`,
      status: 'refused',
      by: 'converter',
      says: '`undefined` is restricted',
    },
  };
}

/** The cases of `<`, `>`, `<=` and `>=`. */
export function relationTraps(
  op: string,
  compare: (a: number, b: number) => boolean,
): Cases {
  const stops = (run: string): FeatureCase => ({
    run,
    status: 'fails',
    says: 'Invalid operands',
    why: WHY.types,
  });
  return {
    numbers: {
      run: `${COMPARED}
return [i ${op} f, i ${op} 2.5, i ${op} 1, -1 ${op} -2, nan ${op} 1, 1 ${op} nan, nan ${op} nan, zero ${op} -zero, 1 / zero ${op} 1e300, -1 / zero ${op} 1];`,
    },
    strings: {
      run: `
let s = 'a'; let x: any = 'a';
return [s ${op} 'b', s ${op} 'a', s ${op} 'B', '10' ${op} '9', s ${op} 'ab', '' ${op} s, 'é' ${op} 'z', x ${op} 'b'];`,
    },
    places: { file: comparedPlaces(op) },
    order: {
      run: `
let r = [this.t('a', 1) ${op} this.t('b', 2), this.t('c', 2) ${op} this.t('d', 2)];
return [r, this.log];`,
      members: LOGGED_INT,
    },
    booleans: {
      run: `
let no = bool(0); let yes = bool(1);
return [no ${op} yes, yes ${op} no, yes ${op} yes];`,
    },
    json: {
      run: `
let d = JSON.parse_string('{"n": 2}') as { n: int };
return [d.n ${op} 2, d.n ${op} 1, d.n ${op} 3];`,
      js: false,
      expect: [compare(2, 2), compare(2, 1), compare(2, 3)],
    },
    emoji: {
      run: `
let s = '😀';
return s ${op} '\\uff5e';`,
      status: 'differs',
      gives: compare(2, 1),
      doc: 'javascript-names: Strings',
    },
    arrays: {
      run: `
let a: any = [10]; let b: any = [9];
return a ${op} b;`,
      status: 'differs',
      gives: compare(10, 9),
      doc: 'javascript-names: Arrays',
    },
    beyond_53_bits: {
      run: `
let a: int = 9007199254740993; let b: int = 9007199254740992;
return [a ${op} b, b ${op} a];`,
      status: 'differs',
      gives: [compare(2, 1), compare(1, 2)],
      doc: DOC.wide,
    },
    string_and_number: stops(`let a: any = '10';\nreturn a ${op} 9;`),
    boolean_and_number: stops(`let a: any = true;\nreturn a ${op} 0;`),
    null: stops(`let a: any = null;\nreturn a ${op} 0;`),
    missing_key: stops(
      `let d: Record<string, int> = {};\nreturn d['a']! ${op} 1;`,
    ),
    plain_objects: stops(
      `let a: any = { x: 1 }; let b: any = { x: 2 };\nreturn a ${op} b;`,
    ),
  };
}
