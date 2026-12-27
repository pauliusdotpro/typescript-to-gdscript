import type { Area } from '../feature.ts';
import { everywhere } from './statements-traps.ts';

/** `n` and `t` note that they ran, and give their argument back. */
const LOG = `
  log: string[] = [];
  n(x: int): int {
    this.log.append(str(x));
    return x;
  }
  t(x: string): string {
    this.log.append(x);
    return x;
  }`;

export const simpleStatements: Area = {
  title: 'Blocks and simple statements',
  section: 'syntax',
  features: {
    st_block: {
      name: 'Block `{ }`, with its own scope',
      cases: {
        basic: {
          run: `
let a: int = 1;
{
  let b = a + 1;
  a = b * 2;
}
return a;`,
        },
        shadowing: {
          run: `
let x: int = 1;
{
  let x: int = 2;
  x += 1;
  {
    let x = 'inner';
    this.t(x);
  }
  this.n(x);
}
this.n(x);
return this.log;`,
          members: LOG,
        },
        shadowing_a_parameter: {
          run: 'return this.f(1);',
          members: `
  f(x: int): int[] {
    const out: int[] = [];
    if (x === 1) {
      const x = 5;
      out.append(x);
    }
    out.append(x);
    return out;
  }`,
        },
        shadowing_from_the_outer_one: {
          run: `
let x: int = 1;
const y = x;
{
  let x = y + 10;
  x += 1;
  return [x, y];
}`,
        },
        same_name_in_neighbours: {
          run: `
const out: unknown[] = [];
{
  const a = 1;
  out.append(a);
}
{
  const a = 'two';
  out.append(a);
}
if (out.size() === 2) {
  const a = [3];
  out.append(a);
} else {
  const a = 4;
  out.append(a);
}
return out;`,
        },
        name_after_the_block: {
          run: `
{
  let a: int = 1;
  a += 1;
}
let a = 'x';
return a;`,
        },
        fresh_in_each_round: {
          run: `
const out: unknown[] = [];
for (let i: int = 0; i < 2; i++) {
  {
    let v: any;
    out.append(v == null);
    v = i;
  }
}
return out;`,
        },
        renamed_name_is_taken: {
          run: `
let x: int = 1;
let x2: int = 20;
{
  let x: int = 3;
  let x3: int = 4;
  x2 += x + x3;
}
return [x, x2];`,
        },
        shadowing_in_a_lambda: {
          run: `
let x: int = 1;
const f = (y: int) => {
  let x = y * 2;
  x += 1;
  return x;
};
return [f(5), x];`,
        },
        lambda_reads_the_shadowed_one: {
          run: `
let x: int = 1;
const f = () => x;
{
  let x: int = 2;
  const g = () => x;
  return [f(), g(), x];
}`,
        },
        shadowing_in_a_short_property: {
          run: `
let hp: int = 1;
{
  let hp: int = 2;
  const o = { hp };
  return o;
}`,
        },
        empty: {
          run: `
{}
{
  // nothing
}
return 1;`,
        },
        name_of_a_file_variable: {
          top: "import { after } from './st_block_file';",
          run: 'return after();',
          files: {
            st_block_file: `
let level: int = 70;
export function after(): int {
  {
    let level: int = 1;
    level += 1;
  }
  return level;
}
`,
          },
        },
        name_of_an_imported_class: {
          top: "import { $C_Foe } from './st_block_foe';",
          run: `
{
  const $C_Foe = 1;
}
return new $C_Foe().hp;`,
          files: {
            st_block_foe: `
export class $C_Foe extends RefCounted {
  hp: int = 3;
}
`,
          },
        },
        in_every_kind_of_function: everywhere(
          `let x: int = 1;
  {
    let x: int = 2;
    x += 1;
  }
  return x;`,
          { inDefault: false },
        ),
        in_a_lambda_that_is_a_default: {
          run: 'return this.f();',
          members: `
  f(
    g: () => int = () => {
      let x: int = 1;
      {
        let x: int = 2;
        x += 1;
      }
      return x;
    },
  ): int {
    return g();
  }`,
        },
      },
    },
    st_expression_statement: {
      name: 'Expression as a statement',
      cases: {
        call: {
          run: `
this.n(1);
(this.n(2));
return this.log;`,
          members: LOG,
        },
        value_without_effect: {
          run: `
const a = 1;
a;
a + 1;
'text';
[a];
return a;`,
        },
        and_as_an_if: {
          run: `
const on: boolean = true, off: boolean = false;
on && this.n(1);
off && this.n(2);
off || this.n(3);
return this.log;`,
          members: LOG,
        },
        ternary_of_calls: {
          run: `
const on: boolean = this.log.size() === 0;
on ? this.n(1) : this.n(2);
!on ? this.n(3) : this.n(4);
return this.log;`,
          members: LOG,
        },
        and_with_a_method_without_result: {
          run: `
const on: boolean = this.hp > 0;
on && this.hit();
return this.hp;`,
          members: `
  hp: int = 3;
  hit(): void {
    this.hp -= 1;
  }`,
        },
        ternary_of_methods_without_result: {
          run: `
const on: boolean = this.hp > 0;
on ? this.hit() : this.heal();
return this.hp;`,
          members: `
  hp: int = 3;
  hit(): void {
    this.hp -= 1;
  }
  heal(): void {
    this.hp += 1;
  }`,
        },
        chain_over_lines: {
          run: `
const list: int[] = [3, 1, 2];
list
  .filter((x) => x > 1)
  .map((x) => this.n(x));
return this.log;`,
          members: LOG,
        },
        and_with_an_assignment: {
          run: `
const on: boolean = this.hp === 0;
on && (this.hp = 5);
return this.hp;`,
          members: '  hp: int = 0;',
        },
        and_with_an_append: {
          run: `
const list: int[] = [];
const on: boolean = list.size() === 0;
on && list.append(1);
return list;`,
        },
        getter: {
          run: `
this.tick;
this.tick;
return this.ticks;`,
          members: `
  ticks: int = 0;
  get tick(): int {
    this.ticks += 1;
    return this.ticks;
  }`,
        },
        calls_inside_a_value_that_is_dropped: {
          run: `
this.n(1) + this.n(2);
!this.n(3);
[this.n(4)];
\`\${this.n(5)}\`;
return this.log;`,
          members: LOG,
        },
        chain_of_calls_with_calls: {
          run: `
this.add(1).add(this.n(20)).add(this.n(30));
return this.log;`,
          members: `${LOG}
  add(x: int): this {
    this.n(x);
    return this;
  }`,
        },
        optional_call: {
          run: `
const done: (() => void) | null = this.done;
done?.();
return 1;`,
          members: '  done: (() => void) | null = null;',
        },
        in_every_kind_of_function: everywhere(`const list: int[] = [2, 1];
  list.append(3);
  return list;`),
      },
    },
    st_empty_statement: {
      name: 'Empty statement `;`',
      cases: {
        alone: {
          run: `
let a: int = 1;;
;
a += 1;
return a;`,
        },
        loop_body: {
          run: `
while (this.n(this.log.size()) < 3);
for (let i: int = 0; this.n(i) < 1; i++);
return this.log;`,
          members: LOG,
        },
        after_else: {
          run: `
let a: int = 0;
if (a === 1) a = 2;
else;
a += 5;
return a;`,
        },
        only_statement: {
          run: `
const f = () => {
  ;
};
f();
return 1;`,
        },
        body_of_for_of: {
          run: `
for (const x of this.make());
return this.log;`,
          members: `${LOG}
  make(): int[] {
    return [this.n(1), this.n(2)];
  }`,
        },
        after_a_block_and_a_return: {
          run: `
{
  this.n(1);
};
if (this.log.size() === 1) {
  return this.log;;
};
return 0;`,
          members: LOG,
        },
        in_every_kind_of_function: everywhere(`let i: int = 0;;
  for (; i < 3; i++);
  ;
  return i;`),
      },
    },
    st_debugger: {
      name: '`debugger`',
      cases: {
        basic: {
          run: `
let a: int = 1;
debugger;
a += 1;
return a;`,
        },
        only_statement_of_a_branch: {
          run: `
let a: int = 1;
if (a === 2) debugger;
else {
  debugger;
}
return a;`,
        },
        in_a_lambda: {
          run: `
const f = () => {
  if (this.off) {
    debugger;
  }
};
f();
return 1;`,
          members: '  off: boolean = false;',
        },
        in_a_loop_and_a_switch: {
          run: `
let n: int = 0;
for (const x of [1, 2]) {
  switch (x) {
    case 1:
      debugger;
      continue;
    default:
      n += x;
  }
  debugger;
}
return n;`,
        },
        in_every_kind_of_function: everywhere(`debugger;
  return 1;`),
      },
    },
    st_with: {
      name: '`with`',
      note: 'Modules never have it in JavaScript either. Name the object.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'WithStatement',
          js: false,
          run: `
const o = { a: 1 };
with (o) {
  return a;
}`,
        },
      },
    },
  },
};
