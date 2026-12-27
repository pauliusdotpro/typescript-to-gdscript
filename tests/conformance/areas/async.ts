import type { Area } from '../feature.ts';
import { calls } from './functions-traps.ts';

const LOG = `
  log: string[] = [];
  t(x: string): string {
    this.log.append(x);
    return x;
  }`;

/** `slow(x)` waits, `quick(x)` is async but never waits. */
const WORK = `${LOG}
  async slow(x: int): Promise<int> {
    this.t('start ' + str(x));
    await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
    this.t('end ' + str(x));
    return x * 10;
  }
  async quick(x: int): Promise<int> {
    return x * 10;
  }`;

export const asyncFunctions: Area = {
  title: 'Async functions',
  section: 'syntax',
  features: {
    st_async_function: {
      name: '`async` function, method and arrow',
      note: 'It is a coroutine. `await` it, or call it as a statement of its own.',
      test262: ['async-functions'],
      cases: {
        method: {
          async: true,
          run: 'return [await this.f(1), await $C.g(2)];',
          members: `
  async f(x: int): Promise<int> {
    return x + 1;
  }
  static async g(x: int) {
    return x + 2;
  }`,
        },
        arrow: {
          async: true,
          run: `
const f = async (x: int) => x + 1;
const g = async (x: int): Promise<int> => {
  const y = await f(x);
  return y * 10;
};
return [await f(1), await g(1)];`,
        },
        function_expression: {
          async: true,
          run: `
const f = async function (x: int) {
  return x + 1;
};
return await f(1);`,
        },
        function_of_a_module: {
          async: true,
          top: "import { st_async_twice } from './st_async_module';",
          run: 'return await st_async_twice(4);',
          files: {
            st_async_module: `
export async function st_async_twice(x: int): Promise<int> {
  return x * 2;
}
`,
          },
        },
        called_at_once: {
          async: true,
          run: 'return await (async () => 5)();',
        },
        waits_for_a_frame: {
          async: true,
          js: false,
          expect: [10, ['start 1', 'end 1']],
          run: 'return [await this.slow(1), this.log];',
          members: WORK,
        },
        started_and_left: {
          async: true,
          js: false,
          expect: ['start 1', 'after', 'end 1', 'end'],
          run: `
this.slow(1);
this.t('after');
const tree = gd.as(Engine.get_main_loop(), SceneTree)!;
await tree.process_frame;
await tree.process_frame;
this.t('end');
return this.log;`,
          members: WORK,
        },
        result_as_a_number: {
          async: true,
          run: 'return (await this.f()) / 2;',
          members: `
  async f(): Promise<number> {
    return 3;
  }`,
        },
        result_void: {
          async: true,
          run: `
await this.f();
return this.log;`,
          members: `${LOG}
  async f(): Promise<void> {
    this.t('f');
  }`,
        },
        as_a_callback: {
          async: true,
          run: 'return await this.apply(async (x) => x * 2);',
          members: `
  async apply(f: (x: int) => Promise<int>): Promise<int> {
    const a = await f(1);
    return a + await f(2);
  }`,
        },
        override: {
          async: true,
          base: '$C_Base',
          top: "import { $C_Base } from './st_async_base';",
          run: 'return await this.f();',
          members: `
  override async f(): Promise<int> {
    return 1 + await super.f();
  }`,
          files: {
            st_async_base: `
export class $C_Base extends RefCounted {
  async f(): Promise<int> {
    return 10;
  }
}
`,
          },
        },
        returns_the_call_of_another: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: 'return await this.outer();',
          members: `
  async inner(): Promise<int> {
    return 5;
  }
  async outer(): Promise<int> {
    return this.inner();
  }`,
        },
        object_without_an_owner: {
          async: true,
          js: false,
          expect: ['start', 'end'],
          run: `
new $C().load_all(this.log);
const tree = gd.as(Engine.get_main_loop(), SceneTree)!;
await tree.process_frame;
await tree.process_frame;
return this.log;`,
          members: `
  log: string[] = [];
  async load_all(log: string[]): Promise<void> {
    log.append('start');
    await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
    log.append('end');
  }`,
        },
        arrow_that_passes_a_promise_on: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: 'return await this.apply((x) => this.f(x));',
          members: `
  async f(x: int): Promise<int> {
    return x + 1;
  }
  async apply(g: (x: int) => Promise<int>): Promise<int> {
    return await g(3);
  }`,
        },
        started_by_a_callback_without_result: {
          async: true,
          js: false,
          expect: ['start 1', 'after', 'end 1'],
          run: `
const go = (f: () => void) => f();
go(async () => { await this.slow(1); });
this.t('after');
const tree = gd.as(Engine.get_main_loop(), SceneTree)!;
await tree.process_frame;
await tree.process_frame;
return this.log;`,
          members: WORK,
        },
        ...calls((parameters, result, value) => ({
          before: `const f = async (${parameters}): Promise<${result}> => ${value};\n`,
          call: (args) => `(await f(${args}))`,
          async: true,
        })),
      },
    },
  },
};
