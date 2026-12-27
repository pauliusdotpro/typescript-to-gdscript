import type { Area } from '../feature.ts';

export const literalsLexical: Area = {
  title: 'Comments, names and layout',
  section: 'syntax',
  features: {
    op_lex_line_comment: {
      name: 'Line comments `// a`',
      cases: {
        places: {
          run: `
// before
let a: int = 1; // after
let list = [
  1, // one
  // alone
  2,
];
if (a > 0) {
  // only a comment
}
for (let i of range(2)) {
  // only a comment
}
let f = () => {
  // first
  return a; // last
};
let s = 'http://x'; // // # twice
return [a, list, f(), s];
// end`,
          members: '  // in the class\n  n: int = 1; // after a field',
          top: '// License\n// # hash',
        },
        only_a_comment: {
          run: `
this.nothing();
return 1;`,
          members: `
  nothing(): void {
    // todo
  }`,
        },
      },
    },
    op_lex_block_comment: {
      name: 'Block comments `/* a */`',
      cases: {
        places: {
          run: `
/* before */
let a: int = 1 /* one */ + /* two */ 2;
/* several
   lines */
let b = this.add(/* a */ 1, 2 /* b */);
if (/* yes */ a > 0 /* no */) /* then */ a += 1; /* else */ else a = 0;
return [a, /* x */ b, [/* empty */], { /* k */ k: /* v */ 1 }];`,
          members: `
  /* in the class */
  add(a: int, /* c */ b: int): int {
    return a /* + */ + b;
  }`,
        },
        text_in_it: {
          run: `
let n: int = 1;
/* """
n = 99
""" \\ // # ' " \\u12 */
return n;`,
        },
      },
    },
    op_lex_semicolon_insertion: {
      name: 'Automatic semicolon insertion',
      cases: {
        none_written: {
          run: `
let a: int = 1
let b: int = 2
a = b
++b
let list = [1, 2]
let s = 'x' +
  'y'
if (a > 1) { a = 5 } else { a = 6 }
return [a, b, list, s]`,
          members: `
  n: int = 1
  f(): int { return 1 }`,
        },
        lines_that_go_on: {
          run: `
let f = (x: int) => x
let list = [10, 20, 30]
let r = f
(2)
let e = list
[1]
let sum = r
  + 1
  - 5
let long = list
  .size()
return [r, e, sum, long]`,
        },
        after_return: {
          run: 'return this.f() == null;',
          members: `
  // @ts-ignore
  f(): any {
    return
    // @ts-ignore
    5;
  }`,
        },
      },
    },
    op_lex_hashbang: {
      name: 'Hashbang `#!/usr/bin/env node`',
      test262: ['hashbang'],
      cases: {
        first_line: {
          file: `#!/usr/bin/env node
export class $C extends RefCounted {
  run(): unknown {
    return 1;
  }
}
`,
          js: false,
          expect: 1,
        },
      },
    },
    op_lex_use_strict: {
      name: "`'use strict'`",
      note: 'TypeScript code is always strict.',
      cases: {
        file_and_method: {
          run: `
'use strict';
return 1;`,
          top: "'use strict';",
          status: 'refused',
          by: 'converter',
          says: 'Top-level statement outside class',
        },
        method: {
          run: `
'use strict';
return 1;`,
        },
      },
    },
    op_lex_identifiers: {
      name: 'Names of variables and members',
      note: 'Words of GDScript, such as `func` or `signal`, can’t be names.',
      cases: {
        ordinary: {
          run: `
let _a: int = 1; let a1: int = 2; let camelCase: int = 3; let A: int = 4; let a: int = 5; let __: int = 6;
return [_a, a1, camelCase, A, a, __, this._x, this.X, this.x];`,
          members: '  _x: int = 1;\n  X: int = 2;\n  x: int = 3;',
        },
        unicode: {
          run: `
let größe: int = 1; let 日本: int = 2; let π: float = 3.5;
return [größe, 日本, π, this.é(), { ñ: 1 }.ñ];`,
          members: `
  é(): int {
    return 4;
  }`,
        },
        dollar_sign: {
          run: `
let $x: int = 1;
return $x;`,
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
        },
        dollar_sign_member: {
          run: 'return this.$x;',
          members: '  $x: int = 1;',
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
        },
        words_of_typescript: {
          run: `
let of: int = 1; let get: int = 2; let type: int = 3; let from: int = 4; let async: int = 5;
return [of, get, type, from, async, this.delete(), this.new];`,
          members: `
  new: int = 6;
  delete(): int {
    return 7;
  }`,
        },
        words_of_gdscript: {
          run: `
let func: int = 1; let pass: int = 2;
return func + pass;`,
        },
        self: {
          run: `
let self = this;
return self.n;`,
          members: '  n: int = 1;',
        },
        shadowing: {
          run: `
let x: int = 1; let r: int[] = [];
if (x === 1) { let x: int = 2; r.append(x); { let x: int = 3; r.append(x); } r.append(x); }
let f = (x: int) => x * 10;
r.append(x); r.append(f(4)); r.append(x);
return r;`,
        },
        own_members: {
          run: `
let n: int = 1; let go = 2; let count = 3; let f = (n: int, go: int) => n + go + this.n;
this.n = n + 5;
return [n, go, count, this.n, this.go(), $C.count, f(1, 1), { n, go: this.go(), count: $C.count }];`,
          members: `
  static count: int = 7;
  n: int = 0;
  go(): int {
    let n: int = 9;
    return n + this.n;
  }`,
        },
        godot_functions: {
          run: `
let print = 1; let range = 2; let floor = 3; let PI = 4; let node = 5; let position = 6;
return [print, range, floor, PI, node, position];`,
        },
      },
    },
    op_lex_identifier_escape: {
      name: 'Escapes in names `\\u0061b`',
      cases: {
        places: {
          run: String.raw`
let \u0061b: int = 1; let \u{63}d: int = 2;
return [ab, \u0061b, cd, this.\u006e, { \u0061b }.ab];`,
          members: '  n: int = 5;',
        },
        object_key: {
          run: String.raw`
let d = { \u0078: 3 };
return d.x == null;`,
        },
      },
    },
    op_lex_white_space: {
      name: 'White space and line ends',
      test262: ['u180e'],
      cases: {
        kinds: {
          run: 'let\ta\u00a0=\u20031;\u2028let b\ufeff=\u30002;\u2029return\u000b[a,\u000cb];',
        },
        line_ends: { run: 'let a = 1;\r\nlet s = `x\r\ny`;\rreturn [a, s];' },
        indentation: {
          run: `
        let a = 1;
  if (a) {
                a = 2;
 a += 1; }
\t \treturn a;`,
        },
        one_line: {
          run: 'let r: int[] = []; for (let i of range(3)) { if (i === 1) continue; r.append(i); } if (r) { r.append(9); } return r;',
          status: 'refused',
          by: 'converter',
          says: 'An array is always true',
        },
        not_white_space: {
          run: 'let a = 1;\u180ereturn a;',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: 'Invalid character',
        },
      },
    },
  },
};
