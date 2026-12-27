import type { Area } from '../feature.ts';

export const typesStrictness: Area = {
  title: 'Compiler options that change checking',
  section: 'types',
  features: {
    ty_option_unchecked_index: {
      name: '`noUncheckedIndexedAccess`',
      note: 'Off by default. It reports `list[i]` without a check, and the check works in Godot as well.',
      cases: {
        checked_after_reading: {
          run: `
const l: int[] = [1, 2];
const first = l[0];
const d: Record<string, int> = { a: 1 };
const b = d['b'];
return [first != null ? first + 1 : -1, b != null ? b : -1, l[1]! + 1];`,
        },
        checked_by_size: {
          run: `
const l: int[] = [1, 2];
const i: int = 5;
return i < l.size() ? l[i]! : -1;`,
        },
        array_past_the_end: {
          run: `
const l: int[] = [1, 2];
const x = l[5];
return x != null ? x : -1;`,
        },
        negative_index: {
          run: `
const l: int[] = [1, 2];
const x = l[-1];
return x != null ? x : -1;`,
        },
        text_past_the_end: {
          run: `
const l: string[] = ['a'];
const i: int = 1;
return l[i] == null;`,
        },
      },
    },
    ty_option_exact_optional: {
      name: '`exactOptionalPropertyTypes`',
      note: 'Off by default. It reports `undefined` for `x?: T`, which is an error here anyway.',
      cases: {
        left_out: {
          run: `
const o: { n?: int } = {};
return ['n' in o, o.n == null];`,
        },
        taken_out: {
          run: `
const o: { n?: int } = { n: 1 };
o.erase('n');
return ['n' in o, o.n == null];`,
          js: false,
          expect: [false, true],
        },
        undefined_given: {
          run: `
const o: { n?: int } = { n: undefined };
return ['n' in o, o.n == null];`,
          status: 'refused',
          by: 'converter',
          says: 'undefined',
        },
      },
    },
    ty_option_fallthrough: {
      name: '`noFallthroughCasesInSwitch`',
      note: 'Keep it off: it asks for a `break` at the end of each `case`, which is an error here.',
      cases: {
        case_with_a_break: {
          run: `
const n: int = 1;
let s = '';
switch (n) {
  case 1: s = 'a'; break;
  case 2: s = 'b'; break;
}
return s;`,
        },
        case_that_returns: {
          run: `
const n: int = 1;
switch (n) {
  case 1: return 'a';
  case 2: return 'b';
}
return '';`,
        },
        cases_that_share_a_body: {
          run: `
const n: int = 2;
switch (n) {
  case 1:
  case 2: return 'few';
  default: return 'many';
}`,
        },
      },
    },
    ty_option_index_signature_access: {
      name: '`noPropertyAccessFromIndexSignature`',
      note: 'Off by default. It asks for `d["key"]` instead of `d.key`, which is the safer form here, too.',
      cases: {
        in_brackets: {
          run: `
const d: Record<string, float> = { a: 1 };
d['b'] = 3;
return [d['a']! / 2, d['b']! / 2];`,
        },
        sorted_keys: {
          run: `
const d: Record<string, int> = {};
d['zed'] = 1;
d['alpha'] = 2;
const keys = d.keys();
keys.sort();
return keys;`,
        },
      },
    },
    ty_option_implicit_returns: {
      name: '`noImplicitReturns`',
      note: 'Off by default. It asks for a `return` on every path.',
      cases: {
        every_path_returns: {
          run: 'return [this.f(1), this.f(-1)];',
          members: `
f(n: int) {
  if (n > 0) return 'a';
  return null;
}`,
        },
        a_path_without_return: {
          run: 'return [this.f(1), this.f(-1) == null];',
          members: `
f(n: int) {
  if (n > 0) return 'a';
}`,
        },
      },
    },
    ty_option_implicit_override: {
      name: '`noImplicitOverride`',
      note: 'Off by default. It asks for `override` on each method that replaces one.',
      cases: {
        with_the_keyword: {
          run: 'return new TyLoud().say(3);',
          top: `import { TyLoud } from './TyLoud';`,
          files: {
            TyQuiet:
              'export class TyQuiet extends RefCounted { say(n: float): float { return n / 2; } }',
            TyLoud: `
import { TyQuiet } from './TyQuiet';
export class TyLoud extends TyQuiet {
  override say(n: float): float { return super.say(n) * 2; }
}`,
          },
        },
        engine_method: {
          run: 'return this.seen;',
          base: 'Node',
          members: `
seen: int = 0;
override _ready(): void { this.seen = 1; }`,
        },
      },
    },
    ty_option_verbatim_imports: {
      name: '`verbatimModuleSyntax` and `isolatedModules`',
      note: 'Off by default. They ask for `import type` where only a type is meant.',
      cases: {
        type_and_value: {
          run: `
const o: Opts = { v: 3 };
return [o.v / 2, LIMIT];`,
          top: `import { type Opts, LIMIT } from './ty_verbatim';`,
          files: {
            ty_verbatim: `
export type Opts = { v: float };
export const LIMIT = 5;`,
          },
        },
        type_only: {
          run: `
const o: Opts = { v: 3 };
return o.v / 2;`,
          top: `import type { Opts } from './ty_verbatim_types';`,
          files: { ty_verbatim_types: 'export type Opts = { v: float };' },
        },
      },
    },
  },
};
