import type { Area } from '../feature.ts';
import { everywhere } from './statements-traps.ts';

export const closures: Area = {
  title: 'Closures',
  section: 'syntax',
  features: {
    st_closure: {
      name: 'Closure over the variables around it',
      cases: {
        reads_a_local: {
          run: `
const k: int = 3, name = 'a';
const f = (x: int) => name + str(x * k);
return f(4);`,
        },
        reads_a_parameter: {
          run: 'return this.times(3)(5);',
          members: `
  times(k: int): (x: int) => int {
    return (x) => x * k;
  }`,
        },
        lives_longer_than_the_method: {
          run: `
const a = this.make('a'), b = this.make('b');
return [a(1), b(2), a(3)];`,
          members: `
  make(name: string): (x: int) => string {
    const mark = '<' + name + '>';
    return (x) => mark + str(x);
  }`,
        },
        value_complete_before_it: {
          run: `
let x: int = 1;
if (x === 1) x = 5;
x *= 2;
const f = () => x;
return f();`,
        },
        written_after_it: {
          run: `
let x: int = 1;
const f = () => x;
x = 2;
return f();`,
        },
        written_inside_it: {
          run: `
let count: int = 0;
const add = () => { count += 1; };
add();
add();
return count;`,
        },
        written_inside_a_callback: {
          run: `
let sum: int = 0;
const list: int[] = [1, 2, 3];
list.map((x) => { sum += x; return x; });
return sum;`,
        },
        flag_set_in_a_callback: {
          run: `
let found = false;
const list: int[] = [1, 2, 3];
list.filter((x) => {
  if (x === 2) found = true;
  return true;
});
return found;`,
        },
        written_in_a_signal_handler: {
          js: false,
          expect: 9,
          run: `
let got: int = 0;
this.hit.connect((n) => { got += n; });
this.hit.emit(4);
this.hit.emit(5);
return got;`,
          members: '  hit = gd.signal<[n: int]>();',
        },
        counter: {
          run: `
const a = this.counter(), b = this.counter();
return [a(), a(), a(), b()];`,
          members: `
  counter(): () => int {
    let n: int = 0;
    return () => {
      n += 1;
      return n;
    };
  }`,
        },
        two_share_a_variable: {
          run: `
let v: int = 0;
const set = (x: int) => { v = x; };
const get = () => v;
set(7);
return get();`,
        },
        parameter_written: {
          run: 'return this.f(5);',
          members: `
  f(p: int): int {
    const twice = () => { p *= 2; };
    twice();
    twice();
    return p;
  }`,
        },
        nested_ones_write: {
          run: `
let n: int = 0;
const outer = () => {
  const inner = () => { n += 1; };
  inner();
  inner();
  return n;
};
return [outer(), n];`,
        },
        nested_ones_read: {
          run: `
const a: int = 1;
const f = (b: int) => {
  const c = a + b;
  return (d: int) => () => [a, b, c, d];
};
return f(2)(3)();`,
        },
        array_and_object_are_shared: {
          run: `
const list: int[] = [], o = { n: 0 };
const f = (x: int) => {
  list.append(x);
  o.n += x;
};
f(1);
list.append(50);
f(2);
return [list, o.n];`,
        },
        array_replaced_after_it: {
          run: `
let list: int[] = [1];
const size = () => list.size();
list = [1, 2, 3];
return size();`,
        },
        field_is_shared: {
          run: `
const add = () => { this.n += 1; };
add();
this.n += 10;
add();
return this.n;`,
          members: '  n: int = 0;',
        },
        variable_of_for_of: {
          run: `
const fs: (() => int)[] = [];
for (const x of [1, 2, 3]) {
  const y = x * 10;
  fs.append(() => x + y);
}
return fs.map((f) => f());`,
        },
        variable_of_for: {
          run: `
const fs: (() => int)[] = [];
for (let i: int = 0; i < 3; i++) fs.append(() => i);
return fs.map((f) => f());`,
        },
        variable_of_for_written_in_the_body: {
          run: `
const fs: (() => int)[] = [];
for (let i: int = 0; i < 6; i++) {
  fs.append(() => i);
  i += 1;
}
return fs.map((f) => f());`,
        },
        variable_of_for_written_in_the_closure: {
          run: `
const fs: (() => int)[] = [];
for (let i: int = 0; i < 2; i++) {
  fs.append(() => {
    i += 10;
    return i;
  });
}
return [fs[0]!(), fs[0]!(), fs[1]!()];`,
        },
        local_of_the_body_written: {
          run: `
const fs: (() => int)[] = [];
for (const x of [1, 2]) {
  let sum: int = x;
  fs.append(() => {
    sum += 1;
    return sum;
  });
}
return [fs[0]!(), fs[0]!(), fs[1]!()];`,
        },
        sum_over_a_while: {
          run: `
const fs: (() => int)[] = [];
let sum: int = 0, i: int = 0;
while (i < 3) {
  fs.append(() => sum);
  sum += 1;
  i += 1;
}
return fs.map((f) => f());`,
        },
        part_of_a_vector_written: {
          js: false,
          expect: 9,
          run: `
const v = Vector2(1, 2);
const f = () => { v.x = 9; };
f();
return v.x;`,
        },
        result_kept_after_the_first_call: {
          run: `
const once = (make: () => int) => {
  let made: int | null = null;
  return () => {
    if (made === null) made = make();
    return made;
  };
};
const get = once(() => {
  this.calls += 1;
  return 5;
});
get();
get();
return this.calls;`,
          members: '  calls: int = 0;',
        },
        number_captured: {
          run: `
const a: number = 3, b = 1.5;
const f = () => [a / 2, b / 2];
return f();`,
        },
        whole_number_in_any_captured: {
          run: `
const a: any = 3;
const f = () => a / 2;
return f();`,
        },
        name_of_a_field: {
          run: `
const count: int = 5;
const f = () => count + this.count;
return f();`,
          members: '  count: int = 1;',
        },
        changed_while_it_waits: {
          async: true,
          js: false,
          expect: [1, 2],
          run: `
let x: int = 1;
const seen: int[] = [], tree = gd.as(Engine.get_main_loop(), SceneTree)!;
const f = async () => {
  seen.append(x);
  await tree.process_frame;
  seen.append(x);
};
f();
x = 2;
await tree.process_frame;
await tree.process_frame;
return seen;`,
        },
        in_every_kind_of_function:
          everywhere(`const a: int = 1, list: int[] = [];
  const f = (b: int) => { list.append(a + b); };
  f(1);
  f(2);
  return list;`),
      },
    },
    st_closure_order: {
      name: 'Variable that a call in the same expression changes',
      cases: {
        operand: {
          run: `
let n: int = 1;
const f = () => { n += 10; return n; };
return [n + f(), n * 2 + f() - n, f() + n];`,
        },
        argument_and_element: {
          run: `
let n: int = 1;
const f = () => { n += 1; return n; };
const g = (a: int, b: int, c: int) => [a, b, c];
return [g(n, f(), n), [n, f(), n], { a: n, b: f(), c: n }];`,
        },
        compound_assignment: {
          run: `
let n: int = 1;
const f = () => { n = 100; return 5; };
n += f();
const first = n;
n = n + f() + n;
return [first, n];`,
        },
        assignment_as_a_value: {
          run: `
let n: int = 1, m: int = 0;
const f = () => n * 10 + m;
return [f(), (n = 5), f(), (m = n = 2), f(), n++, f(), ++m, f()];`,
        },
        condition_and_choice: {
          run: `
let n: int | null = null, calls: int = 0;
const set = () => { calls += 1; n = calls; return calls; };
const a = n ?? set(), b = n ?? set();
n = null;
n ??= set();
n ??= set();
const c = calls > 1 && set() > 2 ? calls : -1;
return [a, b, n, c, calls];`,
        },
        text: {
          run: `
let s = 'a';
const f = () => { s += 'b'; return s; };
return [\`\${s} \${f()} \${s}\`, s + f() + s];`,
        },
        index: {
          run: `
let i: int = 0;
const next = () => i++;
const list: int[] = [10, 20, 30, 40];
list[next()] = next();
list[i] = next() + i;
return [list, list[i]! + next(), i];`,
        },
        loop_condition: {
          run: `
let left: int = 3;
const take = () => left--;
const seen: int[] = [];
while (take() > 0 && left < 10) seen.append(left);
for (let i: int = 0; i < left + 4; i++) { seen.append(i); if (i === 1) left--; }
return [seen, left];`,
        },
        array_that_is_replaced: {
          run: `
let list: int[] = [1];
const swap = () => { const old = list; list = [7, 8]; return old.size(); };
return [list.size() + swap() + list.size(), list];`,
        },
      },
    },
  },
};
