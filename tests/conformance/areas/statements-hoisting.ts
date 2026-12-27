import type { Area } from '../feature.ts';

export const hoisting: Area = {
  title: 'Hoisting',
  section: 'syntax',
  features: {
    st_hoisting: {
      name: 'Hoisting: using a function or a `var` above its line',
      note: 'Works for the functions of a file without a class. Inside a method, write the function first.',
      cases: {
        function_of_a_file: {
          top: "import { area } from './st_hoisting_file';",
          run: 'return area(3);',
          files: {
            st_hoisting_file: `
export function area(x: int): int {
  return square(x) * 2;
}
export function square(x: int): int {
  return x * x;
}
`,
          },
        },
        method_below: {
          run: 'return this.later();',
          members: `
  start: int = this.later();
  later(x: int = this.last()): int {
    return x + 1;
  }
  last(): int {
    return 5;
  }`,
        },
        constant_made_by_a_function_below: {
          top: "import { START } from './st_hoisting_constant';",
          run: 'return START;',
          files: {
            st_hoisting_constant: `
export const START = make();
export function make(): int {
  return 4;
}
`,
          },
        },
        function_in_a_method: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement',
          run: `
return twice(3);
function twice(x: int): int {
  return x * 2;
}`,
        },
        function_in_a_block: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement',
          run: `
if (this.on) {
  return twice(3);
  function twice(x: int): int {
    return x * 2;
  }
}
return 0;`,
          members: '  on: boolean = true;',
        },
        written_before_the_declaration: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "x" not declared in the current scope',
          run: `
x = 3;
var x: int;
return x;`,
        },
        empty_before_the_declaration: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "later" not declared in the current scope',
          run: `
var early: boolean = later == null;
var later: any = 1;
return [early, later];`,
        },
      },
    },
    st_dead_zone: {
      name: 'Temporal dead zone: a function that uses a variable declared below it',
      cases: {
        read_in_lambda_written_above: {
          run: `
const f = () => x;
let x: int = 5;
return f();`,
        },
        read_in_lambda_above_as_an_object: {
          run: `
const f = () => x.size();
const x: int[] = [1, 2];
return f();`,
        },
        constant_of_a_file: {
          top: "import { area } from './st_dead_zone_file';",
          run: 'return area();',
          files: {
            st_dead_zone_file: `
export function area(): int {
  return SIZE * 2;
}
export const SIZE = 3;
`,
          },
        },
        name_that_hides_an_outer_one: {
          run: `
const x: int = 1;
{
  const f = () => x;
  const x: int = 2;
  return f();
}`,
        },
        read_too_early: {
          status: 'refused',
          by: 'typescript',
          says: "Block-scoped variable 'x' used before its declaration.",
          run: `
if (this.off) return x;
let x: int = 5;
return x;`,
          members: '  off: boolean = false;',
        },
      },
    },
  },
};
