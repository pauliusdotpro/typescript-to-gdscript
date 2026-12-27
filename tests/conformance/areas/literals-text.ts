import type { Area } from '../feature.ts';
import { textTraps } from './operators-traps-text.ts';

export const literalsText: Area = {
  title: 'Strings, templates and regular expressions',
  section: 'syntax',
  features: {
    op_lit_string: {
      name: 'Strings `\'a\'`, `"a"`',
      test262: ['json-superset'],
      cases: {
        quotes: {
          run: `
let s = 'a';
return [s, "b", '"', "'", '', "it's", 'say "hi"', '\`', '\${s}'];`,
        },
        godot_signs: {
          run: "return ['# no comment', '%s %d', '{0}', '$Node', '&\"x\"', '^', '\"\"\"', \"r'x'\"];",
        },
        unicode: { run: "return ['ñ→日本', '😀', '✓' + 'é', len('日本')];" },
        separators: {
          run: "return ['a\u2028b', 'a\u2029b', 'a\u00a0b', 'a\\u200bb'];",
        },
        direction_marks: { run: "return ['a\u202eb', 'a\u200fb'];" },
        places: {
          run: `
let d: Record<string, string> = { 'a b': 'c' }; let f = (x: string = 'def') => x + '!'; let list: string[] = ['x', "y"];
switch (d['a b']) {
  case 'c':
    return [f(), f('a'), list, this.field, $C.fixed, this.def(), 'abc'.to_upper(), 'a' < 'b', 'x' === list[0]];
}
return 'none';`,
          members: `
  field: string = 'it\\'s';
  static fixed: string = "s";
  def(x: string = 'p'): string {
    return x;
  }`,
        },
        emoji: {
          run: `
let s = '😀b';
return [s[0], s[1]];`,
          gives: ['😀', 'b'],
          status: 'differs',
          doc: 'javascript-names: Strings',
        },
      },
    },
    op_lit_escape: {
      name: 'Escapes in strings `\\n`, `\\x41`, `\\u{1F600}`',
      note: '`\\0` is refused: a Godot string can’t hold it.',
      cases: {
        characters: {
          run: String.raw`return ['a\nb', 'a\tb', 'a\rb', '\b\f\v', '\\', '\'', "\"", "\'", '\"', 'a\\nb'];`,
        },
        codes: {
          run: String.raw`return ['\x41', '\u0041', '\u{41}', '\u{1F600}', '\xe9', "\u65e5", '\u{00000041}'];`,
        },
        unknown: { run: String.raw`return ['\d\-\ ', "\a", '\e', '\q\%'];` },
        surrogate_pair: { run: String.raw`return '\uD83D\uDE00' === '😀';` },
        half_a_pair: {
          run: String.raw`return len('a\uD83D');`,
          status: 'refused',
          by: 'godot',
          says: 'surrogate',
        },
        nul: {
          run: String.raw`return len('a\0b');`,
          status: 'refused',
          by: 'converter',
          says: 'NUL character',
        },
      },
    },
    op_lit_line_continuation: {
      name: 'Line continuation in a string (`\\` at the end of a line)',
      cases: {
        string: { run: 'return ["ab\\\ncd", \'  x\\\n  y\', "\\\n"];' },
        template: { run: 'let n: int = 1;\nreturn `ab\\\ncd${n}\\\n`;' },
      },
    },
    op_lit_template: {
      name: 'Template literals `` `a ${b}` ``',
      note: 'A whole number in a `float` or `number` is written as `3.0`: use `int(x)`.',
      test262: ['template'],
      cases: {
        basic: {
          run: `
let n: int = 3; let s = 'x';
return [\`\${s} has \${n} items\`, \`\${s}\${n}\`, \`\`, \`plain\`, \`\${s}\`, \`a\${''}b\`];`,
        },
        expressions: {
          run: `
let n: int = 3; let f = (x: int) => \`<\${x}>\`; let d = { k: 'v' };
return [\`\${n * 2 + 1}|\${n > 2 && n < 5}|\${n > 2 ? 'big' : 'small'}\`, \`\${f(n + 1)}\${d.k}\${d['k']}\`, \`\${[1, 2].size()}\`];`,
        },
        nested: {
          run: `
let n: int = 3;
return \`a\${n > 1 ? \`b\${\`c\${n}\`}\` : ''}d\`;`,
        },
        several_lines: {
          run: `
let n: int = 3;
return \`l1 \${n}
  l2

\tl3 \${
    n + 1
  }\`;`,
        },
        escapes: {
          run: `
let n: int = 3;
return [\`a\\tb\${n}\\n"q" \\\\ \\\`t\\\` \\\${x} $ {} $\${n}\`, \`\\x41\\u{42}$\`];`,
        },
        joined: {
          run: `
let n: int = 1;
return [\`a\${n}\` + 'z', 'z' + \`a\${n}\`, \`a\${n}\` === 'a1', \`a\${n}b\`.to_upper(), len(\`\${n}\${n}\`)];`,
        },
        places: {
          run: `
let d: Record<string, int> = { a1: 5 }; let n: int = 1;
switch (\`a\${n}\`) {
  case 'a1':
    return [d[\`a\${n}\`], this.title, this.hello(), $C.K];
}
return 'none';`,
          members: `
  static K: string = \`k\${1 + 1}\`;
  level: int = 2;
  title: string = \`Level \${this.level}\`;
  hello(name: string = \`player \${this.level}\`): string {
    return \`hi \${name}\`;
  }`,
        },
        order: {
          run: `
let s = \`\${this.t('a')}\${this.t('b')}\${\`\${this.t('c')}\`}\`;
return [s, this.log];`,
          members: `
  log: string[] = [];
  t(n: string): string {
    this.log.append(n);
    return n;
  }`,
        },
        ...textTraps((x) => `\`\${${x}}\``),
        no_shadowing: {
          run: `
let str = 'S'; let n: int = 1;
return \`\${str}-\${n}\`;`,
        },
      },
    },
    op_lit_tagged_template: {
      name: 'Tagged templates `` tag`a ${b}` ``',
      note: 'Call the function with ordinary arguments.',
      cases: {
        tag: {
          run: `
let tag = (parts: any, n: int) => n;
return tag\`a\${1}b\`;`,
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: TaggedTemplateExpression',
        },
        method: {
          run: 'return this.tag`plain`;',
          members: `
  tag(parts: any): int {
    return 1;
  }`,
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: TaggedTemplateExpression',
        },
        raw_strings: {
          run: `
let raw = (parts: any) => parts.raw[0];
return raw\`a\\nb\`;`,
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: TaggedTemplateExpression',
        },
      },
    },
    op_lit_regex: {
      name: 'Regular expressions `/a+/g`',
      note: "Use Godot's `RegEx.create_from_string('a+')!`, with `(?i)` in front instead of the flag `i`.",
      cases: {
        literal: {
          run: `
let r: any = /a+/;
return r === null;`,
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: RegularExpressionLiteral',
        },
        flags: {
          run: `
let list: any[] = [/[/\\]]\\/x/giu, /a/y];
return list.size();`,
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: RegularExpressionLiteral',
        },
      },
    },
  },
};
