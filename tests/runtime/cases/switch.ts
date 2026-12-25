import type { CaseSource } from '../case.ts';

export const switches: Record<string, CaseSource> = {
  sw_basic: {
    run: `
let r: string[] = [];
for (let i of range(4)) { switch (i) { case 0: r.append('z'); continue; case 1: r.append('o'); continue; default: r.append('d'); } }
return r;`,
  },
  sw_stacked: {
    run: 'return [this.f(1), this.f(2), this.f(3), this.f(9)];',
    members: `
  f(x: int): string {
    switch (x) {
      case 1:
      case 2:
        return 'a';
      case 3:
        return 'b';
    }
    return 'c';
  }`,
  },
  sw_default_middle: {
    run: 'return [this.f(1), this.f(2), this.f(3)];',
    members: `
  f(x: int): string {
    switch (x) {
      case 1:
        return 'a';
      default:
        return 'd';
      case 2:
        return 'b';
    }
  }`,
  },
  sw_default_stacked: {
    run: 'return [this.f(1), this.f(2), this.f(3)];',
    members: `
  f(x: int): string {
    switch (x) {
      case 1:
      default:
        return 'd';
      case 2:
        return 'b';
    }
  }`,
  },
  sw_fallthrough: {
    run: `
switch (1 as int) {
  case 1:
    this.t('a');
  case 2:
    this.t('b');
}
return this.log;`,
    members: `
  log: string[] = [];
  t(n: string): void {
    this.log.append(n);
  }`,
    expect: ['a'],
    doc: 'caveats: switch becomes match',
  },
  sw_break_rejected: {
    run: `
switch (1 as int) {
  case 1:
    this.t('a');
    break;
  case 2:
    this.t('b');
}
return this.log;`,
    members: `
  log: string[] = [];
  t(n: string): void {
    this.log.append(n);
  }`,
    reported: 'converter',
  },
  sw_in_loop: {
    run: `
for (let i = 0; i < 5; i++) {
  switch (i) {
    case 1:
      continue;
    case 3:
      return this.log;
    default:
      this.t(str(i));
  }
  this.t('e');
}
return this.log;`,
    members: `
  log: string[] = [];
  t(n: string): void {
    this.log.append(n);
  }`,
  },
  sw_loop_in_case: {
    run: `
let x: int = 1;
switch (x) {
  case 1:
    for (let i of range(5)) {
      if (i === 1) continue;
      if (i === 3) break;
      this.t(str(i));
    }
    this.t('after');
}
return this.log;`,
    members: `
  log: string[] = [];
  t(n: string): void {
    this.log.append(n);
  }`,
  },
  sw_nested: {
    run: `
let out: int[] = [];
for (let a of [1, 2]) for (let b of [1, 2]) {
  switch (a) {
    case 1:
      switch (b) {
        case 1:
          out.append(11);
          continue;
        default:
          out.append(19);
          continue;
      }
    default:
      out.append(90 + b);
  }
}
return out;`,
  },
  sw_string: {
    run: `
let s = 'b';
switch (s) {
  case 'a':
    return 1;
  case 'b':
    return 2;
}
return 3;`,
  },
  sw_number_float: {
    run: `
let n: number = 1;
switch (n) {
  case 1:
    return 'hit';
}
return 'miss';`,
    expect: 'miss',
    doc: 'caveats: switch becomes match',
  },
  sw_negative: {
    run: `
let n: int = -1;
switch (n) {
  case -1:
    return 'neg';
  case 1:
    return 'pos';
}
return 'none';`,
  },
  sw_null: {
    run: `
let n: RefCounted | null = null;
switch (n) {
  case null:
    return 'null';
}
return 'none';`,
  },
  sw_local_case: {
    run: `
let lim: int = 3; let v: int = 3;
switch (v) {
  case lim:
    return 'hit';
}
return 'miss';`,
  },
  sw_expr_case: {
    run: `
let lim: int = 3; let v: int = 4;
switch (v) {
  case lim + 1:
    return 'hit';
}
return 'miss';`,
    reported: 'godot',
  },
  sw_true: {
    run: `
let v: int = 4;
switch (true) {
  case v > 5:
    return 'big';
  case v > 3:
    return 'mid';
}
return 'small';`,
    reported: 'godot',
  },
  sw_field_case: {
    run: `
let v: int = 3;
switch (v) {
  case this.lim:
    return 'hit';
}
return 'miss';`,
    members: '  lim: int = 3;',
  },
  sw_field_case_shadow: {
    run: 'return this.f(5, 3);',
    members: `
  lim: int = 3;
  f(lim: int, v: int): string {
    switch (v) {
      case this.lim:
        return 'field';
      case lim:
        return 'param';
    }
    return 'none';
  }`,
    reported: 'converter',
  },
  sw_nested_field_case: {
    run: 'return this.f(7);',
    namespace: `
  export class Cfg extends RefCounted {
    limit: int = 7;
  }`,
    members: `
  limit: int = 1;
  cfg: $C.Cfg = new $C.Cfg();
  f(v: int): string {
    switch (v) {
      case this.cfg.limit:
        return 'cfg';
      case this.limit:
        return 'own';
    }
    return 'none';
  }`,
    js: false,
    expect: 'cfg',
  },
  sw_eval_once: {
    run: `
switch (this.next()) {
  case 5:
    return 'x';
  case 1:
    return ['one', this.n];
}
return 'none';`,
    members: `
  n: int = 0;
  next(): int {
    this.n += 1;
    return this.n;
  }`,
  },
  sw_empty_block_case: {
    run: `
let r = 'none';
switch (1 as int) {
  case 1: {
  }
  case 2:
    r = 'two';
}
return r;`,
    expect: 'none',
    doc: 'transform-rules: switch → match',
  },
  sw_trailing_empty: {
    run: `
let r = 'none';
switch (2 as int) {
  case 1:
    r = 'one';
  case 2:
}
return r;`,
  },
  sw_enum: {
    run: `
let s: $C.S = $C.S.B;
switch (s) {
  case $C.S.A:
    return 'a';
  case $C.S.B:
    return 'b';
}
return '?';`,
    namespace: '  export enum S { A, B }',
    reported: 'typescript',
  },
  sw_field_forof_shadow: {
    run: `
let v: int = 3; let r: string[] = [];
for (let lim of [1, 2]) { switch (v) { case this.lim: r.append('field'); default: r.append('d' + str(lim)); } }
return r;`,
    members: '  lim: int = 3;',
    reported: 'converter',
  },
  sw_getter_case: {
    run: `
let v: int = 3;
switch (v) {
  case this.lim:
    return 'hit';
}
return 'miss';`,
    members: `
  get lim(): int {
    return 3;
  }`,
  },
  sw_other_obj_field: {
    run: `
let o = new $C(); o.lim = 3; let v: int = 3;
switch (v) {
  case o.lim:
    return 'hit';
}
return 'miss';`,
    members: '  lim: int = 1;',
  },
  sw_static_field_shadow: {
    run: 'return this.f(1);',
    members: `
  static lim: int = 3;
  f(lim: int): string {
    switch (3 as int) {
      case $C.lim:
        return 'static';
    }
    return 'none';
  }`,
    reported: 'converter',
  },
};

