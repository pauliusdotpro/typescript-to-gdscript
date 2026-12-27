import type { Area } from '../feature.ts';
import { LOG, everywhere } from './statements-traps.ts';

/** An iterable of 0, 1, 2 with an iterator of its own. */
const COUNTER = `
  [Symbol.iterator](): Iterator<int> {
    let i: int = 0;
    return {
      next: (): IteratorResult<int> => {
        i += 1;
        return i <= 3 ? { value: i - 1, done: false } : { value: null, done: true };
      },
    };
  }`;

export const iteration: Area = {
  title: 'Iteration',
  section: 'syntax',
  features: {
    st_for_of: {
      name: '`for...of`',
      note: 'For arrays. Walk an object with `for (const k of o.keys())`.',
      test262: ['for-of'],
      cases: {
        array: {
          run: `
const out: int[] = [];
for (const x of [1, 2, 3]) out.append(x * 2);
return out;`,
        },
        list_is_computed_once: {
          run: `
for (const x of this.make()) this.n(x);
return this.log;`,
          members: `${LOG}
  make(): int[] {
    return [this.n(10), this.n(20)];
  }`,
        },
        empty: {
          run: `
let n: int = 0;
const none: int[] = [];
for (const x of none) n += x + 1;
return n;`,
        },
        nested_arrays: {
          run: `
const out: int[] = [];
const grid: int[][] = [[1, 2], [], [3]];
for (const row of grid) for (const x of row) out.append(x);
return out;`,
        },
        variable_written: {
          run: `
const list: int[] = [1, 2, 3], out: int[] = [];
for (let x of list) {
  x *= 10;
  out.append(x);
}
return [list, out];`,
        },
        objects_are_shared: {
          run: `
const list = [{ n: 1 }, { n: 2 }];
for (const o of list) o.n *= 10;
return list;`,
        },
        list_grows: {
          run: `
const list: int[] = [1, 2], out: int[] = [];
for (const x of list) {
  out.append(x);
  if (list.size() < 5) list.append(x * 10);
}
return out;`,
        },
        list_shrinks: {
          run: `
const list: int[] = [1, 2, 3, 4], out: int[] = [];
for (const x of list) {
  out.append(x);
  if (x === 2) list.remove_at(0);
}
return out;`,
        },
        list_replaced: {
          run: `
let list: int[] = [1, 2];
const out: int[] = [];
for (const x of list) {
  out.append(x);
  list = [7, 8, 9];
}
return [out, list];`,
        },
        element_replaced: {
          run: `
const list: int[] = [1, 2, 3], out: int[] = [];
for (const x of list) {
  out.append(x);
  list[2] = 50;
}
return out;`,
        },
        keys_and_values_of_an_object: {
          run: `
const o: Record<string, int> = { b: 1, a: 2 };
const out: unknown[] = [];
for (const k of o.keys()) out.append([k, o[k]]);
for (const v of o.values()) out.append(v);
return out;`,
        },
        key_erased_in_the_loop: {
          run: `
const o: Record<string, int> = { a: 1, b: 2, c: 3 };
for (const k of o.keys()) if (o[k] !== 2) o.erase(k);
return o;`,
        },
        null_elements: {
          run: `
const list: (string | null)[] = ['a', null, 'b'], out: string[] = [];
for (const x of list) out.append(x === null ? 'null' : x);
return out;`,
        },
        numbers_of_a_typed_array: {
          run: `
const list: number[] = [1, 2.5], out: number[] = [];
for (const x of list) out.append(x / 2);
return out;`,
        },
        numbers_of_an_untyped_array: {
          run: `
const out: number[] = [];
for (const x of [1, 2.5]) out.append(x / 2);
return out;`,
        },
        existing_variable: {
          status: 'refused',
          by: 'converter',
          says: 'A `for...of` must declare its variable (`for (const x of list)`)',
          run: `
let x: string = '';
for (x of ['a', 'b', 'c']) if (x === 'b') break;
return x;`,
        },
        string: {
          status: 'refused',
          by: 'typescript',
          says: "Type '\"añb\"' must have a '[Symbol.iterator]()' method that returns an ",
          run: `
const out: string[] = [];
for (const c of 'añb') out.append(c);
return out;`,
        },
        map: {
          status: 'refused',
          by: 'typescript',
          says: "Cannot find name 'Map'",

          run: `
const m = new Map<string, int>([['a', 1], ['b', 2]]);
const out: string[] = [];
for (const pair of m) out.append(pair[0] + str(pair[1]));
return out;`,
        },
        set: {
          status: 'refused',
          by: 'typescript',
          says: "Cannot find name 'Set'",
          run: `
let sum: int = 0;
for (const x of new Set<int>([1, 2, 2])) sum += x;
return sum;`,
        },
        entries: {
          status: 'refused',
          by: 'typescript',
          says: "Property 'entries' does not exist on type 'string[]'",

          run: `
const list: string[] = ['a', 'b'], out: string[] = [];
for (const pair of list.entries()) out.append(str(pair[0]) + pair[1]);
return out;`,
        },
        values_of_any: {
          run: `
const list: any = [3];
for (const x of list) return x / 2;
return 0;`,
        },
        numbers_of_objects: {
          run: `
const out: number[] = [];
for (const o of [{ x: 1 }, { x: 2.5 }]) out.append(o.x / 2);
return out;`,
        },
        numbers_of_a_range: {
          run: `
for (const i of range(3, 5)) return i / 2;
return 0;`,
        },
        numbers_in_text: {
          status: 'differs',
          gives: '1.02.0',
          doc: 'caveats: Text of a value',
          run: `
const list: number[] = [1, 2];
let text = '';
for (const x of list) text += str(x);
return text;`,
        },
        numbers_from_json: {
          js: false,
          expect: '12',
          run: `
const list = JSON.parse_string('[1, 2]') as int[];
let text = '';
for (const x of list) text += str(x);
return text;`,
        },
        keys_that_are_numbers: {
          status: 'differs',
          gives: ['2', '1', 'b'],
          doc: 'caveats: Number keys',
          run: `
const o: Record<string, int> = { '2': 1, '1': 2, b: 3 };
const out: string[] = [];
for (const k of o.keys()) out.append(k);
return out;`,
        },
        name_of_a_field: {
          run: `
let sum: int = 0;
for (const v of this.list) sum += v + this.v;
return sum;`,
          members: `
  v: int = 100;
  list: int[] = [1, 2];`,
        },
        await_in_the_body: {
          async: true,
          run: `
const list: int[] = [1, 2], out: int[] = [];
for (const x of list) {
  if (x === 1) list.append(3);
  out.append(await this.f(x));
}
return out;`,
          members: `
  async f(x: int): Promise<int> {
    return x * 10;
  }`,
        },
        in_every_kind_of_function: everywhere(`let sum: int = 0;
  for (const x of [1, 2, 3]) sum += x;
  return sum;`),
      },
    },
    st_for_in: {
      name: '`for...in`',
      note: 'Use `for (const k of o.keys())`.',
      test262: ['for-in-order'],
      cases: {
        object: {
          status: 'refused',
          by: 'converter',
          says: '`for...in` is not supported',
          run: `
const o = { b: 1, a: 2 };
const out: string[] = [];
for (const k in o) out.append(k);
return out;`,
        },
        array: {
          status: 'refused',
          by: 'converter',
          says: '`for...in` is not supported',
          run: `
const out: string[] = [];
for (const i in ['x', 'y']) out.append(i);
return out;`,
        },
        existing_variable: {
          status: 'refused',
          by: 'converter',
          says: '`for...in` is not supported',
          run: `
let k: string = '';
for (k in { a: 1, b: 2 });
return k;`,
        },
      },
    },
    st_iterable: {
      name: 'Iterable of your own, `[Symbol.iterator]()`',
      note: 'Give the class a method that returns an array.',
      test262: ['Symbol.iterator'],
      cases: {
        class_in_for_of: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: `
const out: int[] = [];
for (const x of this) out.append(x);
return out;`,
          members: COUNTER,
        },
        object_in_for_of: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "Symbol" not declared in the current scope',
          run: `
const o = {
  [Symbol.iterator]: () => {
    const state = { i: 0 };
    return {
      next: () => {
        state.i += 1;
        return { value: state.i, done: state.i > 2 };
      },
    };
  },
};
const out: int[] = [];
for (const x of o) out.append(x);
return out;`,
        },
        closed_by_break: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',

          run: `
for (const x of this) if (x === 1) break;
return this.log;`,
          members: `${LOG}
  [Symbol.iterator](): Iterator<int> {
    const state = { i: 0 };
    return {
      next: () => {
        state.i += 1;
        return { value: state.i, done: false };
      },
      return: (_value?: any) => {
        this.n(100);
        return { value: null, done: true };
      },
    };
  }`,
        },
        iterator_of_an_array: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "Symbol" not declared in the current scope',
          run: `
const it = [5, 6][Symbol.iterator]();
return it.next().value;`,
        },
      },
    },
    st_iterator: {
      name: 'Iterator, an object with `next()`',
      cases: {
        called_by_hand: {
          run: `
const it = this.up_to(2);
const out: int[] = [];
for (let r = it.next(); !r.done; r = it.next()) out.append(r.value);
return [out, it.next().done];`,
          members: `
  up_to(end: int): { next: () => { value: int; done: boolean } } {
    const state = { i: 0 };
    return {
      next: () => {
        state.i += 1;
        return { value: state.i, done: state.i > end };
      },
    };
  }`,
        },
        class_of_its_own: {
          run: `
const it: Iterator<int> = this;
const a = it.next(), b = it.next();
return [a.value, a.done, b.done];`,
          members: `
  i: int = 0;
  next(): IteratorResult<int> {
    this.i += 1;
    if (this.i > 1) return { value: null, done: true };
    return { value: this.i, done: false };
  }`,
        },
        numbers: {
          run: `
const it: Iterator<number> = this;
return it.next().value / 2;`,
          members: `
  next(): IteratorResult<number> {
    return { value: 3, done: false };
  }`,
        },
        value_given_to_next: {
          run: `
const it: Iterator<int, int, int> = this;
it.next(2);
return it.next(5).value;`,
          members: `
  sum: int = 0;
  next(x: int = 0): IteratorResult<int> {
    this.sum += x;
    return { value: this.sum, done: false };
  }`,
        },
        without_done: {
          run: `
const it: Iterator<int> = this;
const r = it.next();
return [r.value, !r.done];`,
          members: `
  next(): IteratorResult<int> {
    return { value: 1 };
  }`,
        },
        return_closes_it: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: `
const it: Iterator<int> = this;
it.next();
if (it.return) it.return();
return this.open;`,
          members: `
  open: boolean = true;
  next(): IteratorResult<int> {
    return { value: 1, done: false };
  }
  return(): IteratorResult<int> {
    this.open = false;
    return { value: null, done: true };
  }`,
        },
        in_every_kind_of_function: everywhere(`const state = { i: 0 };
  const it = { next: () => { state.i += 1; return { value: state.i, done: state.i > 1 }; } };
  return [it.next().value, it.next().done];`),
      },
    },
  },
};
