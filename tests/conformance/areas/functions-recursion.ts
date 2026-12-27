import type { Area } from '../feature.ts';
import { DOC, LOG } from './statements-traps.ts';

export const recursion: Area = {
  title: 'Recursion',
  section: 'syntax',
  features: {
    st_recursion: {
      name: 'Recursion',
      cases: {
        method: {
          run: 'return [this.fib(10), $C.sum([1, 2, 3])];',
          members: `
  fib(n: int): int {
    return n < 2 ? n : this.fib(n - 1) + this.fib(n - 2);
  }
  static sum(list: int[]): int {
    return list.is_empty() ? 0 : list[0]! + $C.sum(list.slice(1, 9));
  }`,
        },
        two_methods: {
          run: 'return [this.even(7), this.even(4)];',
          members: `
  even(n: int): boolean {
    return n === 0 ? true : this.odd(n - 1);
  }
  odd(n: int): boolean {
    return n === 0 ? false : this.even(n - 1);
  }`,
        },
        locals_belong_to_one_call: {
          run: `
this.walk(0);
return this.log;`,
          members: `${LOG}
  walk(depth: int): void {
    const here = depth * 10;
    if (depth < 3) this.walk(depth + 1);
    this.n(here);
  }`,
        },
        arrow_in_a_constant: {
          run: `
const fact = (n: int): int => n < 2 ? 1 : n * fact(n - 1);
return fact(5);`,
        },
        arrow_assigned_later: {
          run: `
let fact: (n: int) => int = (n) => 0;
fact = (n) => n < 2 ? 1 : n * fact(n - 1);
return fact(4);`,
        },
        two_arrows: {
          run: `
const even = (n: int): boolean => n === 0 ? true : odd(n - 1);
const odd = (n: int): boolean => n === 0 ? false : even(n - 1);
return even(4);`,
        },
        arrow_in_a_field: {
          run: 'return this.fact(5);',
          members: `
  fact: (n: int) => int = (n) => n < 2 ? 1 : n * this.fact(n - 1);`,
        },
        deep: {
          status: 'fails',
          alone: true,
          says: 'Stack underflow! (Engine Bug)',
          why: "a call depth of 3000 is too much for Godot's stack",
          run: 'return this.sum(3000);',
          members: `
  sum(n: int): int {
    return n === 0 ? 0 : n + this.sum(n - 1);
  }`,
        },
        big_result: {
          status: 'differs',
          gives: '<int 7034535277573963776>',
          doc: DOC.numbers,
          run: 'return this.fact(25);',
          members: `
  fact(n: int): int {
    return n < 2 ? 1 : n * this.fact(n - 1);
  }`,
        },
        numbers: {
          run: 'return [this.half(5), this.fact(25)];',
          members: `
  half(n: number): number {
    return n < 1 ? n : this.half(n / 2);
  }
  fact(n: number): number {
    return n < 2 ? 1 : n * this.fact(n - 1);
  }`,
        },
        results_kept: {
          run: 'return this.fib(30);',
          members: `
  known: Record<string, int> = {};
  fib(n: int): int {
    if (n < 2) return n;
    const key = str(n);
    if (!this.known.has(key)) this.known[key] = this.fib(n - 1) + this.fib(n - 2);
    return this.known[key]!;
  }`,
        },
        tree_of_objects: {
          run: `
return this.sum({ v: 1, kids: [{ v: 2, kids: [] }, { v: 3, kids: [{ v: 4, kids: [] }] }] });`,
          members: `
  sum(node: any): int {
    let sum: int = node.v;
    for (const kid of node.kids) sum += this.sum(kid);
    return sum;
  }`,
        },
        field_changed_by_the_inner_call: {
          run: 'return this.f(2);',
          members: `
  k: int = 0;
  f(x: int): int {
    if (x === 0) return 0;
    this.k += 1;
    return this.k + this.f(x - 1);
  }`,
        },
      },
    },
    st_tail_call: {
      name: 'Tail call without growing the stack',
      note: 'Write a loop.',
      test262: ['tail-call-optimization'],
      cases: {
        basic: {
          status: 'fails',
          alone: true,
          says: 'Stack underflow! (Engine Bug)',
          why: "each call takes a place on Godot's stack",
          js: false,
          expect: 50000,
          run: 'return this.count(50000, 0);',
          members: `
  count(n: int, sum: int): int {
    if (n === 0) return sum;
    return this.count(n - 1, sum + 1);
  }`,
        },
      },
    },
  },
};
