import type { Area } from '../feature.ts';
import { LOG, everywhere } from './statements-traps.ts';

export const jumps: Area = {
  title: 'Jumps',
  section: 'syntax',
  features: {
    st_break: {
      name: '`break`',
      note: 'One deep inside a `case` with more code behind it is an error.',
      cases: {
        ends_only_the_inner_loop: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 3; i++) {
  for (const k of [1, 2, 3]) {
    if (k === 2) break;
    out.append(i * 10 + k);
  }
  while (true) {
    if (i > 0) break;
    out.append(100);
    break;
  }
}
return out;`,
        },
        deep_in_blocks: {
          run: `
let i: int = 0;
while (true) {
  {
    if (i > 2) {
      if (i > 3) {
        break;
      }
    }
  }
  i++;
}
return i;`,
        },
        in_a_switch_in_a_loop: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 4; i++) {
  switch (i) {
    case 1:
      break;
    default:
      out.append(i);
  }
  out.append(i * 10);
}
return out;`,
        },
        loop_in_a_switch: {
          run: `
const out: int[] = [];
switch (1 as int) {
  case 1:
    for (const x of [1, 2, 3]) {
      if (x === 2) break;
      out.append(x);
    }
    out.append(100);
}
return out;`,
        },
        loop_in_a_lambda_in_a_loop: {
          run: `
const out: int[] = [];
for (const x of [1, 2]) {
  const f = () => {
    for (const y of [5, 6]) {
      if (y === 6) break;
      out.append(x * y);
    }
  };
  f();
}
return out;`,
        },
        out_of_for_await_and_an_awaiting_loop: {
          async: true,
          run: `
const out: int[] = [];
for (let i: int = 0; ; i++) {
  if ((await this.f(i)) > 2) break;
  out.append(i);
}
return out;`,
          members: `
  async f(x: int): Promise<int> {
    return x + 1;
  }`,
        },
        value_found_so_far: {
          run: `
const list: number[] = [1, 3, 5];
let found: number | null = null;
for (const x of list) {
  if (x > 2) {
    found = x;
    break;
  }
}
return found! / 2;`,
        },
        in_every_kind_of_function: everywhere(`let last: int = 0;
  for (const x of [1, 2, 3]) {
    if (x === 3) break;
    last = x;
  }
  return last;`),
      },
    },
    st_continue: {
      name: '`continue`',
      cases: {
        in_every_loop: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 3; i++) {
  if (i === 1) continue;
  out.append(i);
}
for (const x of [10, 11, 12]) {
  if (x === 11) continue;
  out.append(x);
}
let k: int = 20;
while (k < 23) {
  k++;
  if (k === 22) continue;
  out.append(k);
}
return out;`,
        },
        in_a_switch: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 4; i++) {
  switch (i) {
    case 1:
      continue;
    case 2:
      if (out.size() > 0) continue;
      out.append(1000);
  }
  out.append(i);
}
return out;`,
        },
        in_the_inner_loop: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 2; i++) {
  for (let k: int = 0; k < 3; k++) {
    if (k === 1) continue;
    out.append(i * 10 + k);
  }
  if (i === 0) continue;
  out.append(100);
}
return out;`,
        },
        before_else: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 3; i++)
  if (i === 1) continue;
  else out.append(i);
return out;`,
        },
        as_the_only_statement: {
          run: `
let n: int = 0;
for (let i: int = 0; i < 3; i++) {
  n = i;
  continue;
}
for (let i: int = 0; i < 3; i++) continue;
return n;`,
        },
        tests_the_condition_again: {
          run: `
let i: int = 0;
while (this.n(i) < 3) {
  i += 1;
  if (i === 2) continue;
  this.n(100 + i);
}
return this.log;`,
          members: LOG,
        },
        after_an_await: {
          async: true,
          run: `
const out: int[] = [];
for (let i: int = 0; i < 4; i++) {
  if ((await this.f(i)) === 1) continue;
  out.append(i);
}
return out;`,
          members: `
  async f(x: int): Promise<int> {
    return x;
  }`,
        },
        step_of_several_loops: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 6; i += 2) {
  for (let k: int = 3; k > 0; k--) {
    {
      if (k === i) {
        continue;
      }
    }
    out.append(i * 10 + k);
  }
  if (i === 2) continue;
  out.append(i);
}
return out;`,
        },
        variable_kept_by_a_closure: {
          run: `
const fs: (() => int)[] = [];
for (let i: int = 0; i < 4; i++) {
  fs.append(() => i);
  if (i % 2 === 0) continue;
}
return fs.map((f) => f());`,
        },
        in_a_loop_with_a_fraction: {
          run: `
const out: number[] = [];
for (let x: number = 0; x < 2; x += 0.5) {
  if (x === 1) continue;
  out.append(x);
}
return out;`,
        },
        in_every_kind_of_function: everywhere(`let sum: int = 0;
  for (let i: int = 0; i < 5; i++) {
    if (i % 2 === 0) continue;
    sum += i;
  }
  return sum;`),
      },
    },
    st_label: {
      name: 'Label, `outer: for (...)`',
      note: 'Move the loops to a method and leave it with `return`.',
      cases: {
        break_outer: {
          status: 'refused',
          by: 'converter',
          says: 'Labels are not supported',
          run: `
let n: int = 0;
outer: for (let i: int = 0; i < 3; i++) {
  for (let k: int = 0; k < 3; k++) {
    if (k === 1 && i === 1) break outer;
    n++;
  }
}
return n;`,
        },
        continue_outer: {
          status: 'refused',
          by: 'converter',
          says: 'Labels are not supported',
          run: `
let n: int = 0;
outer: for (const i of [1, 2, 3]) {
  for (const k of [1, 2, 3]) {
    if (k === i) continue outer;
    n++;
  }
}
return n;`,
        },
        block: {
          status: 'refused',
          by: 'converter',
          says: 'Labels are not supported',
          run: `
let a: int = 1;
done: {
  if (a === 1) break done;
  a = 5;
}
return a;`,
        },
        never_used: {
          status: 'refused',
          by: 'converter',
          says: 'Labels are not supported',
          run: `
let n: int = 0;
all: while (n < 3) n++;
return n;`,
        },
      },
    },
  },
};
