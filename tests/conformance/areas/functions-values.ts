import type { Area } from '../feature.ts';
import { calls, type Written } from './functions-traps.ts';
import { LOG, everywhere } from './statements-traps.ts';

const calledHere = (
  parameters: string,
  result: string,
  value: string,
): Written => ({
  call: (args) => `((${parameters}): ${result} => ${value})(${args})`,
});
export const functionValues: Area = {
  title: 'Functions as values',
  section: 'syntax',
  features: {
    st_function_value: {
      name: 'Functions as values',
      cases: {
        parameter: {
          run: 'return [this.twice(this.inc, 1), this.twice((x) => x * 10, 1)];',
          members: `
  inc = (x: int) => x + 1;
  twice(f: (x: int) => int, x: int): int {
    return f(f(x));
  }`,
        },
        method: {
          run: `
const f = this.dbl, list: int[] = [1, 2];
return [f(4), list.map(this.dbl), list.map($C.neg)];`,
          members: `
  dbl(x: int): int {
    return x * 2;
  }
  static neg(x: int): int {
    return -x;
  }`,
        },
        method_of_another_object: {
          js: false,
          expect: [50, 1],
          run: `
const other = new $C();
other.n = 50;
const f = other.get_n;
return [f(), this.n];`,
          members: `
  n: int = 1;
  get_n(): int {
    return this.n;
  }`,
        },
        table: {
          run: `
const ops: Record<string, (a: int, b: int) => int> = {
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
};
const name = 'sub';
return [ops['add']!(5, 3), ops[name]!(5, 3), ops.has('mul')];`,
        },
        list: {
          run: `
const steps: ((x: int) => int)[] = [(x) => x + 1, (x) => x * 10];
let v: int = 1;
for (const step of steps) v = step(v);
return v;`,
        },
        field_replaced: {
          run: `
const before = this.on_hit(1);
this.on_hit = (x) => x + 100;
return [before, this.on_hit(1)];`,
          members: '  on_hit: (x: int) => int = (x) => x;',
        },
        may_be_null: {
          run: `
const before = this.run_it();
this.f = () => 5;
return [before, this.run_it()];`,
          members: `
  f: (() => int) | null = null;
  run_it(): int {
    return this.f !== null ? this.f() : -1;
  }`,
        },
        held_in_any: {
          status: 'refused',
          by: 'godot',
          says: 'Function "f()" not found in base self',
          run: `
const f: any = (x: int) => x + 1;
return f(1);`,
        },
        compared: {
          run: `
const f = () => 1, g = () => 1, same = f;
return [f === same, f === g, this.m === this.m];`,
          members: `
  m(): int {
    return 1;
  }`,
        },
        compose: {
          run: `
const compose = (f: (x: int) => int, g: (x: int) => int) => (x: int) => f(g(x));
return compose((x) => x + 1, (x) => x * 2)(5);`,
        },
        getter_gives_a_function: {
          run: 'return [this.op(3), this.pick()(4)];',
          members: `
  get op(): (x: int) => int {
    return (x) => x * 2;
  }
  pick(): (x: int) => int {
    return this.op;
  }`,
        },
        partly_applied: {
          run: `
const add = (a: int, b: int) => a + b;
const add5 = (b: int) => add(5, b);
const list: int[] = [1, 2];
return list.map(add5);`,
        },
        receiver_with_calls: {
          run: 'return [this.pick()(this.n(1)), this.log];',
          members: `${LOG}
  pick(): (x: int) => int {
    this.n(100);
    return (x) => x;
  }`,
        },
        method_of_two_objects: {
          status: 'warned',
          gives: false,
          says: 'are equal only when their objects are the same',
          run: 'return this.f === new $C().f;',
          members: `
  f(): int {
    return 1;
  }`,
        },
        int_function_as_a_number_function: {
          run: `
const five = (): int => 5;
const twice = (x: int): int => x * 2;
const a: () => number = five, b: (x: number) => number = twice;
return [a() / 2, b(2.5)];`,
          status: 'warned',
          says: 'may have a fraction',
          gives: [2.5, 4],
        },
        optional_parameter_of_its_type: {
          status: 'fails',
          says: "Invalid call to function '<anonymous lambda>(lambda) (Callable)'",
          why: 'a lambda needs every argument, also one its type calls optional',
          run: `
const f: (a: int, b?: int) => int = (a, b) => (b == null ? a : b);
return [f(1, 2), f(1)];`,
        },
        missing_in_a_table: {
          run: `
const ops: Record<string, () => int> = { one: () => 1 };
return [ops['two'] == null, ops['one']!()];`,
        },
        method_in_a_table: {
          run: `
const ops: Record<string, (x: number) => number> = { half: this.half };
return ops['half']!(3);`,
          members: `
  half(x: number): number {
    return x / 2;
  }`,
        },
        ...calls((parameters, result, value) => ({
          before: `const ops = { f: (${parameters}): ${result} => ${value} };\n`,
          call: (args) => `ops.f(${args})`,
        })),
      },
    },
    st_callback_arguments: {
      name: 'Callback that takes fewer arguments than it gets',
      note: 'Name every argument, as in `(_x) => 1`, or drop the last ones with `unbind(n)`.',
      cases: {
        lambda_without_parameters: {
          status: 'refused',
          by: 'converter',
          says: 'This function takes at most 0 arguments but is called with 1',
          run: `
const list: int[] = [1, 2];
return list.map(() => 0);`,
        },
        parameter_with_a_function_type: {
          status: 'refused',
          by: 'converter',
          says: 'This function takes at most 1 argument but is called with 2',
          run: 'return this.apply((a) => a * 2);',
          members: `
  apply(f: (a: int, b: int) => int): int {
    return f(5, 6);
  }`,
        },
        stored_first: {
          status: 'refused',
          by: 'converter',
          says: 'This function takes at most 0 arguments but is called with 1',
          run: `
const f = () => 7;
const g: (x: int) => int = f;
return g(1);`,
        },
        method: {
          status: 'refused',
          by: 'converter',
          says: 'This function takes at most 0 arguments but is called with 1',
          run: `
const list: int[] = [1, 2];
return list.map(this.zero);`,
          members: `
  zero(): int {
    return 0;
  }`,
        },
        through_any: {
          status: 'fails',
          says: "Invalid call to function '<anonymous lambda>(lambda) (Callable)'",
          why: 'Godot refuses the extra argument',
          run: `
const f: any = (x: int) => x;
return (f as any)(1, 2);`,
        },
        rest_parameter_takes_all: {
          run: 'return this.apply((...all: int[]) => all.size());',
          members: `
  apply(f: (a: int, b: int) => int): int {
    return f(5, 6);
  }`,
        },
        optional_second_parameter: {
          run: `
const list: int[] = [5, 6];
return list.map((x: int, i: int = 100) => x + i);`,
          status: 'refused',
          by: 'converter',
          says: 'passes only the element in Godot, not the index and the array. For',
        },
      },
    },
    st_iife: {
      name: 'Function called where it is written, `(() => 1)()`',
      cases: {
        arrow: {
          run: `
const a = (() => 5)();
const b = ((x: int, y: int) => { return x - y; })(9, 2);
return [a, b];`,
        },
        function_expression: {
          run: `
return (function (x: int) {
  return x + 1;
})(1);`,
        },
        as_a_statement: {
          run: `
(() => {
  this.n(1);
})();
return this.log;`,
          members: LOG,
        },
        counter_in_its_scope: {
          run: `
const next = (() => {
  const state = { n: 0 };
  return () => {
    state.n += 1;
    return state.n;
  };
})();
next();
return next();`,
        },
        sets_a_variable_around_it: {
          run: `
let n: int = 0;
(() => {
  n = 5;
})();
return n;`,
        },
        async: {
          async: true,
          run: `
const out: int[] = [];
await (async () => {
  out.append(await 1);
})();
return out;`,
        },
        ...calls(calledHere),
        in_every_kind_of_function: everywhere(`return ((x: int) => x + 1)(1);`),
      },
    },
  },
};
