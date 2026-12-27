import type { Area } from '../feature.ts';

export const recursiveArrows: Area = {
  title: 'Recursive arrow functions',
  section: 'syntax',
  features: {
    st_recursive_arrow: {
      name: 'Arrow function that calls itself',
      note: 'In the GDScript it gets itself as an argument.',
      cases: {
        constant: {
          run: 'const fact = (n: int): int => n < 2 ? 1 : n * fact(n - 1); return [fact(5), fact(1)];',
        },
        block_body: {
          run: `
const fib = (n: int): int => {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
};
return fib(10);`,
        },
        assigned_later: {
          run: `
let walk: (n: int) => string;
walk = (n) => n === 0 ? '.' : str(n) + walk(n - 1);
return walk(3);`,
        },
        with_optional_and_rest_parameters: {
          run: `
const down = (n: int, step: int = 1, ...rest: string[]): string =>
  n <= 0 ? str(len(rest)) : str(n) + down(n - step, step, 'x', 'y');
return [down(3), down(6, 2), down(0, 1, 'a')];`,
        },
        passed_on_as_a_value: {
          run: `
const sum = (n: int): int => n === 0 ? 0 : [n - 1].map(sum)[0]! + n;
return sum(4);`,
        },
        two_that_call_each_other: {
          run: `
const even = (n: int): boolean => n === 0 ? true : odd(n - 1);
const odd = (n: int): boolean => n === 0 ? false : even(n - 1);
return [even(4), even(5), odd(3), [1, 2].map(odd)];`,
        },
        three_with_a_statement_between: {
          run: `
const a = (n: int): string => n === 0 ? 'a' : b(n - 1);
const mark = '!';
const b = (n: int): string => n === 0 ? 'b' + mark : c(n - 1);
const c = (n: int): string => n === 0 ? 'c' : a(n - 1);
return [a(0), a(1), a(2), a(3), c(5)];`,
        },
        inside_a_nested_closure: {
          run: `
const tree = (n: int): int[] => {
  const out: int[] = [n];
  const kids: int[] = [n - 1, n - 2];
  kids.filter((k) => k > 0).map((k) => { for (const x of tree(k)) out.append(x); return 0; });
  return out;
};
return tree(4);`,
        },
        writes_a_shared_variable: {
          run: `
let calls: int = 0;
const f = (n: int): int => { calls += 1; return n === 0 ? 0 : f(n - 1); };
f(4);
return calls;`,
        },
        inner_function_calls_the_outer_one: {
          run: `
const outer = (n: int): string => {
  const inner = () => n === 0 ? '.' : outer(n - 1);
  return str(n) + inner();
};
return outer(3);`,
        },
        named_function_expression: {
          run: 'const f = function go(n: int): int { return n === 0 ? 0 : 1 + go(n - 1); }; return f(5);',
        },
        waits: {
          async: true,
          run: `
const down = async (n: int): Promise<int> => {
  await this.idle();
  return n === 0 ? 0 : 1 + await down(n - 1);
};
return await down(4);`,
          members: '  async idle(): Promise<void> {}',
        },
        arguments_over_several_lines: {
          run: `
const sum = (n: int, k: int): int => n === 0 ? k : sum(
  n - 1, // one less
  k + n, // so far
);
const count = (n: int, step: int = 1): int => n <= 0 ? 0 : 1 + count(
  n - step, // less
);
const one = (): int => this.none ? 1 + one(
  // nothing
) : 0;
return [sum(3, 0), count(3), one()];`,
          members: '  none = false;',
        },
        with_no_parameters: {
          run: `
let left: int = 3;
const go = (): string => { left -= 1; return left < 0 ? '' : 'x' + go(); };
return go();`,
        },
        returned: {
          run: 'const f = this.make(3); return f(4);',
          members: `
  make(k: int): (n: int) => int {
    const f = (n: int): int => n === 0 ? k : f(n - 1) + 1;
    return f;
  }`,
        },
        is_freed: {
          js: false,
          expect: [120, true],
          run: `
let held: $C | null = new $C();
const weak = weakref(held);
const n = held.go(5);
held = null;
return [n, weak.get_ref() === null];`,
          members: `
  one: int = 1;
  go(k: int): int {
    const fact = (n: int): int => n < 2 ? this.one : n * fact(n - 1);
    return fact(k);
  }`,
        },
        object_that_uses_itself: {
          run: 'const o = { n: 5, next: (): int => o.n + 1 }; return o.next();',
        },
      },
    },
  },
};
