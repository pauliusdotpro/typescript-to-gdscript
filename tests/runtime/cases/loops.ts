import type { CaseSource } from '../case.ts';

export const loops: Record<string, CaseSource> = {
  fo_basic: {
    run: `
let s: int = 0;
for (let i = 0; i < 5; i++) s += i;
return s;`,
  },
  fo_step: {
    run: `
let r: int[] = [];
for (let i = 10; i > 0; i -= 3) r.append(i);
return r;`,
  },
  fo_modified_index: {
    run: `
let r: int[] = [];
for (let i = 0; i < 10; i++) { r.append(i); if (i % 3 === 0) i += 2; }
return r;`,
  },
  fo_continue: {
    run: `
let r: int[] = [];
for (let i = 0; i < 6; i++) { if (i % 2) continue; r.append(i); }
return r;`,
  },
  fo_continue_nested: {
    run: `
let r: int[] = [];
for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) { if (j === 1) continue; if (i === 1) break; r.append(i * 10 + j); } if (i === 1) continue; r.append(100 + i); }
return r;`,
  },
  fo_no_parts: {
    run: `
let i: int = 0;
for (;;) { i++; if (i > 4) break; }
return i;`,
  },
  fo_multi_init: {
    run: `
let r: int = 0;
for (let i = 0, n = 4; i < n; i++) r += n;
return r;`,
  },
  fo_comma_step: {
    run: `
let r: int = 0;
for (let i = 0, j = 5; i < j; i++, j--) r++;
return r;`,
    reported: 'converter',
  },
  fo_two_same_var: {
    run: `
let r: int = 0;
for (let i = 0; i < 3; i++) r += i;
for (let i = 0; i < 3; i++) r += i;
return r;`,
  },
  fo_outer_var_init: {
    run: `
let i: int = 9;
for (i = 0; i < 3; i++) {}
return i;`,
  },
  fo_body_lambda: {
    run: `
let fs: (() => int)[] = [];
for (let i = 0; i < 3; i++) fs.append(() => i);
let r: int[] = [];
for (let f of fs) r.append(f());
return r;`,
  },
  fo_cond_reeval: {
    run: `
let a: int[] = [1];
for (let i = 0; i < a.size(); i++) { if (a.size() < 5) a.append(i); }
return a;`,
  },
  of_array: {
    run: `
let s = '';
for (const x of ['a', 'b']) s += x;
return s;`,
  },
  of_range: {
    run: `
let r: int[] = [];
for (let i of range(2, 8, 2)) { i += 1; r.append(i); }
for (let i of range(3, 0, -1)) r.append(i);
return r;`,
  },
  of_existing_var: {
    run: `
let x: int = -1;
for (x of [1, 2, 3]) {}
return x;`,
    reported: 'converter',
  },
  of_existing_var_break: {
    run: `
let found: string = 'none';
for (found of ['a', 'b', 'c']) { if (found === 'b') break; }
return found;`,
    reported: 'converter',
  },
  of_existing_field: {
    run: `
for (this.cur of [1, 2, 3]) {}
return this.cur;`,
    members: '  cur: int = 0;',
    reported: 'converter',
  },
  of_existing_param: {
    run: 'return this.f(7);',
    members: `
  f(x: int): int {
    for (x of [1, 2]) {}
    return x;
  }`,
    reported: 'converter',
  },
  of_mutating: {
    run: `
let a: int[] = [1, 2]; let n: int = 0;
for (let x of a) { n += 1; if (a.size() < 6) a.append(x + 2); }
return [n, a];`,
  },
  of_keys: {
    run: `
let d = { a: 1, b: 2 }; let r: string[] = [];
for (let k of d.keys()) r.append(k);
return r;`,
  },
  of_dict_direct: {
    run: `
let d = { a: 1 }; let r: unknown[] = [];
for (let k of d) r.append(k);
return r;`,
    reported: 'typescript',
  },
  of_string_direct: {
    run: `
let r: string[] = [];
for (let ch of 'abc') r.append(ch);
return r;`,
    reported: 'typescript',
  },
  of_await: {
    run: `
let r: int = 0;
for await (let x of [1, 2]) r += x;
return r;`,
    async: true,
  },
  of_await_signal: {
    run: `
this.fire();
let got: int[] = [];
for await (let s of [this.a, this.b]) got.append(s);
return got;`,
    members: `
  a = gd.signal<[v: int]>();
  b = gd.signal<[v: int]>();
  async fire() {
    let tree = gd.as(Engine.get_main_loop(), SceneTree)!;
    await tree.process_frame;
    this.a.emit(5);
    await tree.process_frame;
    this.b.emit(6);
  }`,
    async: true,
    js: false,
    expect: [5, 6],
  },
  wh_basic: {
    run: `
let i: int = 0; let r: int[] = [];
while (true) { i++; if (i === 2) continue; if (i > 4) break; r.append(i); }
return r;`,
  },
  wh_do: {
    run: `
let i: int = 0;
do { i++; } while (i < 3);
return i;`,
    reported: 'converter',
  },
  wh_assign_cond: {
    run: `
let a: int[] = [1, 2, 3]; let x: int | null = null; let n: int = 0;
while ((x = a.pop_back()) !== null) n += x;
return n;`,
    reported: 'converter',
  },
  lo_uninit_in_loop: {
    run: `
let r: unknown[] = [];
for (let i of range(3)) { let x: int | null; if (i === 0) { x = 5; } else { x = null; } r.append(x); }
return r;`,
  },
  lo_uninit_any_in_loop: {
    run: `
let r: unknown[] = [];
for (let i of range(3)) { let x: any; if (i === 0) x = 5; r.append(x); }
return r;`,
  },
  lo_forin: {
    run: `
let d = { a: 1 }; let r: string[] = [];
for (let k in d) r.append(k);
return r;`,
    reported: 'converter',
  },
  lo_label: {
    run: `
let n: int = 0;
outer: for (let i of range(3)) { for (let j of range(3)) { if (j === 1) continue outer; n++; } }
return n;`,
    reported: 'converter',
  },
  lo_empty_stmt: {
    run: `
let i: int = 0;;
if (i === 0) { i = 4; };
while (i < 3) ;
return i;`,
  },
  fo_float_step: {
    run: `
let r: float[] = [];
for (let i = 0; i < 1; i += 0.25) r.append(i);
return r;`,
  },
  fo_return_inside: {
    run: `
for (let i = 0; i < 5; i++) { if (i === 3) return i; }
return -1;`,
  },
  fo_continue_in_lambda_loop: {
    run: `
let f = () => { let r: int[] = []; for (let i = 0; i < 4; i++) { if (i === 1) continue; r.append(i); } return r; };
return f();`,
  },
  fo_continue_else: {
    run: `
let r: int[] = [];
for (let i = 0; i < 4; i++) if (i === 1) continue; else r.append(i);
return r;`,
  },
  wh_cond_side_effect: {
    run: `
let r: int[] = [];
while (this.next() < 4) r.append(this.n);
return r;`,
    members: `
  n: int = 0;
  next(): int {
    this.n += 1;
    return this.n;
  }`,
  },
  fo_i_then_forof_i: {
    run: `
let r: int = 0;
for (let i = 0; i < 2; i++) r += i;
for (let i of [5]) r += i;
return r;`,
  },
  fo_sibling_blocks: {
    run: `
let r: int = 0;
if (r === 0) { for (let i = 0; i < 2; i++) r += 1; } else { for (let i = 0; i < 2; i++) r += 5; }
return r;`,
  },
};
