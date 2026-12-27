//# json_switch nojs
  run(): any { const d = JSON.parse_string('{"kind": 1}') as { kind: int }; switch (d.kind) { case 1: return 'one'; default: return 'default'; } }
//# json_enum_switch nojs
import { } from './json_switch';
export namespace JsonEnumSwitch { export enum Kind { A, B } }
export class JsonEnumSwitch extends RefCounted {
  run(): any { const d = JSON.parse_string('{"kind": 1}') as { kind: JsonEnumSwitch.Kind }; switch (d.kind) { case JsonEnumSwitch.Kind.B: return 'B'; default: return 'default'; } }
}
//# json_if_eq nojs
  run(): any { const d = JSON.parse_string('{"kind": 1}') as { kind: int }; return d.kind === 1; }
//# div_switch
  run(): any { const a: float = 6; switch (a / 2) { case 3: return 'three'; default: return 'default'; } }
//# lit_union_switch
  run(): any { const lv: 1 | 2 | 3 = this.pick(); switch (lv) { case 1: return 'a'; case 2: return 'b'; default: return 'c'; } }
  pick(): 1 | 2 | 3 { return 2; }
//# round_switch
  run(): any { const x: float = 1.6; switch (round(x)) { case 2: return 'two'; default: return 'default'; } }
//# param_switch
  g(n: number): string { switch (n) { case 0: return 'zero'; case 1: return 'one'; } return 'many'; }
  run(): any { return [this.g(0), this.g(1), this.g(2)]; }
//# case_underscore
  run(): any { const _: int = 3; const k: int = 4; switch (k) { case _: return 'matched'; } return 'none'; }
//# case_ternary
  run(): any { const c: boolean = true; const k: int = 4; switch (k) { case c ? 4 : 5: return 'matched'; } return 'none'; }
//# case_index
  run(): any { const c: int[] = [4]; const k: int = 4; switch (k) { case c[0]: return 'matched'; } return 'none'; }
//# case_dictread
  run(): any { const c: any = { a: 4 }; const o: { a: int } = c; const k: int = 4; switch (k) { case o.a: return 'matched'; } return 'none'; }
//# case_new_obj
  run(): any { const k = { a: 1 }; const j = { a: 1 }; switch (k) { case j: return 'matched'; } return 'none'; }
//# lambda_break_leak
  run(): any { const out: any[] = []; for (const x of [1, 2, 3]) { const f = () => { for (const y of [1, 2]) { if (y == 2) break; out.append(y); } }; f(); if (x == 2) break; } return out; }
//# rec_field
  f: (n: int) => int = (n) => (n <= 1 ? 1 : n * this.f(n - 1));
  run(): any { return this.f(5); }
//# sym_iter
  run(): any { const out: any[] = []; for (const x of new SymIter()) out.append(x); return out; }
  *[Symbol.iterator]() { yield 1; }
//# gd_iter nojs
  i: int = 0;
  _iter_init(_a: any[]): boolean { this.i = 0; return this.i < 3; }
  _iter_next(_a: any[]): boolean { this.i += 1; return this.i < 3; }
  _iter_get(_a: any): any { return this.i; }
  run(): any { const out: any[] = []; for (const x of this as any) out.append(x); return out; }
//# sym_iter_plain
  [Symbol.iterator](): any { return null; }
  run(): any { return 1; }
//# async_gen
  async *g() { yield 1; }
  run(): any { return 1; }
//# for_await_gen
  async run(): Promise<any> { const out: any[] = []; for await (const x of [1, 2]) out.append(x); return out; }
//# optional_catch
  run(): any { try { print(1); } catch { return 2; } return 3; }
//# getter_ret
  k: 'a' | 'b' = 'a';
  get v(): int { switch (this.k) { case 'a': return 1; case 'b': return 2; } }
  run(): any { return this.v; }
//# lambda_ret
  run(): any { const f = (k: 'a' | 'b'): int => { switch (k) { case 'a': return 1; case 'b': return 2; } }; return f('b'); }
//# nested_class_expr
  run(): any { class A { x: int = 1; } return new A().x; }
//# dowhile_nested_arrow
  run(): any { const f = () => { let i = 0; do i++; while (i < 3); return i; }; return f(); }
//# rec_arrow_untyped_field
  run(): any { let f: ((n: int) => int) | null = null; const h: { f: ((n: int) => int) | null } = { f: null }; h.f = (n: int): int => (n <= 1 ? 1 : n * h.f!(n - 1)); return h.f(4); }
//# let_outer_fn
  run(): any { let f: (n: int) => int = (n) => 0; f = (n: int): int => (n <= 1 ? 1 : n * f(n - 1)); return f(4); }
//# func_expr_name
  run(): any { const f = function fact(n: int): int { return n <= 1 ? 1 : n * fact(n - 1); }; return f(4); }
//# iife
  run(): any { return (() => { return 5; })(); }
//# async_missing
  async f(k: 'a' | 'b'): Promise<int> { switch (k) { case 'a': return 1; case 'b': return 2; } }
  async run(): Promise<any> { return await this.f('b'); }
//# sw_side_empty
  n: int = 0;
  b(): int { this.n += 1; return 1; }
  run(): any { switch (this.b()) {} return this.n; }
//# default_empty_stack
  run(): any { const k: int = 9; const out: any[] = []; switch (k) { default: case 1: out.append(1); case 2: out.append(2); } return out; }
//# default_fall_only
  run(): any { const k: int = 9; switch (k) { case 1: return 1; case 2: } return 'end'; }
//# early_const_closure
  run(): any { const out: any[] = []; const f = () => out.append(1); f(); f(); return out; }
//# loop_var_assign
  run(): any { const out: any[] = []; for (let x of [1, 2, 3]) { x += 10; out.append(x); } return out; }
//# for_closure_mut
  run(): any { const fs: any[] = []; for (let i: int = 0; i < 3; i++) { fs.append(() => i); i += 1; } const out: any[] = []; for (const f of fs) out.append((f as () => int)()); return out; }
//# for_no_cond_continue
  run(): any { let n: int = 0; for (let i: int = 0; ; i++) { if (i < 3) continue; n = i; break; } return n; }
//# throw_in_arrow
  run(): any { const f = (): int => { throw 'x'; }; return 1; }
//# return_undefined_fall
  f(a: int) { if (a > 1) return 5; }
  run(): any { return this.f(0) == null; }
//# recursion_method
  f(n: int): int { return n <= 1 ? 1 : n * this.f(n - 1); }
  run(): any { return this.f(5); }
//# labeled_block
  run(): any { a: { if (true) break a; } return 1; }
//# error_subclass
  run(): any { const e = new RangeError('x'); return 1; }
//# dict_mut_iter
  run(): any { const d: Dictionary<string, int> = { a: 1, b: 2 }; const out: any[] = []; for (const k of d.keys()) { d.erase(k); out.append(k); } return out; }
