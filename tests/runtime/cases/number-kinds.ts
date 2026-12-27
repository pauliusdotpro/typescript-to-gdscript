import type { CaseSource } from '../case.ts';

/** Ints and floats: what an operator gives, whatever way a number came. */
export const numberKinds: Record<string, CaseSource> = {
  nu_divided_everywhere: {
    run: `
const n: int = 7; const list: int[] = [7]; const d: Record<string, int> = { a: 7 };
const f = (x: int) => x / 2; const o = { half: n / 2, all: [n / 2, n / 4] };
return [n / 2, list[0]! / 2, d['a']! / 2, f(7), o, n / list[0]! / 2, -n / 2, n / -2, (n + 1) / 3, 7 / n / 2, 0xf / 2, 1_0 / 4];`,
  },
  nu_divided_by_an_expression: {
    run: `
const a: int = 7, b: int = 2, c: int = 3;
return [a / (b + c), (a - b) / (b * c), a / b / c, a / (b / c), a - b / c, a * b / c, a / b * c, 1 / (a - c), -(a / b), a / -b];`,
  },
  nu_into_an_int: {
    run: `
const a: int = 7; const half: int = a / 2; const list: int[] = [a / 2]; let x: int = 1; x = a / 3;
return [half, list, x, this.f(a / 2), this.g(), [10, 20, 30, 40][a / 2], (a / 2) | 0, ~~(a / 2), int(a / 2), int(-a / 2), 1 << a / 4];`,
    members: `
  f(n: int): int { return n; }
  g(): int { return 9 / 2; }`,
    js: false,
    expect: [3, [3], 2, 3, 4, 40, 3, 3, 3, -3, 2],
  },
  nu_bits_of_a_float: {
    run: `
let x: float = 7.9; let y = 7.9; const z: int = 5;
x |= 0; y &= 6;
return [x, y, 7.9 | 0, ~~-7.9, (z / 2) | 0, z & 4.5, 2.9 << 1, ~2.5, (x + 0.5) ^ 1];`,
  },
  nu_remainder: {
    run: `
let f: float = 7.5; const n: int = 7; const list: float[] = [5.5, -5.5]; const o: { x: float } = { x: 5.5 };
const r = f % 2; f %= 2; o.x %= 2;
return [r, f, o.x, n % 4, -n % 4, n % 2.5, list[1]! % 2, n / 2 % 2, (n % 4) / 2];`,
  },
  nu_powers: {
    run: `
const n: int = 3; const m: int = -2; let p: int = 2; let q = 2;
p **= 3; q **= -1;
return [2 ** n, 2 ** m, 10 ** -2, n ** 2, (-n) ** 3, 2 ** (n - 4), p, q, 1.5 ** 2];`,
  },
  nu_compound: {
    run: `
let a = 7; a /= 2; let b = 7; b -= 0.5; b /= 2; let c: float = 7; c /= 2; let k = 1; k += 1; k *= 3;
const o = { n: 7, f: 0.5 }; o.n /= 2; o.f += 1; const list = [7]; list[0]! /= 2; const d: Record<string, number> = { a: 7 }; d['a']! /= 4;
return [a, b, c, k / 4, o, list, d['a']];`,
  },
  nu_locals: {
    run: `
let i = 0; for (; i < 3; i++) {}
let s = 1; const add = () => { s += 0.5; return s; }; add();
let t = 5; if (i > 2) t = 2.5;
let u = 5; u = u - 1; u = u % 3;
return [i / 2, i % 2, t / 2, u / 2, u % 2];`,
  },
  nu_mapped_types: {
    run: `
const p: Pick<Hero, 'hp'> = { hp: 7 }; const o: Omit<Hero, 'hp' | 'list'> = { speed: 3, name: 'a' };
const e: Partial<Hero> = { speed: 3 }; const s: Hero['speed'] = 3; const r: Record<'a' | 'b', Hero['speed']> = { a: 3, b: 5 };
const l: Hero['list'] = [1, 2]; const t: [Hero['speed'], int] = [3, 3]; const w: { [K in keyof Hero]: Hero[K] } = { hp: 3, speed: 3, name: '', list: [3] };
return [p.hp / 2, o.speed / 2, e.speed! / 2, s / 2, r.a / 2, l[1]! / 4, t[0] / 2, t[1] / 2, w.hp / 2, w.list[0]! / 2];`,
    top: `type Hero = { hp: int; speed: float; name: string; list: float[] };`,
  },
  nu_generics: {
    run: `
const a = this.same(3) / 2; const b = this.pick(3, 4) / 8; const c = this.first([3, 4]) / 2; const n: int = 3; const m: float = 3;
return [a, b, c, this.same(n) / 2, this.same(m) / 2, this.same<float>(3) / 2, [1, 2, 4].reduce((p, q) => p + q, 0) / 2, this.same(2.5) % 2];`,
    members: `
  same<T>(x: T): T { return x; }
  pick<T>(a: T, b: T): T { return a ? a : b; }
  first<T>(list: T[]): T { return list[0]!; }`,
  },
  nu_choices: {
    run: `
const n: int = 3; const f: float = 2.5; const yes = n > 2;
return [(yes ? n : f) / 2, (yes ? 1 : 2) / 4, (n > 2 ? n / 2 : 0) * 2, (yes ? n : f) % 2, yes ? n / 2 : n];`,
  },
  nu_fields: {
    run: `
this.count += 1; this.half = this.count / 2; $C.total = 7;
return [this.half, this.count / 4, $C.total / 2, this.ro / 2, this.size / 2];`,
    members: `
  count = 4; half = 0; static total = 1; readonly ro = 3;
  get size() { return 5; }`,
  },
  nu_enums: {
    run: `const e: $C.E = $C.E.B; return [e / 2, $C.E.B / 2, e % 2, (e + 1) / 3, $C.K / 2, e | 4];`,
    namespace: `  export enum E { A, B = 3 }\n  export const K = 5;`,
    js: false,
    expect: [1.5, 1.5, 1, 4 / 3, 2.5, 7],
  },
  nu_minus_zero: {
    run: `const a = -0, b: float = -0, l = [-0], n: int = 0; return [a, b, l, 1 / a < 0, { z: -0 }, n];`,
  },
  nu_literals: {
    run: `
const a: Record<string, int> = { a: 1e3, b: 5e0 }; const s = 0.00000012345678901234567; const big = 123456789012345678901234567890;
return [a, 1e3 / 3, s * 1e7, .5, 5., 1.0, 0.1 + 0.2, 1e21 / 1e20, big / 1e29, 1.7976931348623157e308];`,
  },
  nu_keys: {
    run: `
const names: Record<int, string> = { 1: 'a', 2: 'b', 1e1: 'c' }; const by: Record<float, string> = { 1: 'x', 0.5: 'y' };
const two: float = 2, one: int = 1; const shape: { 1: string; 2: string } = { 1: 'p', 2: 'q' };
return [names[int(two)], names[one], names[10], by[one], by[0.5], by[two / 2], one in by, shape[1]];`,
  },
  nu_by_zero: {
    run: `const n: int = 5, z: int = 0; const nan = z / z; return [n / z, -n / z, nan === nan, 0 / n];`,
  },
  nu_any: {
    run: `const a: any = 7, b: any = 2; const n: int = 7; return [a / 2, a / b, n / b, a / n, 7 / b];`,
  },
  nu_engine_kinds: {
    run: `
const n: int = 5; const v = Vector2(3, n / 2); const i = Vector2i(7, 5);
return [max(n, 3) / 2, abs(-n) / 2, clamp(n, 0, 3) / 2, floor(n) / 2, lerp(1, 4, 0.5), v.x / 2, v.y, i.x / 2, i.x / i.y, floori(n / 2), roundi(n / 2), [1, 2, 3].size() / 2];`,
    js: false,
    expect: [2.5, 2.5, 1.5, 2.5, 2.5, 1.5, 2.5, 3.5, 1.4, 2, 3, 1.5],
  },
};
