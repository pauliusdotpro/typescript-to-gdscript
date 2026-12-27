import type { Area } from '../feature.ts';
import { LOG } from './statements-traps.ts';

export const destructuring: Area = {
  title: 'Destructuring',
  section: 'syntax',
  features: {
    st_destructure_array: {
      name: 'Array destructuring, `const [a, b] = list`',
      note: 'Read each element on its own line.',
      test262: ['destructuring-binding'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const [a, b] = [1, 2];
return [a, b];`,
        },
        default_value: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const list: int[] = [1];
const [a = 5, b = 6] = list;
return [a, b];`,
        },
        skipped_element: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const [, b, , d] = [1, 2, 3, 4];
return [b, d];`,
        },
        rest: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const [first, ...others] = [1, 2, 3];
return [first, others];`,
        },
        nested: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const [a, [b, { c }]] = [1, [2, { c: 3 }]] as [int, [int, { c: int }]];
return [a, b, c];`,
        },
        string: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const [a, b] = 'xy';
return [a, b];`,
        },
        in_for_of: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
let sum: int = 0;
const pairs: [int, int][] = [[1, 2], [3, 4]];
for (const [a, b] of pairs) sum += a * b;
return sum;`,
        },
        in_the_head_of_for: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const out: int[] = [];
for (let [i, end] = [0, 3]; i < end; i++) out.append(i);
return out;`,
        },
        pair_from_a_method: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const [ok, value] = this.load_it();
return ok ? value : -1;`,
          members: `
  load_it(): [boolean, int] {
    return [true, 5];
  }`,
        },
      },
    },
    st_destructure_object: {
      name: 'Object destructuring, `const { a, b } = o`',
      note: 'Read each property on its own line.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const { x, y } = { x: 1, y: 2 };
return [x, y];`,
        },
        other_name: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const { x: left, 'y': top } = { x: 1, y: 2 };
return [left, top];`,
        },
        default_value: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const o: { x?: int; y?: int } = { x: 1 };
const { x = 5, y: top = this.n(6) } = o;
return [x, top, this.log];`,
          members: LOG,
        },
        nested: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const o = { pos: { x: 1, tags: ['a', 'b'] } };
const { pos: { x, tags: [, second] } } = o;
return [x, second];`,
        },
        computed_name: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const key = 'x';
const { [key]: value } = { x: 1 };
return value;`,
        },
        fields_of_this: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const { hp, armor } = this;
return hp + armor;`,
          members: `
  hp: int = 5;
  armor: int = 2;`,
        },
        in_for_of: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const out: string[] = [];
for (const { name, n = 0 } of [{ name: 'a', n: 1 }, { name: 'b' }] as { name: string; n?: int }[]) out.append(name + str(n));
return out;`,
        },
        nothing_to_read: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const {} = { a: this.n(1) };
return this.log;`,
          members: LOG,
        },
      },
    },
    st_destructure_rest: {
      name: 'Rest of an object, `const { a, ...others } = o`',
      note: 'Copy with `duplicate()` and `erase` the keys.',
      test262: ['object-rest'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const { a, ...others } = { a: 1, b: 2, c: 3 };
return [a, others];`,
        },
        is_a_copy: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const o = { a: 1, b: 2 };
const { a, ...others } = o;
others.b = 5;
return [o, others];`,
        },
      },
    },
    st_destructure_parameter: {
      name: 'Destructured parameter, `({ x, y }) => x + y`',
      note: 'Take the object, and read its properties in the body.',
      cases: {
        method: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: 'return this.f({ x: 1, y: 2 }, [3, 4]);',
          members: `
  f({ x, y }: { x: int; y: int }, [a, b]: [int, int]): int {
    return x * 1000 + y * 100 + a * 10 + b;
  }`,
        },
        lambda: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: `
const list = [{ x: 1 }, { x: 2 }];
return list.map(({ x }) => x * 10);`,
        },
        options_with_defaults: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: 'return [this.f(), this.f({ size: 5 })];',
          members: `
  f({ size = 1, name = 'none' }: { size?: int; name?: string } = {}): string {
    return name + str(size);
  }`,
        },
        rest_parameter: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported in GDScript',
          run: 'return this.f(1, 2);',
          members: `
  f(...[a, b]: [int, int]): int {
    return a * 10 + b;
  }`,
        },
        setter: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "w" not declared in the current scope',
          run: `