export const ifBlocks: Record<string, CaseSource> = {
  if_chain: {
    run: `
let r: string[] = [];
for (let x of [1, 2, 3, 4]) { if (x === 1) r.append('a'); else if (x === 2) r.append('b'); else if (x === 3) { r.append('c'); } else r.append('d'); }
return r;`,
  },
  if_dangling_else: {
    run: `
let r: string[] = [];
for (let a of [true, false]) for (let b of [true, false]) { if (a) if (b) r.append('ab'); else r.append('a'); }
return r;`,
  },
  bl_bare_block: {
    run: `
let r: int = 1;
{ let y: int = 5; r += y; }
return r;`,
  },
  bl_bare_block_shadow: {
    run: `
let x: int = 1;
{ let x: int = 2; this.n = x; }
return [x, this.n];`,
    members: '  n: int = 0;',
  },
  bl_nested_shadow: {
    run: `
let x: int = 1;
if (x) { let x: int = 2; this.n = x; }
return [x, this.n];`,
    members: '  n: int = 0;',
  },
  bl_param_shadow: {
    run: `
let xs: int[] = [1, 2]; let x: int = 9;
let ys = xs.map((x: int) => x * 2);
return [x, ys];`,
  },
  bl_multi_decl: {
    run: `
let a: int = 1, b: int = a + 1, d = 'x';
return [a, b, d];`,
  },
  bl_empty_fn: {
    run: `
this.f();
return 1;`,
    members: '  f(): void {}',
  },
  bl_block_lambda_in_if: {
    run: `
let a: int[] = [1, 5];
if (a.any((x: int) => { return x > 3; })) return 'yes';
return 'no';`,
    js: false,
    expect: 'yes',
  },
  bl_block_lambda_in_while: {
    run: `
let a: int[] = [1, 5]; let n: int = 0;
while (a.any((x: int) => { return x > 3; })) { a.pop_back(); n++; }
return n;`,
    js: false,
    expect: 1,
  },
};
