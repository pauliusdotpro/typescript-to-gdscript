import type { Area } from '../feature.ts';
import { DOC, LOG, conditions, everywhere } from './statements-traps.ts';

export const loops: Area = {
  title: 'Loops',
  section: 'syntax',
  features: {
    st_while: {
      name: '`while`',
      cases: {
        basic: {
          run: `
let i: int = 0;
while (i < 3) {
  i++;
}
while (i < 5) i += 1;
return i;`,
        },
        never_runs: {
          run: `
let i: int = 5;
while (i < 3) i = 100;
return i;`,
        },
        condition_runs_in_each_round: {
          run: `
while (this.n(this.log.size()) < 3) {
  this.n(100);
}
return this.log;`,
          members: LOG,
        },
        condition_reads_what_the_body_changes: {
          run: `
const todo: int[] = [3];
const done: int[] = [];
while (todo.size() > 0) {
  const x = todo.pop_back()!;
  done.append(x);
  if (x > 1) {
    todo.append(x - 1);
    todo.append(x - 2);
  }
}
return done;`,
        },
        object_as_condition: {
          run: `
let at: $C | null = new $C();
at.next = new $C();
at.next.next = new $C();
let n: int = 0;
while (at) {
  n++;
  at = at.next;
}
return n;`,
          members: '  next: $C | null = null;',
        },
        lambda_in_the_condition: {
          run: `
const list: int[] = [1, 2, 3];
while (list.filter((x) => { return x > 1; }).size() > 0) {
  list.pop_back();
}
return list;`,
        },
        nested: {
          run: `
const out: int[] = [];
let i: int = 0;
while (i < 3) {
  let k: int = 0;
  while (k < i) {
    out.append(i * 10 + k);
    k++;
  }
  i++;
}
return out;`,
        },
        ...conditions(
          (c) => `while (${c}) return 1;
return 0;`,
        ),
        count_down_in_the_condition: {
          run: `
let i: int = 3, n: int = 0;
while (i--) n += 1;
return n;`,
        },
        halved_in_each_round: {
          status: 'differs',
          gives: 3,
          doc: DOC.division,
          run: `
let x: int = 7, n: int = 0;
while (x > 0.5) {
  x /= 2;
  n++;
}
return n;`,
        },
        halved_as_a_number: {
          run: `
let x: number = 7, n: int = 0;
while (x > 0.5) {
  x /= 2;
  n++;
}
return [x, n];`,
        },
        until_a_list_is_empty: {
          run: `
const list: int[] = [1, 0, 2];
let sum: int = 0;
let x: int | null = list.pop_front();
while (x !== null) {
  sum += x;
  x = list.pop_front();
}
return sum;`,
        },
        in_every_kind_of_function: everywhere(`let i: int = 0;
  while (i < 5) i += 2;
  return i;`),
      },
    },
    st_do_while: {
      name: '`do...while`',
      note: 'Write `while (true)` with an `if (...) break` at the end.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'DoStatement',
          run: `
let i: int = 0;
do {
  i++;
} while (i < 3);
return i;`,
        },
        runs_once_at_least: {
          status: 'refused',
          by: 'converter',
          says: 'DoStatement',
          run: `
let i: int = 5;
do i++; while (i < 3);
return i;`,
        },
        continue_tests_the_condition: {
          status: 'refused',
          by: 'converter',
          says: 'DoStatement',
          run: `
let i: int = 0;
const out: int[] = [];
do {
  i++;
  if (i === 2) continue;
  out.append(i);
} while (i < 4);
return out;`,
        },
      },
    },
    st_for: {
      name: '`for (init; condition; step)`',
      cases: {
        basic: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 3; i++) out.append(i);
for (let i: int = 9; i > 0; i -= 4) {
  out.append(i);
}
return out;`,
        },
        order_of_the_parts: {
          run: `
for (let i = this.n(0); this.n(i + 10) < 12; i = this.n(i + 1)) this.n(100);
return this.log;`,
          members: LOG,
        },
        parts_left_out: {
          run: `
let i: int = 0;
for (;;) {
  if (i > 2) break;
  i++;
}
for (; i < 6; ) i += 2;
for (i = 10; ; i++) if (i > 12) break;
return i;`,
        },
        several_variables: {
          run: `
const out: int[] = [];
for (let i: int = 0, end = this.n(3); i < end; i++) out.append(i * end);
return [out, this.log];`,
          members: LOG,
        },
        two_steps: {
          run: `
const out: int[] = [];
for (let i: int = 0, j: int = 5; i < j; i++, j--) out.append(j - i);
return out;`,
        },
        continue_runs_the_step: {
          run: `
for (let i: int = 0; i < 4; i += this.n(1)) {
  if (i === 1) continue;
  this.n(i * 10);
}
return this.log;`,
          members: LOG,
        },
        break_skips_the_step: {
          run: `
let i: int = 0;
for (; i < 9; i += this.n(1)) {
  if (i === 2) break;
}
return [i, this.log];`,
          members: LOG,
        },
        body_changes_the_variable: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 9; i++) {
  out.append(i);
  if (i % 2 === 0) i += 2;
}
return out;`,
        },
        condition_is_not_kept: {
          run: `
const list: int[] = [1];
for (let i: int = 0; i < list.size(); i++) {
  if (list.size() < 4) list.append(i);
}
return list;`,
        },
        fraction_as_step: {
          run: `
const out: float[] = [];
for (let x: number = 0; x < 1; x += 0.25) out.append(x);
return out;`,
        },
        whole_number_in_a_number: {
          run: `
const out: number[] = [];
for (let x: number = 1; x < 4; x++) out.append(x / 2);
return out;`,
        },
        same_name_side_by_side: {
          run: `
let sum: int = 0;
for (let i: int = 0; i < 3; i++) sum += i;
for (let i: int = 5; i < 7; i++) sum += i * 10;
for (const i of [100]) sum += i;
return sum;`,
        },
        same_name_nested: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 2; i++) {
  for (let i: int = 5; i < 7; i++) out.append(i);
  out.append(i);
}
return out;`,
        },
        hides_an_outer_name: {
          run: `
