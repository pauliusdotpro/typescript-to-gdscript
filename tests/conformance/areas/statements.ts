import type { Area } from '../feature.ts';
import { DOC, everywhere, variables } from './statements-traps.ts';

/** `n` and `t` note that they ran, and give their argument back. */
const LOG = `
  log: string[] = [];
  n(x: int): int {
    this.log.append(str(x));
    return x;
  }
  t(x: string): string {
    this.log.append(x);
    return x;
  }`;

export const declarations: Area = {
  title: 'Variables',
  section: 'syntax',
  features: {
    st_let: {
      name: '`let`',
      test262: ['let'],
      cases: {
        basic: {
          run: `
let a: int = 1;
a += 2;
let b = a;
b += 1;
return [a, b];`,
        },
        several_in_one: {
          run: `
let a: int = 1, b = a + 1, c = 'x';
return [a, b, c];`,
        },
        several_run_in_order: {
          run: `
let a = this.n(1), b = this.n(a + 1), c = this.n(b + 1);
return [this.log, c];`,
          members: LOG,
        },
        no_value: {
          run: `
let a: int;
let b: string;
let c: any;
a = 5;
b = 'x';
return [a, b, c == null];`,
        },
        no_value_is_fresh_in_each_round: {
          run: `
const seen: unknown[] = [];
for (let i: int = 0; i < 3; i++) {
  let x: any;
  if (i === 0) x = 'set';
  seen.append(x == null);
}
return seen;`,
        },
        no_value_is_fresh_in_while: {
          run: `
const seen: unknown[] = [];
let i: int = 0;
while (i < 3) {
  let first: string | undefined, second: any;
  seen.append([first == null, second == null]);
  first = 'a';
  second = first;
  i++;
}
return seen;`,
        },
        number_keeps_its_fraction: {
          run: `
let a: number = 3;
let b = 1.5;
b = 3;
let c: number;
c = 3;
return [a / 2, b / 2, c / 2];`,
        },
        type_changes: {
          run: `
let a: any = 1;
a = 'x';
let b: int | string = 2;
b = 'y';
return a + b;`,
        },
        names_that_are_keywords_in_gdscript: {
          run: `
let pass: int = 1;
let func: int = 2;
let signal: int = 3;
let and: int = 4;
return pass + func + signal + and;`,
        },
        named_self: {
          run: `
let self: int = 1;
self += 1;
return self;`,
        },
        named_like_a_global_function: {
          run: `
let range: int = 3;
let len: int = range + 1;
return [range, len];`,
        },
        named_like_a_class: {
          run: `
let Node: int = 3;
return Node + 1;`,
        },
        named_like_a_member_of_the_base: {
          base: 'Node',
          run: `
let name = 'local';
let owner: int = 2;
return [name, owner];`,
        },
        named_like_an_own_member: {
          run: `
let count: int = 1;
count += 1;
this.count += 10;
return [count, this.count, this.sum(5)];`,
          members: `
  count: int = 100;
  sum(count: int): int {
    return count + this.count;
  }`,
        },
        unicode_and_dollar_names: {
          run: `
let größe: int = 1;
let _x: int = 2;
return größe + _x;`,
        },
        dollar_in_name: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: `
let $x: int = 1;
return $x + 1;`,
        },
        ...variables('let'),
        in_every_kind_of_function: everywhere(
          `let a: int = 1, b = a + 1;\n  a += b;\n  return [a, b];`,
        ),
        never_given_a_value: {
          status: 'refused',
          by: 'converter',
          says: '`undefined` is restricted',
          run: `
let a: any;
return a === undefined;`,
        },
        divided_in_place: {
          status: 'differs',
          gives: 2,
          doc: DOC.division,
          run: `
let a: int = 5;
a /= 2;
return a;`,
        },
      },
    },
    st_const: {
      name: '`const`',
      test262: ['const'],
      cases: {
        basic: {
          run: `
const a = 2, b = 'x';
return [a * 3, b];`,
        },
        value_from_a_call: {
          run: `
const a = this.n(1) + this.n(2);
return [a, a, this.log];`,
          members: LOG,
        },
        array_can_change: {
          run: `
const list = [1, 2];
list.append(3);
list[0] = 9;
return list;`,
        },
        object_can_change: {
          run: `
const o = { a: 1, in: { b: [1] } };
o.a = 5;
o.in.b.append(2);
return o;`,
        },
        fresh_array_in_each_call: {
          run: `
this.make();
return this.make();`,
          members: `
  make(): int[] {
    const list: int[] = [];
    list.append(1);
    return list;
  }`,
        },
        new_in_each_round: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 3; i++) {
  const twice = i * 2;
  out.append(twice);
}
return out;`,
        },
        constant_expression: {
          run: `
const day = 24 * 60, neg = -day, on = !false, text = 'a' + 'b';
return [day, neg, on, text];`,
        },
        number_keeps_its_fraction: {
          run: `
const a: number = 3;
const b: number = a;
return [a / 2, b / 2];`,
        },
        function_value: {
          run: `
const twice = (x: int) => x * 2;
return twice(twice(2));`,
        },
        as_const: {
          run: `
const point = { x: 1, tags: ['a'] } as const;
return [point.x, point.tags[0]];`,
        },
        captured_constant: {
          run: `
const step = 3;
const list: int[] = [1, 2];
return list.map((x) => x * step);`,
        },
        ...variables('const'),
        in_every_kind_of_function: everywhere(
          `const a = 1, b = a + 1, list = [a];\n  list.append(b);\n  return list;`,
        ),
      },
    },
    st_var: {
      name: '`var`',
      note: 'Use `let` or `const`.',
      cases: {
        basic: {
          run: `
var a: int = 1;
a += 1;
return a;`,
        },
        visible_outside_its_block: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "x" not declared in the current scope',
          run: `
if (this.yes) {
  var x: int = 3;
}
return x!;`,
          members: '  yes: boolean = true;',
        },
        loop_variable_after_the_loop: {
          run: `
for (var i: int = 0; i < 3; i++) {}
return i;`,
        },
        for_of_variable_after_the_loop: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "x" not declared in the current scope',
          run: `
for (var x of [1, 2, 3]) {}
return x!;`,
        },
        declared_twice: {
          status: 'refused',
          by: 'godot',
          says: 'There is already a variable named "x2" declared in this scope',
          run: `
var x: int = 1;
var x: int = 2;
return x;`,
        },
        declared_twice_keeps_the_value: {
          status: 'refused',
          by: 'godot',
          says: 'There is already a variable named "x2" declared in this scope',
          run: `
var x: int = 1;
if (x === 1) {
  var x: int;
}
return x;`,
        },
        same_loop_variable_twice: {
          status: 'refused',
          by: 'godot',
          says: 'There is already a variable named "i2" declared in this scope',
          run: `
let sum: int = 0;
for (var i: int = 0; i < 3; i++) sum += i;
for (var i: int = 0; i < 4; i++) sum += i;
return sum;`,
        },
        inner_block_writes_the_outer_one: {
          status: 'refused',
          by: 'godot',
          says: 'There is already a variable named "x2" declared in this scope',
          run: `
var x: int = 1;
{
  var x: int = 2;
}
return x;`,
        },
        keeps_its_value_between_rounds: {
          says: '`var` is restricted',
          status: 'warned',
          gives: ['set', null, null],
          run: `
const out: unknown[] = [];
for (let i: int = 0; i < 3; i++) {
  var x: any;
  if (i === 0) x = 'set';
  out.append(x);
}
return out;`,
        },
        one_variable_for_all_closures: {
          says: '`var` is restricted',
          status: 'warned',
          gives: [0, 1, 2],
          run: `
const fs: (() => int)[] = [];
for (var i: int = 0; i < 3; i++) fs.append(() => i);
return fs.map((f) => f());`,
        },
        in_a_lambda: {
          run: `
var x: int = 1;
const f = () => {
  var x: int = 2;
  return x;
};
return [f(), x];`,
        },
        number_keeps_its_fraction: {
          run: `
var a: number = 3;
return a / 2;`,
        },
        ...variables('var', { unrelated: '`var` is restricted' }),
      },
    },
  },
};
