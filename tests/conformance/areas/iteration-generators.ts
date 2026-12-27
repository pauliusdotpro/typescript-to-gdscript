import type { Area } from '../feature.ts';
import { LOG } from './statements-traps.ts';

export const generators: Area = {
  title: 'Generators',
  section: 'syntax',
  features: {
    st_generator_function: {
      name: 'Generator, `function*` and `*method()`',
      note: 'Return an array, or use a signal or a coroutine.',
      test262: ['generators'],
      cases: {
        method: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const out: int[] = [];
for (const x of this.count(3)) out.append(x);
return out;`,
          members: `
  *count(n: int): any {
    for (let i: int = 0; i < n; i++) yield i;
  }`,
        },
        function_expression: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const count = function* (n: int): any {
  for (let i: int = 0; i < n; i++) yield i;
};
const out: int[] = [];
for (const x of count(2)) out.append(x);
return out;`,
        },
        function_of_a_module: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          top: "import { st_generator_count } from './st_generator_module';",
          run: `
const out: int[] = [];
for (const x of st_generator_count(2)) out.append(x);
return out;`,
          files: {
            st_generator_module: `
export function* st_generator_count(n: int): any {
  for (let i: int = 0; i < n; i++) yield i;
}
`,
          },
        },
        without_an_end: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const out: int[] = [];
for (const x of this.all()) {
  if (x > 3) break;
  out.append(x);
}
return out;`,
          members: `
  *all(): any {
    let i: int = 0;
    while (true) {
      yield i;
      i += 1;
    }
  }`,
        },
        iterable_class: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const out: int[] = [];
for (const x of this) out.append(x);
return out;`,
          members: `
  *[Symbol.iterator](): any {
    yield 1;
    yield 2;
  }`,
        },
      },
    },
    st_yield: {
      name: '`yield`',
      note: 'Collect the values in an array.',
      cases: {
        next_with_a_value: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const g = this.sum();
g.next();
g.next(5);
return g.next(6).value;`,
          members: `
  *sum(): any {
    let sum: int = 0;
    while (true) sum += yield sum;
  }`,
        },
        without_a_value: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
let n: int = 0;
for (const x of this.steps()) n += x == null ? 1 : 100;
return n;`,
          members: `
  *steps(): any {
    yield;
    yield;
  }`,
        },
        code_between_runs_when_asked_for: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const g = this.steps();
this.n(0);
g.next();
this.n(10);
g.next();
return this.log;`,
          members: `${LOG}
  *steps(): any {
    this.n(1);
    yield 1;
    this.n(2);
  }`,
        },
      },
    },
    st_yield_delegate: {
      name: '`yield*`',
      note: 'Append the values of the inner list to the outer one.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const out: int[] = [];
for (const x of this.outer()) out.append(x);
return out;`,
          members: `
  *inner(): any {
    yield 2;
    return 3;
  }
  *outer(): any {
    yield 1;
    const last = yield* this.inner();
    yield last;
  }`,
        },
        array: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          run: `
const out: int[] = [];
for (const x of this.outer()) out.append(x);
return out;`,
          members: `
  *outer(): any {
    yield* [1, 2];
  }`,
        },
      },
    },
  },
};
