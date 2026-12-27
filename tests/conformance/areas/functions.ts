import type { Area } from '../feature.ts';
import { calls, type Written } from './functions-traps.ts';
import { everywhere } from './statements-traps.ts';

const arrow = (parameters: string, result: string, value: string): Written => ({
  before: `const f = (${parameters}): ${result} => ${value};\n`,
  call: (args) => `f(${args})`,
});
const expression = (
  parameters: string,
  result: string,
  value: string,
): Written => ({
  before: `const f = function (${parameters}): ${result} { return ${value}; };\n`,
  call: (args) => `f(${args})`,
});
const ofAFile = (
  parameters: string,
  result: string,
  value: string,
  id: string,
): Written => ({
  top: `import { f } from './st_file_${id}';`,
  call: (args) => `f(${args})`,
  files: {
    [`st_file_${id}`]: `
export function f(${parameters}): ${result} {
  return ${value};
}
`,
  },
});

export const functions: Area = {
  title: 'Functions',
  section: 'syntax',
  features: {
    st_function_declaration: {
      name: '`function` declaration',
      note: 'Works in a file without a class. Inside a method, write an arrow function or another method.',
      cases: {
        in_a_file_without_a_class: {
          top: "import { twice, count } from './st_function_module';",
          run: 'return [twice(4), count(3), count()];',
          files: {
            st_function_module: `
export function count(n: int = 1): int {
  return n > 0 ? 1 + count(n - 1) : later();
}
export function twice(x: int): int {
  return x * 2;
}
export function later(): int {
  return 10;
}
`,
          },
        },
        in_a_method: {
          status: 'refused',
          by: 'converter',
          says: 'FunctionDeclaration',
          run: `
function twice(x: int): int {
  return x * 2;
}
return twice(3);`,
        },
        nested_with_recursion: {
          status: 'refused',
          by: 'converter',
          says: 'FunctionDeclaration',
          run: `
const base: int = 10;
function sum(n: int): int {
  return n === 0 ? base : n + sum(n - 1);
}
return sum(3);`,
        },
        helper_that_is_not_exported: {
          top: "import { four } from './st_function_helper';",
          run: 'return four();',
          files: {
            st_function_helper: `
export function four(): int {
  return twice(2);
}
function twice(x: int): int {
  return x * 2;
}
`,
          },
        },
        in_a_lambda: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement',
          run: `
const f = () => {
  function one(): int {
    return 1;
  }
  return one();
};
return f();`,
        },
        ...calls(ofAFile),
      },
    },
    st_function_expression: {
      name: '`function` expression',
      note: 'An arrow function does the same and keeps `this`.',
      cases: {
        basic: {
          run: `
const add = function (a: int, b: int): int {
  return a + b;
};
return add(1, 2);`,
        },
        as_an_argument: {
          run: `
const list: int[] = [1, 2, 3];
return list.map(function (x) { return x * 2; }).filter(function (x) { return x > 2; });`,
        },
        without_result: {
          run: `
const out: int[] = [];
const add = function (x: int) {
  out.append(x);
};
add(1);
add(2);
return out;`,
        },
        name_used_for_recursion: {
          run: `
const f = function fact(n: int): int {
  return n < 2 ? 1 : n * fact(n - 1);
};
return f(4);`,
        },
        name_not_used: {
          run: `
const f = function named(n: int): int {
  return n + 1;
};
return f(4);`,
        },
        in_an_object: {
          run: `
const o = {
  half: function (x: number): number {
    return x / 2;
  },
};
return o.half(3);`,
        },
        this_of_an_object: {
          status: 'refused',
          by: 'converter',
          says: '`this` in a `function`',
          run: `
const o = {
  n: 5,
  read: function () {
    return this.n;
  },
};
return o.read();`,
          members: '  n: int = 100;',
        },
        ...calls(expression),
        in_every_kind_of_function: everywhere(
          `const f = function (x: int): int { return x + 1; };\n  return f(1);`,
        ),
      },
    },
    st_arrow_function: {
      name: 'Arrow function, `(x) => x + 1`',
      test262: ['arrow-function'],
      cases: {
        basic: {
          run: `
const inc = (x: int) => x + 1;
const add = (a: int, b: int): int => {
  const sum = a + b;
  return sum;
};
const five = () => 5;
return [inc(1), add(2, 3), five()];`,
        },
        returns_an_object: {
          run: `
const make = (x: int) => ({ x, list: [x] });
return make(3);`,
        },
        returns_an_arrow: {
          run: `
const add = (a: int) => (b: int) => (c: int) => a * 100 + b * 10 + c;
return add(1)(2)(3);`,
        },
        without_result: {
          run: `
const log = (x: int) => this.save(x);
log(1);
log(2);
return this.list;`,
          members: `
  list: int[] = [];
  save(x: int): void {
    this.list.append(x);
  }`,
        },
        body_is_a_ternary: {
          run: `
const sign = (x: int) => x < 0 ? 'neg' : x > 0 ? 'pos' : 'zero';
return [sign(-1), sign(0), sign(1)];`,
        },
        inside_a_ternary: {
          run: `
const pick = (up: boolean) => up ? (x: int) => x + 1 : (x: int) => x - 1;
return [pick(true)(5), pick(false)(5)];`,
        },
        in_array_and_object: {
          run: `
const steps = [(x: int) => x + 1, (x: int) => { return x * 2; }];
const named = { half: (x: number) => x / 2, neg: (x: int) => -x };
return [steps[0]!(1), steps[1]!(5), named.half(3), named.neg(2)];`,
        },
        as_a_field: {
          run: `
const other = new $C();
other.n = 50;
return [this.scale(2), other.scale(2), this.block(1)];`,
          members: `
  n: int = 10;
  scale = (x: int) => x * this.n;
  block: (x: int) => int = (x) => {
    const y = x + 1;
    return y;
  };`,
        },
        static_field: {
          run: 'return [$C.twice(4), $C.table.neg(3)];',
          members: `
  static twice = (x: int) => x * 2;
  static table = { neg: (x: int) => -x };`,
        },
        between_other_arguments: {
          run: `
return this.f(1, (x) => {
  const y = x * 2;
  return y;
}, 3, () => {
  return 4;
});`,
          members: `
  f(a: int, g: (x: int) => int, b: int, h: () => int): int[] {
    return [a, g(a + b), b, h()];
  }`,
        },
        number_parameter_with_its_type: {
          run: `
const a = (x: number) => x / 2;
const b = (x: float): float => { return x / 2; };
return [a(3), b(5)];`,
        },
        number_parameter_from_the_context: {
          run: `
const half: (x: number) => number = (x) => x / 2;
return [half(3), this.twice((x) => x / 2)];`,
          members: `
  twice(f: (x: number) => number): number {
    return f(1) + f(1);
  }`,
        },
        whole_number_as_a_number_result: {
          run: `
const one = (): number => 1;
const same: (x: int) => number = (x) => x;
return [one() / 2, same(3) / 2];`,
        },
        generic: {
          run: `
const first = <T>(list: T[]): T => list[0]!;
return [first([1, 2]), first(['a'])];`,
        },
        keeps_this: {
          run: `
const other = new $C();
other.n = 5;
const f = other.reader();
return [f(), this.deep()()()];`,
          members: `
  n: int = 1;
  reader(): () => int {
    return () => this.n;
  }
  deep() {
    return () => () => { return this.n * 100; };
  }`,
        },
        this_in_a_callback: {
          run: `
const list: int[] = [1, 2];
list.map((x) => { this.sum += x; return this.sum; });
return this.sum;`,
          members: '  sum: int = 0;',
        },
        empty_body: {
          run: `
const nothing = () => {};
nothing();
return nothing() == null;`,
        },
        name_of_the_variable_as_parameter: {
          run: `
const x: int = 1;
const f = (x: int) => x * 10;
return [f(2), x];`,
        },
        assignment_as_the_body: {
          run: `
const reset = () => (this.hp = 5);
reset();
return this.hp;`,
          members: '  hp: int = 0;',
        },
        increment_as_the_body: {
          run: `
const add = () => this.hp++;
add();
return this.hp;`,
          members: '  hp: int = 0;',
        },
        changes_a_local_variable: {
          run: `
let n: int = 0;
const add = () => { n += 1; };
add();
return n;`,
        },
        ...calls(arrow),
        in_every_kind_of_function: everywhere(`const f = (x: int) => x + 1;
  return f(1);`),
      },
    },
  },
};
