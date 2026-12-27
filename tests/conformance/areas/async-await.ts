import type { Area } from '../feature.ts';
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

const QUICK = `${LOG}
  async f(x: int): Promise<int> {
    this.t('f' + str(x));
    return x * 10;
  }
  async yes(x: boolean): Promise<boolean> {
    this.t(x ? 'yes' : 'no');
    return x;
  }`;

const BUMP = `
  v: int = 1;
  async bump(): Promise<int> {
    this.v = 100;
    return 5;
  }
  two(a: int, b: int): int {
    return a * 1000 + b;
  }`;

export const awaiting: Area = {
  title: 'Await',
  section: 'syntax',
  features: {
    st_await: {
      name: '`await`',
      cases: {
        plain_value: {
          async: true,
          run: `
const a = await 5, b = await 'x', c = await null;
return [a, b, c];`,
        },
        in_arguments_and_literals: {
          async: true,
          run: `
const list = [await this.f(1), await this.f(2)];
const o = { a: await this.f(3) };
return [maxi(await this.f(4), 5), list, o, \`<\${await this.f(5)}>\`, this.log];`,
          members: QUICK,
        },
        in_operators: {
          async: true,
          run: `
const sum = await this.f(1) + await this.f(2) * 2;
return [sum, -(await this.f(3)), !(await this.yes(false)), this.log];`,
          members: QUICK,
        },
        in_conditions: {
          async: true,
          run: `
const out: int[] = [];
if (await this.yes(false)) out.append(1);
else if (await this.yes(true)) out.append(2);
while (await this.yes(out.size() < 3)) out.append(3);
out.append((await this.yes(true)) ? await this.f(4) : await this.f(5));
return [out, this.log];`,
          members: QUICK,
        },
        short_circuit: {
          async: true,
          run: `
if (await this.yes(false) && await this.yes(true)) this.t('both');
if (await this.yes(true) || await this.yes(false)) this.t('one');
return this.log;`,
          members: QUICK,
        },
        in_for: {
          async: true,
          run: `
const out: int[] = [];
for (let i = await this.f(0); i < await this.f(1); i += await this.f(1) / 2) out.append(i);
for (const x of await this.list()) out.append(await this.f(x));
return out;`,
          members: `${QUICK}
  async list(): Promise<int[]> {
    return [7, 8];
  }`,
        },
        in_a_switch: {
          async: true,
          run: `
switch (await this.f(1)) {
  case 10: {
    const x = await this.f(2);
    return x;
  }
}
return 'none';`,
          members: QUICK,
        },
        method_of_the_result: {
          async: true,
          run: 'return [(await this.list()).size(), (await this.list())[1], (await this.o()).a];',
          members: `
  async list(): Promise<int[]> {
    return [7, 8];
  }
  async o() {
    return { a: 5 };
  }`,
        },
        assigned_to_a_field: {
          async: true,
          run: `
this.v = await this.f(1);
this.v += await this.f(2);
return this.v;`,
          members: `${QUICK}
  v: int = 0;`,
        },
        field_read_before_it: {
          async: true,
          run: `
const sum = this.v + await this.bump();
return [sum, this.v];`,
          members: `
  v: int = 1;
  async bump(): Promise<int> {
    this.v = 100;
    return 5;
  }`,
        },
        of_a_choice: {
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
          async: true,
          run: 'return [await (this.on ? this.f(1) : this.f(2)), this.log];',
          members: `${QUICK}
  on: boolean = true;`,
        },
        twice: {
          async: true,
          run: 'return await await this.f(1);',
          members: QUICK,
        },
        in_a_lambda_in_an_async_method: {
          async: true,
          run: `
const k: int = 3;
const f = async (x: int) => {
  const y = await this.f(x);
  return y * k;
};
return [await f(1), await f(2)];`,
          members: QUICK,
        },
        signal: {
          async: true,
          js: false,
          expect: 7,
          run: `
this.later();
return await this.done;`,
          members: `
  done = gd.signal<[v: int]>();
  async later(): Promise<void> {
    await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
    this.done.emit(7);
  }`,
        },
        number: {
          async: true,
          run: `
const x: number = await this.f();
return x / 2;`,
          members: `
  async f(): Promise<int> {
    return 3;
  }`,
        },
        whole_number_in_any: {
          async: true,
          run: 'return (await this.f()) / 2;',
          members: `
  async f(): Promise<any> {
    return 3;
  }`,
        },
        fraction_in_an_int: {
          async: true,
          run: `
const x: int = await this.f();
return x;`,
          members: `
  async f(): Promise<number> {
    return 2.5;
  }`,
          status: 'warned',
          says: 'may have a fraction',
          gives: 2,
        },
        number_in_text: {
          async: true,
          run: 'return `${await this.f()}`;',
          members: `
  async f(): Promise<number> {
    return 3;
  }`,
        },
        field_read_before_it_in_arguments: {
          async: true,
          run: 'return this.two(this.v, await this.bump());',
          members: BUMP,
        },
        field_read_before_it_in_an_array: {
          async: true,
          run: 'return [this.v, await this.bump(), this.v];',
          members: BUMP,
        },
        added_to_a_field_that_changes: {
          async: true,
          run: `
this.v += await this.bump();
return this.v;`,
          members: BUMP,
        },
        index_that_changes: {
          async: true,
          run: `
const list: int[] = [];
list.append(1);
for (const x of range(100)) list.append(x);
list[this.v] = await this.bump();
return [list[1], list[100]];`,
          members: BUMP,
        },
        receiver_with_calls: {
          async: true,
          run: `
this.me().n(await this.f());
return this.log;`,
          members: `
  log: string[] = [];
  me(): this {
    this.log.append('me');
    return this;
  }
  n(x: int): void {
    this.log.append(str(x));
  }
  async f(): Promise<int> {
    this.log.append('f');
    return 1;
  }`,
        },
        same_array: {
          async: true,
          run: `
const list: int[] = [1];
const same = await this.f(list);
same.append(2);
return list;`,
          members: `
  async f(list: int[]): Promise<int[]> {
    return list;
  }`,
        },
        object_with_a_then: {
          status: 'refused',
          by: 'converter',
          says: 'calls the `then` method',
          async: true,
          run: `
const later = { then: (done: (x: int) => void) => { done(5); } };
return await later;`,
        },
      },
    },
    st_async_order: {
      name: 'Order in which async code runs',
      note: 'A coroutine that has nothing to wait for runs on at once.',
      cases: {
        first_part_runs_at_once: {
          async: true,
          run: `
this.t('a');
this.f(1);
this.t('b');
return this.log;`,
          members: QUICK,
        },
        after_an_await_without_waiting: {
          status: 'warned',
          says: 'does not wait in Godot',
          gives: ['a', 'b', 'c'],
          async: true,
          run: `
this.t('a');
this.g();
this.t('c');
await null;
return this.log;`,
          members: `${LOG}
  async g(): Promise<void> {
    await null;
    this.t('b');
  }`,
        },
        two_side_by_side: {
          async: true,
          js: false,
          expect: ['start 1', 'start 2', 'end 1', 'end 2', 'start 3', 'end 3'],
          run: `
this.slow(1);
await this.slow(2);
await this.slow(3);
return this.log;`,
          members: WORK,
        },
        one_after_the_other: {
          async: true,
          run: `
for (const x of [1, 2]) {
  this.t('before');
  await this.f(x);
  this.t('after');
}
return this.log;`,
          members: QUICK,
        },
        statement_after_an_await_inside: {
          async: true,
          run: `
await this.outer();
return this.log;`,
          members: `
  log: string[] = [];
  async inner(): Promise<void> {
    this.log.append('inner 1');
    await null;
    this.log.append('inner 2');
  }
  async outer(): Promise<void> {
    this.log.append('outer 1');
    await this.inner();
    this.log.append('outer 2');
  }`,
        },
        two_that_do_not_wait: {
          status: 'warned',
          says: 'does not wait in Godot',
          gives: ['a1', 'a2', 'b1', 'b2'],
          async: true,
          run: `
this.f('a');
this.f('b');
await null;
await null;
await null;
return this.log;`,
          members: `
  log: string[] = [];
  async f(name: string): Promise<void> {
    this.log.append(name + '1');
    await null;
    this.log.append(name + '2');
  }`,
        },
        method_that_never_waits: {
          async: true,
          run: `
this.f();
this.log.append('after');
return this.log;`,
          members: `
  log: string[] = [];
  async f(): Promise<void> {
    this.log.append('f');
  }`,
        },
      },
    },
  },
};
