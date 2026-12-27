import type { Area } from '../feature.ts';

const LOG = `
  log: string[] = [];
  t(x: string): string {
    this.log.append(x);
    return x;
  }`;

const F = `${LOG}
  async f(x: int): Promise<int> {
    this.t('f' + str(x));
    return x * 10;
  }`;

const FAIL = `${LOG}
  async fail(): Promise<int> {
    throw 'broken';
  }`;

export const promises: Area = {
  title: 'Promises and async iteration',
  section: 'syntax',
  features: {
    st_stored_promise: {
      name: 'Keeping a promise and waiting for it later',
      note: '`await` the call where you make it, or let it emit a signal at its end and `await` that.',
      cases: {
        in_a_variable: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: `
const a = this.f(1);
const b = this.f(2);
return [await a, await b, this.log];`,
          members: F,
        },
        in_an_array: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: `
const list = [this.f(1), this.f(2)];
return await list[0]!;`,
          members: F,
        },
        in_a_field: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: `
this.job = this.f(1);
return await this.job!;`,
          members: `${F}
  job: Promise<int> | null = null;`,
        },
        as_an_argument: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: 'return await this.wait(this.f(1));',
          members: `${F}
  async wait(p: Promise<int>): Promise<int> {
    return (await p) + 1;
  }`,
        },
        made_by_map: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: `
const list: int[] = [1, 2];
const jobs = list.map((x) => this.f(x));
let sum: int = 0;
for (const job of jobs) sum += await job;
return sum;`,
          members: F,
        },
        made_by_map_with_an_async_lambda: {
          status: 'refused',
          by: 'converter',
          says: 'This gives a list of coroutines',
          async: true,
          run: `
const list: int[] = [1, 2];
const jobs = list.map(async (x) => await this.f(x));
let sum: int = 0;
for (const job of jobs) sum += await job;
return sum;`,
          members: F,
        },
        made_by_map_and_waiting: {
          status: 'refused',
          by: 'converter',
          says: 'This gives a list of coroutines',
          async: true,
          js: false,
          run: `
const list: int[] = [1, 2];
const jobs = list.map(async (x) => {
  for (const _ of range(3 - x)) await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
  return x * 10;
});
let sum: int = 0;
for (const job of jobs) sum += await job;
return sum;`,
        },
        held_in_any: {
          async: true,
          run: `
const f: any = async (x: int) => {
  await null;
  return x;
};
const job = (f as any)(1);
return await job;`,
        },
        held_in_any_and_waiting: {
          status: 'fails',
          says: 'Trying to call an async function without "await"',
          why: 'a coroutine held in `any` can not be started without `await`',
          async: true,
          js: false,
          expect: 5,
          run: `
const f: any = async () => {
  await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
  return 5;
};
const job = (f as any)();
return await job;`,
        },
        field_that_is_empty: {
          status: 'refused',
          by: 'converter',
          says: 'Explicit `Promise<T>` type is forbidden',
          run: 'return this.job == null;',
          members: '  job: Promise<int> | null = null;',
        },
        list_that_is_empty: {
          status: 'refused',
          by: 'converter',
          says: 'Explicit `Promise<T>` type is forbidden',
          run: `
const jobs: Promise<int>[] = [];
return jobs.size();`,
        },
        element_as_an_argument: {
          status: 'refused',
          by: 'converter',
          says: 'Explicit `Promise<T>` type is forbidden',
          async: true,
          run: `
const list: int[] = [1, 2];
const jobs = list.map(async (x) => {
  await null;
  return x * 10;
});
return await this.wait(jobs[1]!);`,
          members: `
  async wait(p: Promise<int>): Promise<int> {
    return await p;
  }`,
        },
        element_as_an_argument_while_it_waits: {
          status: 'refused',
          by: 'converter',
          says: 'Explicit `Promise<T>` type is forbidden',
          async: true,
          js: false,
          run: `
const list: int[] = [1, 2];
const jobs = list.map(async (x) => {
  await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
  return x * 10;
});
return await this.wait(jobs[1]!);`,
          members: `
  async wait(p: Promise<int>): Promise<int> {
    return await p;
  }`,
        },
        method_that_is_not_async: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: 'return await this.g(1);',
          members: `${F}
  g(x: int): Promise<int> {
    return this.f(x + 1);
  }`,
        },
      },
    },
    st_wait_for_several: {
      name: 'Waiting for several at once, `await Promise.all([...])`',
      note: 'Let each count itself off and emit a signal at its end. Then loop: `while (this.left > 0) await this.done;`.',
      cases: {
        all: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: 'return await Promise.all([this.f(1), this.f(2)]);',
          members: F,
        },
        all_with_map: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: `
const list: int[] = [1, 2];
return await Promise.all(list.map((x) => this.f(x)));`,
          members: F,
        },
        race: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: 'return await Promise.race([this.f(1), this.f(2)]);',
          members: F,
        },
      },
    },
    st_async_errors: {
      name: 'Errors in async code, `try { await f() } catch`',
      note: 'Return an error value and check it after the `await`.',
      cases: {
        caught_around_await: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement',
          async: true,
          run: `
try {
  return await this.fail();
} catch (e) {
  return 'caught ' + e;
}`,
          members: FAIL,
        },
        finally_after_await: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement',
          async: true,
          run: `
try {
  await this.f(1);
} finally {
  this.t('finally');
}
return this.log;`,
          members: F,
        },
      },
    },
    st_for_await: {
      name: '`for await...of`',
      note: '`await` each one in a `for...of`. Only a list of values or signals works.',
      test262: ['async-iteration'],
      cases: {
        list_of_promises: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: `
const out: int[] = [];
for await (const x of [this.f(1), this.f(2)]) out.append(x);
return out;`,
          members: F,
        },
        values: {
          async: true,
          run: `
const out: int[] = [];
for await (const x of [1, 2, 3]) {
  if (x === 2) continue;
  out.append(x);
}
return out;`,
        },
        await_in_the_body: {
          async: true,
          run: `
const out: int[] = [];
for await (const x of [1, 2]) out.append(await this.f(x));
return [out, this.log];`,
          members: F,
        },
        break_and_return: {
          async: true,
          run: 'return await this.first([1, 6, 7]);',
          members: `
  async first(list: int[]): Promise<int> {
    let last: int = 0;
    for await (const x of list) {
      last = x;
      if (x > 5) break;
    }
    for await (const x of list) if (x === last) return x * 10;
    return -1;
  }`,
        },
        promises_made_by_map: {
          status: 'refused',
          by: 'converter',
          says: 'This gives a list of coroutines',
          async: true,
          js: false,
          run: `
const list: int[] = [1, 2], out: int[] = [];
const jobs = list.map(async (x) => {
  for (const _ of range(3 - x)) await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
  return x * 10;
});
for await (const x of jobs) out.append(x);
return out;`,
        },
        signals: {
          async: true,
          js: false,
          expect: [5, 6],
          run: `
this.fire();
const out: int[] = [];
for await (const x of [this.a, this.b]) out.append(x);
return out;`,
          members: `
  a = gd.signal<[v: int]>();
  b = gd.signal<[v: int]>();
  async fire(): Promise<void> {
    const tree = gd.as(Engine.get_main_loop(), SceneTree)!;
    await tree.process_frame;
    this.a.emit(5);
    await tree.process_frame;
    this.b.emit(6);
  }`,
        },
        whole_numbers_of_any: {
          async: true,
          run: `
const list: any = [3];
for await (const x of list) return x / 2;
return 0;`,
        },
        numbers_in_text: {
          status: 'differs',
          gives: '1.02.0',
          doc: 'caveats: Text of a value',
          async: true,
          run: `
const list: number[] = [1, 2];
let text = '';
for await (const x of list) text += str(x);
return text;`,
        },
        list_that_grows: {
          async: true,
          run: `
const list: int[] = [1, 2], out: int[] = [];
for await (const x of list) {
  out.append(x);
  if (list.size() < 4) list.append(x * 10);
}
return out;`,
        },
      },
    },
    st_async_iterable: {
      name: 'Async iterable of your own, `[Symbol.asyncIterator]()`',
      note: 'Write a loop that awaits a method.',
      test262: ['Symbol.asyncIterator'],
      cases: {
        basic: {
          status: 'refused',
          by: 'typescript',
          says: "Property 'asyncIterator' does not exist on type 'SymbolConstructor'.",
          async: true,
          run: `
const out: int[] = [];
for await (const x of this) out.append(x);
return out;`,
          members: `
  [Symbol.asyncIterator]() {
    const state = { i: 0 };
    return {
      next: async () => {
        state.i += 1;
        return { value: state.i, done: state.i > 2 };
      },
    };
  }`,
        },
      },
    },
    st_async_generator: {
      name: 'Async generator, `async *method()`',
      note: 'Emit a signal for each value.',
      cases: {
        method: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          async: true,
          run: `
const out: int[] = [];
for await (const x of this.count(3)) out.append(x);
return out;`,
          members: `${F}
  async *count(n: int): any {
    for (let i: int = 0; i < n; i++) yield await this.f(i);
  }`,
        },
        function_expression: {
          status: 'refused',
          by: 'converter',
          says: 'Generators are not supported in GDScript',
          async: true,
          run: `
const count = async function* (n: int): any {
  for (let i: int = 0; i < n; i++) yield i;
};
const out: int[] = [];
for await (const x of count(2)) out.append(x);
return out;`,
        },
      },
    },
  },
};
