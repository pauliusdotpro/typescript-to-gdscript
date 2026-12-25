import type { CaseSource } from '../case.ts';

export const strings: Record<string, CaseSource> = {
  st_escapes: {
    run: "return ['a\\nb', 'tab\\tq', 'q\"q', \"s's\", 'b\\\\n', 'it\\'s', \"d\\\"d\", '\\u0041'];",
  },
  st_escapes_len: { run: "return [len('a\\nb'), len('\\t'), len('a\\\\')];" },
  st_cr: { run: "return [len('a\\rb'), len('\\r\\n')];" },
  st_cr_dq: { run: 'return [len("a\\rb"), len("\\r\\n")];' },
  st_hex_sq: { run: "return '\\x41';" },
  st_hex_dq: { run: 'return "\\x41";' },
  st_ucp_sq: { run: "return '\\u{1F600}';" },
  st_ucp_dq: { run: 'return "\\u{1F600}";' },
  st_nul: { run: "return len('a\\0b');", reported: 'converter' },
  st_vtab: { run: 'return [\'\\b\\f\\v\', "\\b\\f\\v"];' },
  st_unknown_escape_sq: { run: "return '\\d\\-';" },
  st_unknown_escape_dq: { run: 'return "\\d";' },
  st_bell_dq: { run: 'return "\\a";' },
  st_line_cont: {
    run: `
return 'ab\\
cd';`,
  },
  st_unicode: {
    run: `
let é = 'ñ→日本😀';
return é + '✓';`,
  },
  st_bidi: { run: "return len('a\\u202Eb');" },
  st_tpl_basic: {
    run: `
let n: int = 3; let s = 'x';
return \`\${s} has \${n} items\`;`,
  },
  st_tpl_escapes: {
    run: `
let n: int = 3;
return [\`a\\tb\${n}\\n"q" \\\\ \\\`t\\\` \\\${x}\`, \`plain "q" \\\\d\`];`,
  },
  st_tpl_multiline: {
    run: `
let n: int = 3;
return \`l1 \${n}
  l2
\\tl3\`;`,
  },
  st_tpl_nested: {
    run: `
let n: int = 3;
return \`a\${\`b\${n}c\`}d\`;`,
  },
  st_tpl_expr: {
    run: `
let n: int = 3;
return \`\${n * 2 + 1}|\${n > 2 && n < 5}|\${n}\${n}\`;`,
  },
  st_tpl_float: {
    run: `
let n: float = 3;
return \`\${n}\`;`,
    expect: '3.0',
    doc: 'transform-rules: strings and template literals',
  },
  st_tpl_null: {
    run: `
let n: RefCounted | null = null;
return \`\${n}\`;`,
    expect: '<null>',
    doc: 'transform-rules: strings and template literals',
  },
  st_tpl_shadow_str: {
    run: `
let str = 'S'; let n: int = 1;
return \`\${str}-\${n}\`;`,
  },
  st_tpl_param_str: {
    run: "return this.f('p');",
    members: `
  f(str: string): string {
    return \`<\${str}>\`;
  }`,
  },
  st_tpl_member_str: {
    run: 'return `v${1}`;',
    members: `
  str(x: int): string {
    return "mine";
  }`,
  },
  st_tagged: {
    run: `
let t = (s: any, n: int) => n;
return t\`a\${1}\`;`,
    reported: 'converter',
  },
  st_concat_num: { run: "return 'x' + 1;", reported: 'godot' },
  st_concat_assign: {
    run: `
let s = 'a'; s += 'b'; s += \`\${1}\`;
return s;`,
  },
  st_index: {
    run: `
let s = 'abc';
return s[1];`,
  },
  st_format_braces: { run: "return '{0} %s $x #c';" },
  st_hash_string: {
    run: `
let s = '# not comment'; // real
return s;`,
  },
  st_length_prop: {
    run: `
let s = '';
return s.length ? 'truthy' : 'falsy';`,
    reported: 'typescript',
  },
};

export const comments: Record<string, CaseSource> = {
  cm_kinds: {
    run: `
// line
/* block */
let a: int = 1; // trailing
/** doc */
let b: int = 2 /* inline */ + 1;
/* multi
   line */
return [a, b];
// end`,
  },
  cm_only: {
    run: `
if (true as boolean) {
  // nothing
}
for (let i of range(2)) {
  /* nothing */
}
return 1;`,
  },
  cm_quote_end: {
    run: `
/* say "hi" */
return 1;`,
  },
  cm_triple: {
    run: `
/* a """ b """ */
return 1;`,
  },
  cm_triple_inject: {
    run: `
let n: int = 1;
/* """
n = 99
""" */
return n;`,
  },
  cm_triple_inject2: {
    run: `
let n: int = 1;
/*
"""
n = 99
"""
*/
return n;`,
  },
  cm_backslash: {
    run: `
/* C:\\path\\new */
return 1;`,
  },
  cm_backslash_end: {
    run: `
/* path C:\\ */
return 1;`,
  },
  cm_if_else: {
    run: `
let r: int = 0;
if (r) {
  r = 1;
} /* between */ else {
  // c
  r = 2;
}
return r;`,
  },
  cm_switch: {
    run: `
switch (2 as int) {
  // a
  case 1:
    return 1;
  /* b */
  case 2:
    // inside
    return 2;
}
return 3;`,
  },
  cm_in_expr: {
    run: `
let a = [
  1, // one
  /* two */ 2,
];
let d = {
  // k
  x: 1, /* z */
};
return [a, d];`,
  },
  cm_class_body: {
    run: 'return this.a;',
    members: `
  /* block in class */
  a: int = 1;

  /* before method
   * two */
  f(): void {}`,
  },
  cm_file_header: {
    run: 'return 1;',
    top: `
/* License: MIT
 * (c) me */`,
  },
  cm_file_header_line: {
    run: 'return 1;',
    top: `
// License
/** Docs */`,
  },
  cm_block_only_body: {
    run: `
this.f();
return 1;`,
    members: `
  f(): void {
    /* todo */
  }`,
  },
  cm_lambda: {
    run: `
let f = () => {
  // c1
  /* c2 */
  return 3; // c3
};
return f();`,
  },
  cm_hash_text: {
    run: `
// @gd.eval is mentioned, not used
// # hash
return 1;`,
  },
};
