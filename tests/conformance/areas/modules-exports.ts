import type { Area } from '../feature.ts';
import { valuesThrough, IN_AN_OBJECT } from './classes-traps.ts';

export const modulesExports: Area = {
  title: 'Modules: export',
  section: 'syntax',
  features: {
    cl_export_declaration: {
      name: '`export const`, `export let`, `export function`',
      note: 'They need a file without a class.',
      cases: {
        constants: {
          run: 'return [A, B, C.x, D[1], E, F / 2];',
          top: "import { A, B, C, D, E, F } from './cl_exp_consts';",
          files: {
            cl_exp_consts:
              "export const A = 1;\nexport const B = 'b' + str(A);\nexport const C = { x: 3 };\nexport const D = [1, 2];\nexport const E = absi(-5);\nexport const F: float = 1;\n",
          },
        },
        several_in_one: {
          run: 'return [a, b, c];',
          top: "import { a, b, c } from './cl_exp_several';",
          files: {
            cl_exp_several:
              'export const a = 1,\n  b = a + 1,\n  c = [a, b];\n',
          },
        },
        arrow_function: {
          run: 'return [twice(4), [1, 2].map(twice)];',
          top: "import { twice } from './cl_exp_arrow';",
          files: {
            cl_exp_arrow: 'export const twice = (n: int): int => n * 2;\n',
          },
        },
        functions_call_each_other: {
          run: 'return [even(6), even(3)];',
          top: "import { even } from './cl_exp_even';",
          files: {
            cl_exp_even:
              'export function even(n: int): boolean {\n  return n === 0 ? true : odd(n - 1);\n}\nfunction odd(n: int): boolean {\n  return n === 0 ? false : even(n - 1);\n}\n',
          },
        },
        async_function: {
          run: 'return await load_it(3);',
          async: true,
          top: "import { load_it } from './cl_exp_async';",
          files: {
            cl_exp_async:
              'export async function load_it(n: int): Promise<int> {\n  await null;\n  return n + 1;\n}\n',
          },
        },
        name_of_a_global_function: {
          run: 'return clamp(5);',
          top: "import { clamp } from './cl_exp_clamp';",
          files: {
            cl_exp_clamp:
              'export function clamp(n: int): int {\n  return n + 1;\n}\n',
          },
        },
        name_of_a_global_function_called_in_its_file: {
          status: 'refused',
          by: 'converter',
          says: 'GDScript has a global function of that name',
          run: 'return twice(5);',
          top: "import { twice } from './cl_exp_clamp_own';",
          files: {
            cl_exp_clamp_own:
              'function clamp(n: int): int {\n  return n + 1;\n}\nexport function twice(n: int): int {\n  return clamp(n) * 2;\n}\n',
          },
        },
        destructured: {
          status: 'refused',
          by: 'converter',
          says: 'Destructuring is not supported',
          run: 'return a + b;',
          top: "import { a, b } from './cl_exp_destr';",
          files: { cl_exp_destr: 'export const [a, b] = [1, 2];\n' },
        },
        local_with_the_same_name: {
          run: 'return [read(5), local(), total()];',
          top: "import { read, local, total } from './cl_exp_shadow';",
          files: {
            cl_exp_shadow:
              'let n: int = 100;\nexport function read(n: int): int {\n  return n;\n}\nexport function local(): int {\n  const n = 7;\n  return n;\n}\nexport function total(): int {\n  for (const n of [1, 2]) {\n    add(n);\n  }\n  return n;\n}\nfunction add(k: int): void {\n  n += k;\n}\n',
          },
        },
        name_of_an_object_member: {
          status: 'refused',
          by: 'converter',
          says: 'every script has a member of that name',
          run: 'return [script, notification];',
          top: "import { script, notification } from './cl_exp_member';",
          files: {
            cl_exp_member:
              'export const script = 1;\nexport let notification = 2;\n',
          },
        },
        ...valuesThrough('const', (type, value, read, file) => ({
          run: `return ${read('V')};`,
          top: `import { V } from './${file}';`,
          files: { [file]: `export const V: ${type} = ${value};\n` },
        })),
      },
    },
    cl_export_list: {
      name: '`export { a, b as c }`',
      cases: {
        plain: {
          run: 'return [a, twice(a)];',
          top: "import { a, twice } from './cl_expl_plain';",
          files: {
            cl_expl_plain:
              'const a = 3;\nfunction twice(n: int): int {\n  return n * 2;\n}\nexport { a, twice };\n',
          },
        },
        renamed: {
          run: 'return dbl(3);',
          top: "import { dbl } from './cl_expl_ren';",
          files: {
            cl_expl_ren:
              'function twice(n: int): int {\n  return n * 2;\n}\nexport { twice as dbl };\n',
          },
        },
        class: {
          status: 'refused',
          by: 'converter',
          says: 'This file has no `export class`',
          run: 'return new $C_Unit().hp;',
          top: "import { $C_Unit } from './cl_expl_class';",
          files: {
            cl_expl_class:
              'class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\nexport { $C_Unit };\n',
          },
        },
        variable_that_changes: {
          run: 'up();\nreturn n;',
          top: "import { n, up } from './cl_expl_live';",
          files: {
            cl_expl_live:
              'let count: int = 0;\nfunction up(): void {\n  count += 1;\n}\nexport { count as n, up };\n',
          },
        },
        empty: {
          run: 'return 1;',
          top: "import type {} from './cl_expl_empty';",
          files: { cl_expl_empty: 'export {};\n' },
        },
        ...valuesThrough('list', (type, value, read, file) => ({
          run: `return ${read('V')};`,
          top: `import { V } from './${file}';`,
          files: {
            [file]: `const own: ${type} = ${value};\nexport { own as V };\n`,
          },
        })),
      },
    },
    cl_export_default: {
      name: '`export default`',
      note: 'Export it by name; else import it as `{ default as x }`.',
      cases: {
        class_with_its_name: {
          file: `
export default class $C extends RefCounted {
  run(): unknown {
    return 3;
  }
}
export { $C };
`,
        },
        value: {
          run: "return str(config) === '4';",
          top: "import { default as config } from './cl_expd_value';",
          files: {
            cl_expd_value: 'export const other = 1;\nexport default 4;\n',
          },
        },
        name_of_a_constant: {
          run: 'return config.hp;',
          top: "import { default as config } from './cl_expd_const';",
          files: {
            cl_expd_const:
              'export const other = 1;\nconst settings = { hp: 4 };\nexport default settings;\n',
          },
        },
        name_of_a_function: {
          run: 'return twice(4);',
          top: "import { default as twice } from './cl_expd_func';",
          files: {
            cl_expd_func:
              'function double_it(n: int): int {\n  return n * 2;\n}\nexport default double_it;\n',
          },
        },
        arrow_function: {
          run: 'return twice(4);',
          top: "import { default as twice } from './cl_expd_arrow';",
          files: {
            cl_expd_arrow:
              'export const x = 1;\nexport default (n: int): int => n * 2;\n',
          },
        },
        unnamed_function: {
          status: 'refused',
          by: 'converter',
          says: 'A module function must have a name',
          run: 'return twice(4);',
          top: "import { default as twice } from './cl_expd_anon';",
          files: {
            cl_expd_anon:
              'export default function (n: int): int {\n  return n * 2;\n}\n',
          },
        },
        unnamed_class: {
          run: 'return new Unit().hp;',
          top: "import { default as Unit } from './cl_expd_class';",
          files: {
            cl_expd_class:
              'export default class extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        name_of_a_type: {
          run: 'const h: Hit = { damage: 2 };\nreturn h.damage;',
          top: "import type { default as Hit } from './cl_expd_type';",
          files: {
            cl_expd_type:
              'interface Hit {\n  damage: int;\n}\nexport default Hit;\n',
          },
        },
        ...valuesThrough('default', (type, value, read, file) => ({
          run: `return ${read(`g(${value})`)};`,
          top: `import { default as g } from './${file}';`,
          files: {
            [file]: `export default function f(x: ${type}): ${type} {\n    return x;\n  }\n`,
          },
        })),
      },
    },
    cl_export_from: {
      name: "`export { a } from './x'`",
      cases: {
        chain: {
          run: 'return [n, dbl(n), new $C_Unit().hp];',
          top: "import { n, dbl, $C_Unit } from './cl_expf_two';",
          files: {
            cl_expf_two: "export { n, dbl, $C_Unit } from './cl_expf_one';\n",
            cl_expf_one:
              "export { n, twice as dbl } from './cl_expf_lib';\nexport { $C_Unit } from './cl_expf_unit';\n",
            cl_expf_lib:
              'export const n = 4;\nexport function twice(x: int): int {\n  return x * 2;\n}\n',
            cl_expf_unit:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        default_as_named: {
          run: 'return twice(3);',
          top: "import { twice } from './cl_expf_def_two';",
          files: {
            cl_expf_def_two:
              "export { default as twice } from './cl_expf_def_one';\n",
            cl_expf_def_one:
              'export default function twice(n: int): int {\n  return n * 2;\n}\n',
          },
        },
        imported_then_exported: {
          run: 'return twice(3);',
          top: "import { twice } from './cl_expf_via';",
          files: {
            cl_expf_via:
              "import { twice } from './cl_expf_via_lib';\nexport { twice };\n",
            cl_expf_via_lib:
              'export function twice(n: int): int {\n  return n * 2;\n}\n',
          },
        },
        beside_a_class: {
          run: 'return [n, new $C_Unit().hp];',
          top: "import { n, $C_Unit } from './cl_expf_beside';",
          files: {
            cl_expf_beside:
              "export { n } from './cl_expf_beside_lib';\nexport class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n",
            cl_expf_beside_lib: 'export const n = 4;\n',
          },
        },
        ...valuesThrough('from', (type, value, read, file) => ({
          run: `return ${read(`g(${value})`)};`,
          top: `import { g } from './${file}_2';`,
          files: {
            [file]: `export function f(x: ${type}): ${type} {\n    return x;\n  }\n`,
            [`${file}_2`]: `export { f as g } from './${file}';\n`,
          },
        })),
      },
    },
    cl_export_star: {
      name: "`export * from './x'`",
      cases: {
        two_files: {
          run: 'return [a, b, new $C_Unit().hp];',
          top: "import { a, b, $C_Unit } from './cl_exps_all';",
          files: {
            cl_exps_all:
              "export * from './cl_exps_a';\nexport * from './cl_exps_b';\nexport * from './cl_exps_unit';\n",
            cl_exps_a: 'export const a = 1;\n',
            cl_exps_b: 'export const b = 2;\n',
            cl_exps_unit:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        own_name_wins: {
          run: 'return a;',
          top: "import { a } from './cl_exps_own';",
          files: {
            cl_exps_own:
              "export * from './cl_exps_own_lib';\nexport const a = 10;\n",
            cl_exps_own_lib: 'export const a = 1;\n',
          },
        },
        ...valuesThrough('export_star', (type, value, read, file) => ({
          run: `return ${read(`f(${value})`)};`,
          top: `import { f } from './${file}_2';`,
          files: {
            [file]: `export function f(x: ${type}): ${type} {\n    return x;\n  }\n`,
            [`${file}_2`]: `export * from './${file}';\n`,
          },
        })),
      },
    },
    cl_export_star_as: {
      name: "`export * as a from './x'`",
      test262: ['export-star-as-namespace-from-module'],
      cases: {
        basic: {
          run: 'return [Lib.n, Lib.twice(Lib.n)];',
          top: "import { Lib } from './cl_expa_all';",
          files: {
            cl_expa_all: "export * as Lib from './cl_expa_lib';\n",
            cl_expa_lib:
              'export const n = 4;\nexport function twice(x: int): int {\n  return x * 2;\n}\n',
          },
        },
        in_a_namespace_import: {
          status: 'refused',
          by: 'converter',
          says: 'Namespace imports',
          run: 'return All.Lib.n;',
          top: "import * as All from './cl_expa2_all';",
          files: {
            cl_expa2_all: "export * as Lib from './cl_expa2_lib';\n",
            cl_expa2_lib: 'export const n = 4;\n',
          },
        },
        ...valuesThrough('star_as', (type, value, read, file) => ({
          run: `return ${read(`M.f(${value})`)};`,
          top: `import { M } from './${file}_2';`,
          files: {
            [file]: `export function f(x: ${type}): ${type} {\n    return x;\n  }\n`,
            [`${file}_2`]: `export * as M from './${file}';\n`,
          },
        })),
      },
    },
    cl_export_string_name: {
      name: "Names in quotes, `export { a as 'b-c' }`",
      test262: ['arbitrary-module-namespace-names'],
      cases: {
        basic: {
          run: 'return n;',
          top: "import { 'the-n' as n } from './cl_expq_lib';",
          files: {
            cl_expq_lib: "const value = 4;\nexport { value as 'the-n' };\n",
          },
        },
        ...valuesThrough('string_name', (type, value, read, file) => ({
          run: `return ${read('V')};`,
          top: `import { 'the-v' as V } from './${file}';`,
          files: {
            [file]: `const own: ${type} = ${value};\nexport { own as 'the-v' };\n`,
          },
        })),
      },
    },
    cl_export_type: {
      name: '`export type { A }`',
      cases: {
        forms: {
          run: 'const h: Hit = { damage: 2 };\nconst b: Blow = { damage: 3 };\nconst id: All.Id = 1;\nreturn h.damage + b.damage + id;',
          top: "import type { Hit, Blow, All } from './cl_expt_all';",
          files: {
            cl_expt_all:
              "export type { Hit } from './cl_expt_lib';\nexport { type Hit as Blow } from './cl_expt_lib';\nexport type * as All from './cl_expt_lib';\nexport type * from './cl_expt_lib';\n",
            cl_expt_lib:
              'type Hit = { damage: int };\nexport type { Hit };\nexport type Id = int;\n',
          },
        },
        ...valuesThrough(
          'export_type',
          (type, value, read, file) => ({
            run: `const h: Hit = { v: ${value} };\nreturn ${read('h.v')};`,
            top: `import type { Hit } from './${file}';`,
            files: {
              [file]: `type Hit = { v: ${type} };\nexport type { Hit };\n`,
            },
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_export_equals: {
      name: '`export = x`',
      note: 'Export by name.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'This file has no `export class`',
          run: 'return Lib.n;',
          top: "import * as Lib from './cl_expe_lib';",
          files: { cl_expe_lib: 'const lib = { n: 4 };\nexport = lib;\n' },
        },
      },
    },
    cl_export_defer: {
      name: "`export defer { a } from './x'`",
      note: 'A proposal that TypeScript 7.1 does not know yet.',
      test262: ['export-defer'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'This file has no `export class`',
          run: 'return n;',
          top: "import { n } from './cl_expdef_all';",
          files: {
            cl_expdef_all: "export defer { n } from './cl_expdef_lib';\n",
            cl_expdef_lib: 'export const n = 4;\n',
          },
          js: false,
        },
      },
    },
  },
};
