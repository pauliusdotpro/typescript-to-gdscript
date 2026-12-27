//# sw_float
  run(): any { const out: string[] = []; const n: number = 1; switch (n) { case 1: out.append('one'); default: out.append('def'); } return out; }
//# sw_fall
  run(): any { const out: string[] = []; const k: int = 1; switch (k) { case 1: out.append('one'); case 2: out.append('two'); break; case 3: out.append('three'); } return out; }
//# sw_fall_nobreak
  run(): any { const out: string[] = []; for (let k = 0; k < 4; k += 1) { switch (k) { case 1: out.append('one'); case 2: out.append('two'); case 3: out.append('three'); } } return out; }
//# sw_lastbreak
  run(): any { const out: string[] = []; const k: int = 1; switch (k) { case 1: out.append('one'); break; case 2: out.append('two'); break; } return out; }
//# sw_call_case
  f(): int { return 2; }
  run(): any { const out: string[] = []; const k: int = 2; switch (k) { case this.f(): out.append('f'); return out; } out.append('none'); return out; }
//# sw_expr_case
  run(): any { const a: int = 1; const k: int = 2; switch (k) { case a + 1: return 'sum'; } return 'none'; }
//# sw_true
  run(): any { const hp: int = 5; switch (true) { case hp > 10: return 'high'; case hp > 3: return 'mid'; default: return 'low'; } }
//# sw_var_case
  run(): any { const a: int = 2; const k: int = 2; switch (k) { case a: return 'a'; } return 'none'; }
//# sw_scope
  run(): any { const out: string[] = []; const k: int = 2; switch (k) { case 1: let x: string; x = 'a'; out.append(x); case 2: x = 'b'; out.append(x); } return out; }
//# sw_default_mid
  run(): any { const out: string[] = []; for (const k of [1, 2, 3]) { switch (k) { case 1: out.append('1'); return out; default: out.append('d'); case 2: out.append('2'); } } return out; }
//# sw_array
  run(): any { const a = [1]; const b = [1]; switch (a) { case b: return 'same'; } return 'diff'; }
//# sw_break_if
  run(): any { const out: string[] = []; const k: int = 1; switch (k) { case 1: if (k == 1) break; out.append('x'); } return out; }
//# sw_noname
  run(): any { const s: string = 'a'; switch (s) { case `a`: return 'tpl'; } return 'none'; }
//# sw_neg
  run(): any { const s: int = -1; switch (s) { case -1: return 'neg'; } return 'none'; }
//# sw_not
  run(): any { const s: boolean = false; switch (s) { case !true: return 'f'; } return 'none'; }
//# do_while
  run(): any { let i: int = 0; do { i += 1; } while (i < 3); return i; }
//# for_twice
  run(): any { const out: any[] = []; for (let i: int = 0; i < 2; i++) out.append(i); for (let i: int = 5; i < 7; i++) out.append(i); return out; }
//# for_two_steps
  run(): any { const out: any[] = []; for (let i: int = 0, j: int = 5; i < j; i++, j--) out.append(i + j); return out; }
//# for_shadow
  run(): any { const out: any[] = []; const i: int = 9; for (let i: int = 0; i < 2; i++) out.append(i); out.append(i); return out; }
//# block_scopes
  run(): any { const out: any[] = []; { const a: int = 1; out.append(a); } { const a: int = 2; out.append(a); } return out; }
//# for_closure
  run(): any { const fs: any[] = []; for (let i: int = 0; i < 3; i++) fs.append(() => i); const out: any[] = []; for (const f of fs) out.append((f as () => int)()); return out; }
//# for_body_const
  run(): any { const out: any[] = []; for (let i: int = 0; i < 3; i++) { if (i == 1) continue; const k = i * 2; out.append(k); } return out; }
//# for_cont_in_switch
  run(): any { const out: any[] = []; for (let i: int = 0; i < 4; i++) { switch (i) { case 1: continue; case 2: out.append('two'); } out.append(i); } return out; }
//# loop_let_reset
  run(): any { const out: any[] = []; let n: int = 0; while (n < 3) { let s: int | undefined; if (n == 0) s = 5; out.append(s == null ? -1 : s); n += 1; } return out; }
