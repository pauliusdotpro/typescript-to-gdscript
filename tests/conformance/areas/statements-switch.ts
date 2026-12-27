import type { Area } from '../feature.ts';
import { everywhere } from './statements-traps.ts';
import { inner } from './classes-source.ts';
import { switchPatterns, switchSubjects } from './statements-switch-cases.ts';

const LOG = `
  log: string[] = [];
  n(x: int): int {
    this.log.append(str(x));
    return x;
  }
  ok(x: int, yes: boolean): boolean {
    this.log.append(str(x));
    return yes;
  }`;

export const switches: Area = {
  title: 'Switch',
  section: 'syntax',
  features: {
    st_switch: {
      name: '`switch`',
      note: 'Leave out `break`: a `case` ends without one and never runs into the next. Switch on an `int`, an enum or a string.',
      cases: {
        break_at_the_end_of_a_case: {
          run: `
const x: int = 1;
switch (x) {
  case 1:
    this.n(1);
    break;
  default:
    this.n(2);
}
return this.log;`,
          members: LOG,
        },
        ...switchSubjects,
        ...switchPatterns,
        int: {
          run: 'return [this.f(1), this.f(2), this.f(7)];',
          members: `
  f(x: int): string {
    switch (x) {
      case 1:
        return 'one';
      case 2:
        return 'two';
      default:
        return 'many';
    }
  }`,
        },
        string: {
          run: "return [this.f('a'), this.f(`b`), this.f('A')];",
          members: `
  f(x: string): int {
    switch (x) {
      case 'a':
        return 1;
      case \`b\`:
        return 2;
    }
    return 0;
  }`,
        },
        enum: {
          ...inner(
            `
  export enum Mode {
    IDLE,
    RUN = 5,
    JUMP,
  }`,
            'return [this.f($C.Mode.IDLE), this.f($C.Mode.RUN), this.f($C.Mode.JUMP)];',
            `
  f(mode: $C.Mode): int {
    switch (mode) {
      case $C.Mode.IDLE:
        return 10;
      case $C.Mode.RUN:
        return 20;
      case $C.Mode.JUMP:
        return 30;
    }
  }`,
          ),
        },
        break_at_the_end_of_the_last_case: {
          run: `
const x: int = 1;
switch (x) {
  case 1: {
    this.n(1);
    break;
  }
}
return this.log;`,
          members: LOG,
        },
        break_in_the_middle: {
          run: `
const x: int = 1;
switch (x) {
  case 1:
    if (this.log.size() === 0) break;
    this.n(1);
}
return this.log;`,
          members: LOG,
        },
        fallthrough: {
          status: 'warned',
          says: 'This case runs into the next one',
          gives: ['1'],
          run: `
const x: int = 1;
switch (x) {
  case 1:
    this.n(1);
  case 2:
    this.n(2);
  default:
    this.n(3);
}
return this.log;`,
          members: LOG,
        },
        cases_share_a_body: {
          run: 'return [1, 2, 3, 4].map((x) => this.f(x));',
          members: `
  f(x: int): string {
    switch (x) {
      case 1:
      case 2:
        return 'low';
      case 3:
      default:
        return 'high';
    }
  }`,
        },
        default_in_the_middle: {
          run: 'return [1, 2, 3].map((x) => this.f(x));',
          members: `
  f(x: int): string {
    switch (x) {
      case 1:
        return 'one';
      default:
        return 'other';
      case 2:
        return 'two';
    }
  }`,
        },
        default_shares_its_body_with_a_later_case: {
          run: 'return [1, 2, 3].map((x) => this.f(x));',
          members: `
  f(x: int): string {
    switch (x) {
      default:
      case 1:
        return 'one or other';
      case 2:
        return 'two';
    }
  }`,
        },
        only_default: {
          run: `
switch (this.n(4)) {
  default:
    this.n(5);
}
return this.log;`,
          members: LOG,
        },
        no_match: {
          run: `
switch (this.n(4)) {
  case 1:
    this.n(1);
}
return this.log;`,
          members: LOG,
        },
        without_cases: {
          run: `
switch (this.n(1)) {
}
return this.log;`,
          members: LOG,
        },
        empty_last_case: {
          run: `
const out: string[] = [];
for (const x of [1, 2, 3]) {
  switch (x) {
    case 1:
      out.append('one');
      continue;
    case 2:
  }
  out.append('after');
}
return out;`,
        },
        subject_runs_once: {
          run: `
switch (this.n(3)) {
  case 1:
    return 'one';
  case 2:
    return 'two';
  case 3:
    return this.log;
}
return 'none';`,
          members: LOG,
        },
        same_name_in_two_cases: {
          run: `
const out: int[] = [];
for (const x of [1, 2]) {
  switch (x) {
    case 1: {
      const v = x * 10;
      out.append(v);
      continue;
    }
    default: {
      const v = x * 100;
      out.append(v);
    }
  }
}
return out;`,
        },
        nested: {
          run: `
const out: string[] = [];
for (const a of [1, 2]) {
  for (const b of [1, 2]) {
    switch (a) {
      case 1:
        switch (b) {
          case 1:
            out.append('1-1');
            continue;
        }
        out.append('1-x');
        continue;
      default:
        out.append('2-' + str(b));
    }
  }
}
return out;`,
        },
        in_a_lambda: {
          run: `
const f = (x: int): string => {
  switch (x) {
    case 1:
      return 'one';
    default:
      return 'other';
  }
};
return [f(1), f(2)];`,
        },
        in_every_kind_of_function: everywhere(`const x: int = 2;
  switch (x) {
    case 1:
      return 'one';
    case 2:
      return 'two';
  }
  return 'none';`),
        after_an_await: {
          async: true,
          run: `
switch (await this.f()) {
  case 3:
    return 'three';
}
return 'none';`,
          members: `
  async f(): Promise<int> {
    return 3;
  }`,
        },
      },
    },
  },
};
