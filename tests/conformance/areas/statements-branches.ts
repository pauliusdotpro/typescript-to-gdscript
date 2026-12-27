import type { Area } from '../feature.ts';
import { conditions, everywhere } from './statements-traps.ts';

const LOG = `
  log: string[] = [];
  n(x: int): int {
    this.log.append(str(x));
    return x;
  }
  ok(x: int, yes: boolean): boolean {
    this.log.append(str(x));
    return yes;
  }`;

export const branches: Area = {
  title: 'Branches',
  section: 'syntax',
  features: {
    st_if_else: {
      name: '`if`, `else if` and `else`',
      cases: {
        basic: {
          run: 'return [this.f(-1), this.f(0), this.f(5)];',
          members: `
  f(x: int): string {
    if (x < 0) {
      return 'neg';
    } else if (x === 0) {
      return 'zero';
    } else {
      return 'pos';
    }
  }`,
        },
        without_braces: {
          run: `
const out: string[] = [];
for (const x of [1, 2, 3]) {
  if (x === 1) out.append('one');
  else if (x === 2) out.append('two');
  else out.append('more');
}
return out;`,
        },
        else_belongs_to_the_inner_if: {
          run: 'return [this.f(true, true), this.f(true, false), this.f(false, false)];',
          members: `
  f(a: boolean, b: boolean): string {
    let out = 'none';
    if (a)
      if (b) out = 'both';
      else out = 'only a';
    return out;
  }`,
        },
        conditions_run_until_one_is_true: {
          run: `
if (this.ok(1, false)) this.n(10);
else if (this.ok(2, true)) this.n(20);
else if (this.ok(3, true)) this.n(30);
else this.n(40);
return this.log;`,
          members: LOG,
        },
        short_circuit: {
          run: `
if (this.ok(1, false) && this.ok(2, true)) this.n(10);
if (this.ok(3, true) || this.ok(4, true)) this.n(20);
if (!(this.ok(5, true) && !this.ok(6, false))) this.n(30);
return this.log;`,
          members: LOG,
        },
        empty_branches: {
          run: `
let a: int = 1;
if (a === 1) {
} else {
  a = 5;
}
if (a === 2) {
  // nothing
} else if (a === 1) {
  // a comment
} else {
}
return a;`,
        },
        lambda_in_the_condition: {
          run: `
const list: int[] = [1, 5];
if (list.any((x) => { return x > 9; })) return 'nine';
else if (list.any((x) => { return x > 3; })) return 'three';
return 'none';`,
          js: false,
          expect: 'three',
        },
        values_that_are_false: {
          run: `
const out: string[] = [];
const zero: int = 0, half: float = 0.5, text = '', space = ' ';
const nothing: RefCounted | null = this.none();
if (zero) out.append('zero');
if (half) out.append('half');
if (text) out.append('text');
if (space) out.append('space');
if (nothing) out.append('nothing');
if (this) out.append('this');
return out;`,
          members: `
  none(): RefCounted | null {
    return null;
  }`,
        },
        function_as_condition: {
          run: `
const f: (() => int) | null = this.pick(true);
const g: (() => int) | null = this.pick(false);
return [f ? f() : 0, g ? g() : 0];`,
          members: `
  pick(yes: boolean): (() => int) | null {
    return yes ? () => 5 : null;
  }`,
        },
        ...conditions(
          (c) => `if (${c}) return 1;
return 0;`,
        ),
        values_of_different_types: {
          status: 'fails',
          says: "Invalid operands 'int' and 'String' in operator '=='",
          why: 'comparing values of different types stops the function',
          run: `
const x: any = this.pick();
if (x == '1') return 1;
return 0;`,
          members: `
  pick(): any {
    return 1;
  }`,
        },
        missing_key_of_any: {
          status: 'fails',
          says: "Invalid access to property or key 'b' on a base object of type 'Dictio",
          why: 'on an `any` value, reading a missing key stops the function',
          run: `
const o: any = { a: 1 };
if (o.b) return 1;
return 0;`,
        },
        compared_with_undefined: {
          status: 'refused',
          by: 'converter',
          says: '`undefined` is restricted',
          run: `
const o: { a?: int } = {};
if (o.a === undefined) return 1;
return 0;`,
        },
        in_every_kind_of_function: everywhere(`const x: int = 2;
  if (x > 2) return 'more';
  else if (x === 2) return 'two';
  else return 'less';`),
      },
    },
  },
};
