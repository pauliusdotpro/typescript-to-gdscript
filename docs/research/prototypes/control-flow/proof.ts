// TypeScript side: what JS gives. The .gd twin (lab/proof.gd) holds the proposed lowering of each function.
type L = any[];
const out: Record<string, any> = {};
const P: Record<string, (l: L) => any> = {
  do_while(l) { let i = 0; do { i += 1; if (i === 2) continue; if (i === 5) break; l.push(i); } while ((l.push('c'), i < 9)); return i; },
  label_continue(l) { outer: for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) { if (j === 1 && i === 1) continue outer; if (i === 2) break outer; l.push([i, j]); } l.push('end' + i); } l.push('after'); },
  label_while_sw(l) { let n = 0; loop: while (true) { n++; switch (n) { case 1: continue; case 2: l.push('two'); break; case 3: continue loop; case 4: break loop; } l.push(n); } l.push('out'); },
  label_block(l) { a: { l.push(1); for (const x of [1, 2]) { if (x === 2) break a; l.push('x' + x); } l.push('never'); } l.push('after'); },
  sw_fall(l) { for (let k = 0; k < 5; k++) { switch (k) { case 1: l.push('one'); case 2: l.push('two'); if (l.length > 6) break; l.push('tail'); break; default: l.push('def'); case 3: l.push('three'); } l.push('|'); } },
  sw_lazy_cases(l) { const c = (v: any) => { l.push('c' + v); return v; }; switch (c(2)) { case c(1): l.push('A'); break; case c(2): l.push('B'); break; case c(3): l.push('C'); break; default: l.push('D'); } },
  sw_float(l) { for (const n of [1.0, 2.0, 2.5]) switch (n) { case 1: l.push('one'); break; case 2: l.push('two'); break; default: l.push('other'); } },
  sw_ret_break(l) { const g = (k: number, q: boolean) => { switch (k) { case 1: if (q) break; return 'r1'; case 2: return 'r2'; } return 'end'; }; l.push(g(1, true), g(1, false), g(2, true), g(3, true)); },
  sw_break_continue(l) { for (let i = 0; i < 4; i++) { switch (i) { case 0: if (l.length === 0) break; l.push('no'); break; case 1: continue; case 2: for (;;) { break; } l.push('two'); } l.push(i); } },
  nested_fn(l) { l.push(even(6)); let base = 10; function even(n: number): boolean { return n === 0 ? true : odd(n - 1); } function odd(n: number): boolean { return n === 0 ? false : even(n - 1); } const add = (function add2(n: number): number { return n === 0 ? base : 1 + add2(n - 1); }); l.push(add(3), [1, 2].map(add)); },
  nested_fn_mut(l) { let count = 0; function visit(n: number) { count++; if (n > 0) { visit(n - 1); visit(n - 1); } } visit(3); l.push(count); },
  var_hoist(l) { l.push(x === undefined); if (true) { var x: any = 3; } l.push(x); for (var i = 0; i < 3; i++) {} l.push(i); var x: any = 4; l.push(x); for (var k of [5, 6]) {} l.push(k!); },
  gen_basic(l) { function* g(n: number) { for (let i = 0; i < n; i++) { l.push('p' + i); yield i; } l.push('end'); } for (const x of g(3)) l.push(x); for (const x of g(9)) { if (x === 1) break; } },
  gen_finally(l) { function* g() { try { yield 1; yield 2; } finally { l.push('fin'); } } for (const x of g()) { l.push(x); break; } for (const x of g()) l.push(x); },
  gen_deleg(l) { function* inner() { yield 'a'; yield 'b'; return 'r'; } function* g(): any { const r = yield* inner(); l.push(r); yield* ['c', 'd']; } for (const x of g()) l.push(x); },
  gen_send(l) { function* g(): any { let s = 0; while (true) { const v = yield s; if (v === null) return 'done'; s += v; } } const it = g(); l.push(it.next().value, it.next(5).value, it.next(6).value); const e = it.next(null); l.push(e.value, e.done); },
  gen_recursive(l) { const tree = { v: 2, l: { v: 1 }, r: { v: 3 } }; function* walk(t: any): any { if (!t) return; yield* walk(t.l); yield t.v; yield* walk(t.r); } for (const x of walk(tree)) l.push(x); },
  try_nested(l) { const f = (n: number) => { if (n < 0) throw new Error('neg'); return n; };
    const g = (n: number) => { for (let i = 0; i < 3; i++) { try { l.push(f(n + i)); if (i === 1) continue; if (n === 5) return 'ret'; } catch (e: any) { l.push(e.message); if (n === -9) break; } finally { l.push('fin' + i); } l.push('tail' + i); } return 'end'; };
    l.push(g(0)); l.push(g(-1)); l.push(g(5)); l.push(g(-9)); },
  try_rethrow(l) { const f = () => { try { throw new Error('a'); } catch (e: any) { throw new Error(e.message + 'b'); } finally { l.push('fin'); } }; try { f(); l.push('no'); } catch (e: any) { l.push(e.message); } },
  try_order(l) { const f = (n: number) => { l.push('f' + n); if (n === 2) throw new Error('two'); return n; }; try { l.push(f(1) + f(2) * f(3)); } catch { l.push('caught'); } try { const b = f(1) === 0 && f(2) === 2; l.push(b); } catch { l.push('no'); } },
  try_finally_override(l) { const f = () => { try { throw new Error('x'); } finally { return 'fin wins'; } }; l.push(f()); },
  using_basic(l) { const R = (n: string) => { l.push('open ' + n); return { n, [Symbol.dispose]() { l.push('close ' + n); } }; }; const f = (q: boolean) => { using a = R('a'); if (q) { using b = R('b'); l.push('in ' + b.n); return a.n; } using c = R('c'); return c.n; }; l.push(f(true), f(false)); },
  static_order(l) { class S { static a = 1; static { l.push(this.a); this.a = 5; } static b = this.a + 1; static { l.push(this.b); } } l.push(S.a, S.b); },
};
for (const k in P) { const l: L = []; const r = P[k](l); out[k] = [r ?? null, l]; }
for (const k in out) console.log(k + ' ' + JSON.stringify(out[k]));
