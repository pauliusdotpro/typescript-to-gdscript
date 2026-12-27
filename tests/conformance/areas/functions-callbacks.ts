import type { Area } from '../feature.ts';

const TREE = 'gd.as(Engine.get_main_loop(), SceneTree)!';
const WAIT = `const tree = ${TREE};
await tree.process_frame;
await tree.process_frame;
await tree.process_frame;`;

export const callbacks: Area = {
  title: 'Callbacks and lifetime',
  section: 'syntax',
  features: {
    st_array_callback: {
      name: 'Callback of `map`, `filter` and `reduce`',
      note: 'Godot passes the element only.',
      cases: {
        changes_another_array: {
          run: `
const list: int[] = [1, 2, 3], out: int[] = [];
list.map((x) => { out.append(x * 2); return x; });
return out;`,
        },
        changes_the_elements: {
          run: `
const list: int[] = [1, 2, 3];
const twice = list.map((x) => { list[0] = 9; return x * 2; });
return [list, twice];`,
        },
        changes_the_array_in_a_callback_in_it: {
          status: 'refused',
          by: 'converter',
          says: 'This changes the list that',
          run: `
const list: int[] = [1, 2], other: int[] = [3];
return list.map((x) => other.map((y) => { list.append(y); return y; }).size() + x);`,
        },
        changes_the_array_later: {
          run: `
const list: int[] = [1, 2, 3];
const later: (() => void)[] = [];
list.map((x) => { later.append(() => { list.append(x); }); return x; });
for (const f of later) f();
return list;`,
        },
        changes_the_array_in_a_method: {
          status: 'refused',
          by: 'converter',
          says: 'one that changes `this.list` while',
          run: 'return this.list.filter((x) => this.keep(x));',
          members: `
  list: int[] = [1, 2, 3];
  keep(x: int): boolean {
    if (x === 2) this.drop(x);
    return x > 1;
  }
  drop(x: int): void { this.list.erase(x); }`,
        },
        changes_the_array_as_a_method: {
          js: false,
          status: 'refused',
          by: 'converter',
          says: 'one that changes `this.list` while',
          run: 'return this.list.map(this.twice);',
          members: `
  list: int[] = [1, 2, 3];
  twice(x: int): int {
    this.list.clear();
    return x * 2;
  }`,
        },
        changes_a_list_of_the_same_name: {
          run: 'const list: int[] = [1, 2]; return [list.map((x) => this.add(x)), this.list];',
          members: `
  list: int[] = [];
  add(x: int): int {
    const list: int[] = [];
    list.append(x);
    this.list.append(x);
    return x;
  }`,
        },
        method_with_a_default: {
          status: 'warned',
          gives: [10, 20, 30],
          says: '`factor` keeps its default here',
          run: 'const list: int[] = [1, 2, 3]; return list.map(this.scale);',
          members:
            '  scale(x: int, factor: int = 10): int { return x * factor; }',
        },
        method_with_a_default_in_an_arrow: {
          run: 'const list: int[] = [1, 2, 3]; return list.map((x) => this.scale(x));',
          members:
            '  scale(x: int, factor: int = 10): int { return x * factor; }',
        },
        map_of_a_class: {
          run: 'return this.map((x, i = 5) => x + i);',
          members:
            '  map(f: (x: int, i?: int) => int): int[] { return [f(1), f(2, 3)]; }',
        },
      },
    },
    st_optional_callback_argument: {
      name: 'Optional arguments of a callback',
      cases: {
        left_out: {
          run: 'return this.go((a, b = 7) => a + b);',
          members:
            '  go(f: (a: int, b?: int) => int): int[] { return [f(1), f(1, 2)]; }',
        },
        not_expected: {
          run: 'return this.go((a, b = 7) => a + b);',
          members: '  go(f: (a: int) => int): int { return f(1); }',
        },
        rest: {
          run: 'return this.go((...all) => all.size());',
          js: false,
          expect: [0, 3],
          members:
            '  go(f: (...all: int[]) => int): int[] { return [f(), f(1, 2, 3)]; }',
        },
      },
    },
    st_this_value: {
      name: '`this` of a function value',
      cases: {
        method_as_a_callback: {
          js: false,
          expect: [3, 4],
          run: 'const list: int[] = [1, 2]; return list.map(this.add);',
          members: '  n: int = 2;\n  add(x: int): int { return x + this.n; }',
        },
        arrow_in_a_function: {
          status: 'refused',
          by: 'converter',
          says: '`this` in a `function`',
          run: `
const o = { n: 5, read: function () { return () => this.n; } };
return o.read()();`,
          members: '  n: int = 1;',
        },
        function_without_this: {
          run: 'const f = function (x: int) { return x + 1; }; return f(1);',
        },
        argument_that_is_the_object: {
          js: false,
          expect: [1, 1],
          run: 'const f = this.same.bind(this); return [f(), this.same.call(this)];',
          members: '  n: int = 1;\n  same(other: $C): int { return other.n; }',
        },
        methods_of_one_object_compared: {
          js: false,
          expect: [true, false],
          run: 'const f = this.a; return [f === this.a, f === this.b];',
          members: '  a(): void {}\n  b(): void {}',
        },
      },
    },
    st_owner: {
      name: 'Object that is used by its own coroutine only',
      note: 'The coroutine keeps it, as in JavaScript.',
      cases: {
        local_of_a_function_that_ended: {
          async: true,
          js: false,
          expect: ['start', 'end'],
          run: `this.begin();\n${WAIT}\nreturn this.log;`,
          members: `
  log: string[] = [];
  begin(): void {
    const loader = new $C();
    loader.log = this.log;
    loader.load();
  }
  async load(): Promise<void> {
    this.log.append('start');
    await ${TREE}.process_frame;
    this.log.append('end');
  }`,
        },
        through_two_coroutines: {
          async: true,
          js: false,
          expect: [1, 2],
          run: `new $C().outer(this.log);\n${WAIT}\nreturn this.log;`,
          members: `
  log: int[] = [];
  async outer(log: int[]): Promise<void> {
    const n = await this.inner(log);
    log.append(n);
  }
  async inner(log: int[]): Promise<int> {
    await ${TREE}.process_frame;
    log.append(1);
    return 2;
  }`,
        },
        in_an_arrow: {
          async: true,
          js: false,
          expect: [5],
          run: `new $C().begin(this.log);\n${WAIT}\nreturn this.log;`,
          members: `
  log: int[] = [];
  n: int = 5;
  begin(log: int[]): void {
    const f = async () => {
      await ${TREE}.process_frame;
      log.append(this.n);
    };
    f();
  }`,
        },
        freed_when_it_ends: {
          async: true,
          js: false,
          expect: [false, true],
          run: `
let other: $C | null = new $C();
const weak = weakref(other);
other.load();
other = null;
const before = weak.get_ref() === null;
${WAIT}
return [before, weak.get_ref() === null];`,
          members: `
  async load(): Promise<void> {
    await ${TREE}.process_frame;
  }`,
        },
        node_that_is_freed: {
          async: true,
          js: false,
          base: 'Node',
          expect: ['start'],
          run: `
const other = new $C();
other.load(this.log);
other.free();
${WAIT}
return this.log;`,
          members: `
  log: string[] = [];
  async load(log: string[]): Promise<void> {
    log.append('start');
    await ${TREE}.process_frame;
    log.append('end');
  }`,
        },
      },
    },
    st_held_promise: {
      name: 'Promise that is kept',
      note: 'Await the call itself.',
      cases: {
        function_type_with_a_promise: {
          async: true,
          run: 'return await this.twice(async (x) => x + 1);',
          members: `
  async twice(f: (x: int) => Promise<int>): Promise<int> {
    return await f(await f(1));
  }`,
        },
        method_of_an_interface: {
          async: true,
          run: 'const j: Job = this; return await j.work();',
          top: 'interface Job { work(): Promise<int>; }',
          members: '  async work(): Promise<int> { return 3; }',
        },
        map_that_is_not_kept: {
          async: true,
          js: false,
          expect: [1, 2],
          run: `
const out: int[] = [], list: int[] = [1, 2];
list.map(async (x) => { await ${TREE}.process_frame; out.append(x); });
${WAIT}
return out;`,
        },
        given_on_by_reduce: {
          async: true,
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          run: `
const list: int[] = [1, 2];
return await list.reduce(async (sum: any, x: int) => (await sum) + x, this.zero() as any);`,
          members: '  async zero(): Promise<int> { return 0; }',
        },
        in_a_parameter: {
          async: true,
          status: 'refused',
          by: 'converter',
          says: 'Explicit `Promise<T>` type is forbidden',
          run: 'return await this.late(this.work());',
          members: `
  async work(): Promise<int> { return 3; }
  async late(job: Promise<int>): Promise<int> { return await job; }`,
        },
        inferred_variable: {
          async: true,
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          run: 'const job = this.work(); return await job;',
          members: '  async work(): Promise<int> { return 3; }',
        },
      },
    },
  },
};