//# loop_let_reset2
  run(): any { const out: any[] = []; let n: int = 0; while (n < 3) { let s: any; if (n == 0) s = 5; out.append(s == null ? -1 : s); n += 1; } return out; }
//# label
  run(): any { let c: int = 0; outer: for (let i: int = 0; i < 3; i++) { for (let j: int = 0; j < 3; j++) { if (j == 1) continue outer; c += 1; } } return c; }
//# try_catch
  run(): any { try { throw new Error('x'); } catch (e) { return 'caught'; } finally { print('f'); } }
//# throw_only
  run(): any { const a: int = 1; if (a == 1) throw 'x'; return a; }
//# try_nothing
  run(): any { try { return 1; } finally { print('f'); } }
//# nested_fn
  run(): any { function f(n: int): int { return n <= 1 ? 1 : n * f(n - 1); } return f(4); }
//# rec_arrow
  run(): any { const f = (n: int): int => (n <= 1 ? 1 : n * f(n - 1)); return f(4); }
//# rec_arrow_let
  run(): any { let f: any = null; f = (n: int): any => (n <= 1 ? 1 : n * f(n - 1)); return f(4); }
//# mutual_arrow
  run(): any { const even = (n: int): boolean => (n == 0 ? true : odd(n - 1)); const odd = (n: int): boolean => (n == 0 ? false : even(n - 1)); return even(4); }
//# late_capture
  run(): any { let x: int = 1; const f = () => x; x = 5; return f(); }
//# gen
  *g() { yield 1; yield 2; }
  run(): any { const out: any[] = []; for (const x of this.g()) out.append(x); return out; }
//# using_decl
  run(): any { using x = { a: 1 } as any; return 1; }
//# var_hoist
  run(): any { if (true) { var x: int = 3; } return x; }
//# var_redecl
  run(): any { var x: int = 3; var x: int = 4; return x; }
//# var_loop
  run(): any { for (var i: int = 0; i < 3; i++) {} return i; }
//# var_forof
  run(): any { for (var i of [1, 2, 3]) {} return i; }
//# var_before
  run(): any { x = 3; var x: int; return x; }
//# static_block
  static a: int = 1; static b: int = 0; static { this.b = this.a + 1; }
  run(): any { return StaticBlock.b; }
//# unreachable
  run(): any { return 1; print('x'); }
//# missing_ret
  f(a: int): int { while (true) { if (a > 2) return a; a += 1; } }
  g(a: 'x' | 'y'): int { switch (a) { case 'x': return 1; case 'y': return 2; } }
  run(): any { return [this.f(0), this.g('y')]; }
//# implicit_ret
  f(a: int): int | void { if (a > 2) return a; }
  g(a: int) { if (a > 2) return a; return; }
  run(): any { return [this.f(0) == null, this.g(1) == null, this.g(4)]; }
//# const_no_ret
  f(a: int): int { if (a > 2) { return a; } else { return 0; } }
  run(): any { return this.f(1); }
//# iter_custom
  run(): any { const out: any[] = []; for (const x of new It()) out.append(x); return out; }
//# iter_mutate
  run(): any { const a: int[] = [1, 2, 3]; const out: any[] = []; for (const x of a) { if (x < 3) a.append(x + 10); out.append(x); if (out.size() > 9) return 'inf'; } return out; }
//# iter_erase
  run(): any { const a: int[] = [1, 2, 3, 4]; const out: any[] = []; for (const x of a) { if (x == 2) a.remove_at(0); out.append(x); } return out; }
//# unreach_after_loop
  run(): any { for (;;) { break; } return 1; }
//# empty_loop
  run(): any { let i: int = 0; while (i++ < 3); return i; }
//# comma
  run(): any { let a: int = 1; a = (a + 1, 5); return a; }
//# sw_in_loop_break
  run(): any { let n: int = 0; while (true) { switch (n) { case 3: return 'out'; default: n += 1; } } }
//# sw_block_case
  run(): any { const k: int = 1; const out: any[] = []; switch (k) { case 1: { out.append(1); break; } case 2: { out.append(2); } } return out; }
//# sw_block_fall
  run(): any { const k: int = 1; const out: any[] = []; switch (k) { case 1: { out.append(1); } case 2: { out.append(2); } } return out; }