let i: int = 50, sum: int = 0;
for (let i: int = 0; i < 3; i++) sum += i;
return [i, sum];`,
        },
        variable_from_outside: {
          run: `
let i: int;
for (i = 0; i < 3; i++);
return i;`,
        },
        field_as_variable: {
          run: `
for (this.i = 0; this.i < 3; this.i++) this.sum += this.i;
return [this.i, this.sum];`,
          members: `
  i: int = 9;
  sum: int = 0;`,
        },
        linked_list: {
          run: `
const first = new $C();
first.next = new $C();
let n: int = 0;
for (let at: $C | null = first; at !== null; at = at.next) n++;
return n;`,
          members: '  next: $C | null = null;',
        },
        in_a_lambda: {
          run: `
const f = (n: int) => {
  let sum: int = 0;
  for (let i: int = 0; i < n; i++) {
    if (i === 1) continue;
    sum += i;
  }
  return sum;
};
return [f(4), f(0)];`,
        },
        empty_body: {
          run: `
let i: int = 0;
for (; i < 5; i++) {}
return i;`,
        },
        name_hidden_in_the_body: {
          run: `
const out: int[] = [];
for (let i: int = 0; i < 3; i++) {
  let i: int = 50;
  i += 1;
  out.append(i);
}
return out;`,
        },
        ...conditions(
          (c) => `for (; ${c}; ) return 1;
return 0;`,
        ),
        whole_number_without_a_type: {
          run: `
const out: number[] = [];
for (let i = 0; i < 3; i++) out.append(i / 2);
return out;`,
        },
        fraction_added_to_an_int: {
          run: `
const out: number[] = [];
for (let i: int = 0; i < 2 && out.size() < 4; i += 0.5) out.append(i);
return out;`,
          status: 'warned',
          says: 'may have a fraction',
          gives: [0, 0, 0, 0],
        },
        number_in_text: {
          status: 'differs',
          gives: '0.01.02.0',
          doc: 'caveats: Text of a value',
          run: `
let text = '';
for (let i: number = 0; i < 3; i++) text += str(i);
return text;`,
        },
        backwards_while_removing: {
          run: `
const list: int[] = [1, 2, 3, 4];
for (let i = list.size() - 1; i >= 0; i--) if (list[i]! % 2 === 0) list.remove_at(i);
return list;`,
        },
        beyond_32_bits: {
          run: `
let n: int = 0;
for (let i: int = 2147483646; i < 2147483650; i++) n++;
return n;`,
        },
        name_of_a_file_variable: {
          top: "import { after } from './st_for_file';",
          run: 'return after();',
          files: {
            st_for_file: `
let i: int = 70;
export function after(): int {
  for (let i: int = 0; i < 3; i++) {}
  return i;
}
`,
          },
        },
        in_every_kind_of_function: everywhere(`let sum: int = 0;
  for (let i: int = 0; i < 4; i++) {
    if (i === 1) continue;
    sum += i;
  }
  return sum;`),
      },
    },
  },
};
