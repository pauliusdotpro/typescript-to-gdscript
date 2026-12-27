import type { Area } from '../feature.ts';
import { numberCases, objectCases } from './types-shared.ts';

export const typesComments: Area = {
  title: 'Import types and comments for the type checker',
  section: 'types',
  features: {
    ty_import_type: {
      name: 'Import types `import("./x").T`',
      cases: {
        object_type: {
          run: `
const o: import('./ty_imp_types').Hit = { damage: 3 };
return o.damage + 1;`,
          files: { ty_imp_types: 'export type Hit = { damage: int };' },
        },
        ...numberCases(
          "import('./ty_units').Meters",
          "import('./ty_units').Count",
          {
            files: {
              ty_units: 'export type Meters = float;\nexport type Count = int;',
            },
          },
        ),
        ...objectCases("import('./ty_hero').Hero", {
          files: {
            ty_hero:
              'export type Hero = { speed: float; level: int; name: string };',
          },
        }),
        class_type: {
          run: `return this.read(null);`,
          members: `read(p: import('./TyImpClass').TyImpClass | null): int { return p ? p.n : -1; }`,
          files: {
            TyImpClass:
              'export class TyImpClass extends RefCounted { n: int = 1; }',
          },
        },
        typeof_import: {
          run: `
const f: (typeof import('./ty_imp_fn'))['half'] = (n) => n / 2;
return f(3);`,
          files: {
            ty_imp_fn:
              'export function half(n: float): float { return n / 2; }',
          },
        },
        with_attributes: {
          run: `
const s: import('./ty_imp_mode', { with: { 'resolution-mode': 'import' } }).Label = 'a';
return s + '!';`,
          files: { ty_imp_mode: 'export type Label = string;' },
        },
        of_a_constant: {
          run: `
const n: (typeof import('./ty_imp_const'))['LEVEL'] = 4;
return n + 1;`,
          files: { ty_imp_const: 'export const LEVEL = 4;' },
        },
        class_without_a_godot_name: {
          run: `
const f = (u: import('./ty_imp_anon')._TyImpAnon | null): boolean => u === null;
return f(null);`,
          files: {
            ty_imp_anon: 'export class _TyImpAnon extends RefCounted {}',
          },
        },
      },
    },
    ty_ts_ignore: {
      name: '`// @ts-ignore`',
      cases: {
        new_member: {
          run: `
const o = { a: 1 };
// @ts-ignore
o.b = 2;
return o;`,
        },
        hides_an_error: {
          run: `
// @ts-ignore
const n: string = 5;
return n;`,
          status: 'refused',
          by: 'godot',
          says: 'Cannot assign a value of type int',
        },
        wrong_argument: {
          run: `
// @ts-ignore
return this.show(5);`,
          members: `show(s: string | null): string { return str(s); }`,
        },
        unknown_member: {
          run: `
// @ts-ignore
return this.nope == null;`,
          status: 'fails',
          says: "Invalid access to property or key 'nope'",
          why: 'reading a member that does not exist stops the function',
        },
      },
    },
    ty_ts_expect_error: {
      name: '`// @ts-expect-error`',
      cases: {
        hides_an_error: {
          run: `
const o: { a: int } = { a: 1 };
// @ts-expect-error
o.b = 2;
return o;`,
        },
        inside_an_expression: {
          run: `
const o: { a: int } = {
  a: 1,
  // @ts-expect-error
  b: 2,
};
return [o.a, o];`,
        },
        wrong_type_of_a_variable: {
          run: `
// @ts-expect-error
const n: int = 'a';
return n;`,
          status: 'refused',
          by: 'godot',
          says: 'Cannot assign a value of type "String" as "int"',
        },
        unknown_member: {
          run: `
// @ts-expect-error
return this.nope == null;`,
          status: 'fails',
          says: "Invalid access to property or key 'nope'",
          why: 'reading a member that does not exist stops the function',
        },
        wrong_argument: {
          run: `
// @ts-expect-error
return this.show(5);`,
          members: `show(s: string | null): string { return str(s); }`,
        },
      },
    },
    ty_ts_nocheck: {
      name: '`// @ts-nocheck`',
      cases: {
        whole_file: {
          file: `
// @ts-nocheck
export class $C extends RefCounted {
  run() {
    const o = { a: 1 };
    o.b = 2;
    return o;
  }
}`,
        },
        wrong_type_of_a_variable: {
          file: `
// @ts-nocheck
export class $C extends RefCounted {
  run() {
    const s: string = 5;
    return s;
  }
}`,
          status: 'refused',
          by: 'godot',
          says: 'Cannot assign a value of type int',
        },
        floats: {
          file: `
// @ts-nocheck
export class $C extends RefCounted {
  run() {
    const o: { v: float } = { v: 3 };
    return o.v / 2;
  }
}`,
        },
        missing_type: {
          file: `
// @ts-nocheck
export class $C extends RefCounted {
  twice(n) { return n * 2; }
  run() { return this.twice(2); }
}`,
        },
      },
    },
  },
};
