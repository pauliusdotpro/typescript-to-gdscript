import type { Area } from '../feature.ts';
import { LOG } from './statements-traps.ts';

export const returns: Area = {
  title: 'Return',
  section: 'syntax',
  features: {
    st_return: {
      name: '`return`',
      cases: {
        value: {
          run: 'return this.f(2);',
          members: `
  f(x: int): int {
    return (
      x * 2
      + 1
    );
  }`,
        },
        early_without_value: {
          run: `
this.f(1);
this.f(-1);
this.f(2);
return this.log;`,
          members: `${LOG}
  f(x: int): void {
    if (x < 0) return;
    this.n(x);
  }`,
        },
        nothing_is_null: {
          run: 'return [this.f(1) == null, this.f(2), this.g() == null];',
          members: `
  f(x: int) {
    if (x > 1) return x;
    return;
  }
  g(): any {}`,
        },
        end_without_return: {
          run: 'return [this.f(1) == null, this.f(2)];',
          members: `
  f(x: int): int | void {
    if (x > 1) return x;
  }`,
        },
        out_of_nested_loops: {
          run: `
for (let i: int = 0; i < 5; i++) {
  for (const k of [1, 2, 3]) {
    while (true) {
      if (i * k === 4) return [i, k];
      break;
    }
  }
}
return null;`,
        },
        out_of_a_switch: {
          run: 'return [this.f(1), this.f(2)];',
          members: `
  f(x: int): string {
    for (;;) {
      switch (x) {
        case 1:
          return 'one';
        default:
          x = 1;
      }
    }
  }`,
        },
        every_branch: {
          run: "return [this.f(5), this.f(1), this.g('b')];",
          members: `
  f(x: int): string {
    if (x > 3) {
      return 'big';
    } else {
      return 'small';
    }
  }
  g(x: 'a' | 'b'): int {
    switch (x) {
      case 'a':
        return 1;
      case 'b':
        return 2;
    }
  }`,
        },
        code_after_it: {
          run: `
return this.f();`,
          members: `
  f(): int {
    return 1;
    return 2;
  }`,
        },
        lambda_returns_only_itself: {
          run: `
const f = () => {
  return 5;
};
f();
return f() + 1;`,
        },
        call_without_result: {
          run: `
this.f();
return this.log;`,
          members: `${LOG}
  g(): void {
    this.n(1);
  }
  f(): void {
    return this.g();
  }`,
        },
        whole_number_as_a_number: {
          run: 'return [this.f() / 2, this.g(1) / 2];',
          members: `
  f(): number {
    return 3;
  }
  g(x: int): number {
    return x;
  }`,
        },
        whole_number_as_an_inferred_number: {
          run: 'return this.f(true) / 2;',
          members: `
  f(whole: boolean) {
    return whole ? 1 : 1.5;
  }`,
        },
        dictionary_and_lambda: {
          run: 'return [this.f(), this.g(2)(3)];',
          members: `
  f() {
    return { a: 1, b: [2] };
  }
  g(x: int) {
    return (y: int) => {
      return x * y;
    };
  }`,
        },
        in_a_constructor: {
          js: false,
          expect: 1,
          run: 'return this.v;',
          members: `
  v: int = 1;
  constructor() {
    if (this.v === 1) return;
    this.v = 2;
  }`,
        },
        undefined: {
          status: 'refused',
          by: 'converter',
          says: '`undefined` is restricted',
          run: 'return this.f() == null;',
          members: `
  f(): int | undefined {
    return undefined;
  }`,
        },
        fraction_as_an_int: {
          run: 'return this.f(5);',
          members: `
  f(x: int): int {
    return x * 0.5;
  }`,
          status: 'warned',
          says: 'may have a fraction',
          gives: 2,
        },
        numbers_in_array_object_and_tuple: {
          run: 'return [this.f()[0]! / 2, this.g().x / 2, this.h()[1] / 2];',
          members: `
  f(): number[] {
    return [3];
  }
  g(): { x: number } {
    return { x: 3 };
  }
  h(): [string, number] {
    return ['a', 3];
  }`,
        },
        object_without_a_type: {
          run: 'return this.f().x / 2;',
          members: `
  f() {
    return { x: 3, y: 1.5 };
  }`,
        },
        same_array: {
          run: `
this.f().append(1);
return this.list;`,
          members: `
  list: int[] = [];
  f(): int[] {
    return this.list;
  }`,
        },
        fallback_with_or: {
          run: 'return this.f(null);',
          members: `
  f(x: string | null): string {
    return x || 'none';
  }`,
        },
        out_of_a_setter: {
          run: `
this.hp = 5;
this.hp = -1;
return this.hp;`,
          members: `
  hp_now: int = 0;
  get hp(): int {
    return this.hp_now;
  }
  set hp(value: int) {
    if (value < 0) return;
    this.hp_now = value;
  }`,
        },
      },
    },
  },
};
