import type { CaseSource } from '../case.ts';

export const scopes: Record<string, CaseSource> = {
  sc_scope: {
    run: `
const out: int[] = [];
for (let i = 0; i < 2; i++) { const x = i; out.append(x); } for (let i = 5; i < 7; i++) { const x = i * 2; out.append(x); const f = () => { const x = 100; return x + i; }; out.append(f()); } { const x = 9; out.append(x); } const x = 7;
{ const x = 8; out.append(x); } out.append(x);
return out;`,
    js: false,
    expect: [0, 1, 10, 105, 12, 106, 9, 8, 7],
  },
  sc_scope2: {
    run: `return [this.f(1), this.f(-1), this.g(3)];`,
    members: `
f(a: int): int { if (a > 0) { const a = 5; return a; } return a; } g(x: int): int { const h = (x: int) => { let y = x; for (const x of [1, 2]) y += x; return y; }; return h(x) + x; }`,
    js: false,
    expect: [5, -1, 9],
  },
  sc_scope_match: {
    run: `
const v: any = [1, 2];
const x: int = 5;
let r: int = 0;
gd.match(v, [(x: any, y: any) => ({ match: [x, y], when: x < y, do: () => { r = x * 10 + y; const z = 3; r += z; } })]);
const z = 4;
return [r, x, z];`,
    js: false,
    expect: [15, 5, 4],
  },
  sc_scope_switch: {
    run: `
const k: int = 2;
let r: int = 0;
switch (k) { case 1: { const v = 1; r = v; } case 2: { const v = 2; r = v; } } for (const v of [5]) r += v;
return r;`,
    js: false,
    expect: 7,
  },
  sc_under: {
    run: `
let n: int = 0;
for (const _ of range(2)) for (const _ of range(3)) n++;
const h = (_: int) => 1;
const _unused = 3;
return [n, h(1), _unused, this.f(1, 2)];`,
    members: `f(_: int, __: int): int { return __; }`,
    js: false,
    expect: [6, 1, 3, 2],
  },
  sc_short_local: {
    run: `
const out: unknown[] = [];
for (let i = 0; i < 1; i++) out.append({ i });
for (let i = 3; i < 4; i++) { out.append({ i }); out.append(\`\${i}\`); } return out;`,
    js: false,
    expect: [{ i: 0 }, { i: 3 }, '3'],
  },
  sc_fold: {
    run: `
const a: int = 0;
const b = a * 2;
const c = 4;
const d = c - 4;
return [a !== 0 ? 1 / a : -1, b ? 5 % b : -2, 8 / c, d === 0 ? 0 : 9 / (d + 0)];`,
    js: false,
    expect: [-1, -2, 2, 0],
  },
  sc_empty: {
    run: `
;let i: int = 0;;
while (i < 3) { i++; ; };
for (;;) { break; } ;
return i;`,
    js: false,
    expect: 3,
  },
  sc_v13: {
    run: `
const a: int[] = [];
for (const x of range(10, 0, -3)) a.append(x);
for (let i = 10; i > 0; i -= 4) a.append(i);
for (let i: int = 0, n = a.size(); i < n; i++) a[i]! *= 2;
return a;`,
    js: false,
    expect: [20, 14, 8, 2, 20, 12, 4],
  },
  sc_tail_while: {
    run: `return [this.f(), this.g()];`,
    members: `
f(): int { let i: int = 0; while (true) { i++; if (i > 3) return i; } }  g(): int { for (;;) { return 1; } }`,
    js: false,
    expect: [4, 1],
  },
  sc_exhaust_enum: {
    run: `return this.f($C.E.B);`,
    members: `
f(e: $C.E): string { switch (e) { case $C.E.A: return 'a'; case $C.E.B: return 'b'; } }`,
    namespace: `export enum E { A, B }`,
    js: false,
    expect: 'b',
  },
  sc_const_div_zero_guard: {
    run: `
const n: int = 0;
return n !== 0 ? 5 / n : -1;`,
    js: false,
    expect: -1,
  },
  sc_underscore_for: {
    run: `
let n: int = 0;
for (const _ of range(3)) n++;
return n;`,
    js: false,
    expect: 3,
  },
  sc_underscore_lambda: {
    run: `
const f = (_: int, b: int): int => b;
return f(1, 2);`,
    js: false,
    expect: 2,
  },
  sc_semi: {
    run: `
const f = () => { return 1; };;
if (f() === 1) { print('a'); };
return f();`,
    js: false,
    expect: 1,
  },
};