this.size = { w: 2, h: 3 };
return this.area;`,
          members: `
  area: int = 0;
  set size({ w, h }: { w: int; h: int }) {
    this.area = w * h;
  }`,
        },
      },
    },
    st_destructure_assignment: {
      name: 'Destructuring assignment, `[a, b] = [b, a]`',
      note: 'Keep the old value in a variable of its own.',
      test262: ['destructuring-assignment'],
      cases: {
        swap: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring assignment is not supported in GDScript',
          run: `
let a: int = 1, b: int = 2;
[a, b] = [b, a];
return [a, b];`,
        },
        swap_elements: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring assignment is not supported in GDScript',
          run: `
const list: int[] = [1, 2, 3];
[list[0], list[2]] = [list[2]!, list[0]!];
return list;`,
        },
        object: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring assignment is not supported in GDScript',
          run: `
let x: int, y: int;
({ x, y } = { x: 1, y: 2 });
return [x, y];`,
        },
        to_fields: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring assignment is not supported in GDScript',
          run: `
({ x: this.x, y: this.y = 5 } = { x: 1 } as { x: int; y?: int });
return [this.x, this.y];`,
          members: `
  x: int = 0;
  y: int = 0;`,
        },
        rest: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring assignment is not supported in GDScript',
          run: `
let first: int, others: int[];
[first, ...others] = [1, 2, 3];
return [first, others];`,
        },
        as_a_value: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring assignment is not supported in GDScript',
          run: `
let a: int = 0, b: int = 0;
const all = ([a, b] = [1, 2]);
return [a, b, all];`,
        },
      },
    },
    st_spread_array: {
      name: 'Spread in an array, `[...a, x]`',
      note: 'Join arrays with `gd.ops.add(a, b)`, copy one with `duplicate()`.',
      cases: {
        copy: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: `
const a: int[] = [1, 2];
const b = [...a];
b.append(3);
return [a, b];`,
        },
        join: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: `
const a: int[] = [1, 2], b: int[] = [3];
return [0, ...a, 9, ...b];`,
        },
        string: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: "return [...'ab'];",
        },
        condition: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: `
const on: boolean = this.on;
return [1, ...(on ? [2] : []), ...(on ? [] : [3])];`,
          members: '  on: boolean = true;',
        },
      },
    },
    st_spread_object: {
      name: 'Spread in an object, `{ ...o, x }`',
      note: 'Copy it with `const p: Dictionary = o.duplicate()`, then `p.merge({ x: 1 }, true)`.',
      test262: ['object-spread'],
      cases: {
        copy_with_a_change: {
          status: 'refused',
          by: 'converter',
          says: 'Only `key',
          run: `
const o = { a: 1, b: 2 };
const p = { ...o, b: 5, c: 6 };
return [o, p];`,
        },
        later_one_wins: {
          status: 'refused',
          by: 'converter',
          says: 'Only `key',
          run: `
const base = { size: 1, name: 'x' }, own = { size: 5 };
return [{ ...base, ...own }, { ...own, ...base }];`,
        },
        condition: {
          status: 'refused',
          by: 'converter',
          says: 'Only `key',
          run: `
const on: boolean = this.on;
return { a: 1, ...(on ? { b: 2 } : {}) };`,
          members: '  on: boolean = true;',
        },
      },
    },
    st_spread_call: {
      name: 'Spread in a call, `f(...list)`',
      note: 'Pass the values one by one, or use `f.callv(list)`, where `list` is a tuple.',
      cases: {
        method: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: `
const args: [int, int] = [1, 2];
return this.sub(...args);`,
          members: `
  sub(a: int, b: int): int {
    return a - b;
  }`,
        },
        between_others: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: 'return this.f(0, ...[1, 2], 3);',
          members: `
  f(...list: int[]): int[] {
    return list;
  }`,
        },
        passed_on_rest: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: 'return this.f(1, 2, 3);',
          members: `
  count(...list: int[]): int {
    return list.size();
  }
  f(...list: int[]): int {
    return this.count(...list);
  }`,
        },
        constructor_call: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported in GDScript',
          run: `
const args: [RefCounted] = [this];
return [new $C(...args).owner === this];`,
          members: `
  owner: RefCounted | null;
  constructor(owner: RefCounted | null = null) {
    this.owner = owner;
  }`,
          js: false,
          expect: [true],
        },
      },
    },
  },
};
