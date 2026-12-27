import type { Area } from '../feature.ts';
import { valuesThrough, IN_AN_OBJECT } from './classes-traps.ts';

const lib =
  'export const N = 4;\nexport function twice(n: int): int {\n  return n * 2;\n}\n';

export const modules: Area = {
  title: 'Modules: import and export',
  section: 'syntax',
  features: {
    cl_import_named: {
      name: "`import { a } from './x'`",
      cases: {
        function_and_constant: {
          run: 'return [N, twice(N), [1, 2].map(twice)];',
          top: "import { N, twice } from './cl_imp_named';",
          files: { cl_imp_named: lib },
        },
        class: {
          run: 'const u = new $C_Unit(); u.hp -= 1;\nreturn [u.hp, u instanceof $C_Unit];',
          top: "import { $C_Unit } from './cl_imp_unit';",
          files: {
            cl_imp_unit:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        used_everywhere: {
          run: 'const f = (n: int = N): int => twice(n);\nreturn [this.a, $C.b, f(), this.c(1), `${N}`, N > 3 ? 1 : 2];',
          top: "import { N, twice } from './cl_imp_every';",
          members:
            '  a: int = twice(N);\n  static b: int = N + 1;\n  c(n: int, m: int = N): int {\n    return n + m;\n  }',
          files: { cl_imp_every: lib },
        },
        same_file_twice: {
          run: 'return twice(N);',
          top: "import { N } from './cl_imp_twice';\nimport { twice } from './cl_imp_twice';",
          files: { cl_imp_twice: lib },
        },
        shadowed_by_a_local: {
          run: 'const N = 1;\nconst g = (twice: int): int => twice + 1;\nreturn [N, g(2), this.sum()];',
          top: "import { N as M, twice } from './cl_imp_shadow';",
          members: '  sum(): int {\n    return twice(M);\n  }',
          files: { cl_imp_shadow: lib },
        },
        name_of_a_member: {
          run: 'return [this.go(), this.sum()];',
          top: "import { go } from './cl_imp_member';",
          members:
            '  go(): int {\n    return 1;\n  }\n  sum(): int {\n    return go() + this.go();\n  }',
          files: {
            cl_imp_member: 'export function go(): int {\n  return 10;\n}\n',
          },
        },
        field_with_the_same_name: {
          run: 'return [this.speed, speed];',
          top: "import { speed } from './cl_imp_field';",
          members: '  speed: int = 1;',
          files: { cl_imp_field: 'export const speed = 10;\n' },
        },
        two_files_with_one_name: {
          run: 'return [a, b];',
          top: "import { a } from './cl_imp_same';\nimport { b } from './cl_impSame';",
          files: {
            cl_imp_same: 'export const a = 1;\n',
            cl_impSame: 'export const b = 2;\n',
          },
        },
        js_extension: {
          run: 'return N;',
          top: "import { N } from './cl_imp_ext.js';",
          files: { cl_imp_ext: lib },
          js: false,
          expect: 4,
        },
        ...valuesThrough('named', (type, value, read, file) => ({
          run: `return ${read(`f(${value})`)};`,
          top: `import { f } from './${file}';`,
          files: {
            [file]: `export function f(x: ${type}): ${type} {\n    return x;\n  }\n`,
          },
        })),
        arguments_in_order: {
          run: 'return [sub(next(), next()), next()];',
          top: "import { sub, next } from './cl_imp_order';",
          files: {
            cl_imp_order:
              'let n: int = 0;\nexport function next(): int {\n  n += 1;\n  return n;\n}\nexport function sub(a: int, b: int): int {\n  return a * 10 + b;\n}\n',
          },
        },
      },
    },
    cl_import_renamed: {
      name: "`import { a as b } from './x'`",
      cases: {
        function_and_constant: {
          run: 'return [M, dbl(M)];',
          top: "import { N as M, twice as dbl } from './cl_ren_lib';",
          files: { cl_ren_lib: lib },
        },
        class: {
          run: 'const u: Hero = new Hero();\nreturn [u.hp, u instanceof Hero, Hero.max];',
          top: "import { $C_Unit as Hero } from './cl_ren_unit';",
          files: {
            cl_ren_unit:
              'export class $C_Unit extends RefCounted {\n  static max: int = 9;\n  hp: int = 5;\n}\n',
          },
        },
        extended: {
          status: 'refused',
          by: 'godot',
          says: 'Could not find base class "Base"',
          run: 'return this.hp;',
          top: "import { $C_Unit as Base } from './cl_ren_base';",
          base: 'Base',
          files: {
            cl_ren_base:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        ...valuesThrough('renamed', (type, value, read, file) => ({
          run: `return ${read(`g(${value})`)};`,
          top: `import { f as g } from './${file}';`,
          files: {
            [file]: `export function f(x: ${type}): ${type} {\n    return x;\n  }\n`,
          },
        })),
        name_of_a_godot_function: {
          run: 'return [print(2), str(3), this.go()];',
          top: "import { twice as print } from './cl_ren_print';",
          members: '  go(): int {\n    const f = print;\n    return f(5);\n  }',
          files: { cl_ren_print: lib },
        },
      },
    },
    cl_import_default: {
      name: "Default import, `import A from './x'`",
      note: 'Import by name.',
      cases: {
        class: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return new Unit().hp;',
          top: "import Unit from './cl_def_unit';",
          files: {
            cl_def_unit:
              'export default class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        function: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return twice(3);',
          top: "import twice from './cl_def_func';",
          files: {
            cl_def_func:
              'export default function twice(n: int): int {\n  return n * 2;\n}\n',
          },
        },
        with_named_ones: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return twice(N);',
          top: "import twice, { N } from './cl_def_both';",
          files: {
            cl_def_both:
              'export const N = 3;\nexport default function twice(n: int): int {\n  return n * 2;\n}\n',
          },
        },
        as_default: {
          run: 'return [new Unit().hp, twice(2)];',
          top: "import { default as Unit } from './cl_def_as';\nimport { default as twice } from './cl_def_as2';",
          files: {
            cl_def_as:
              'export default class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
            cl_def_as2:
              'export default function twice(n: int): int {\n  return n * 2;\n}\n',
          },
        },
      },
    },
    cl_import_namespace: {
      name: "`import * as A from './x'`",
      note: 'It works for a file of functions, constants and enums.',
      cases: {
        module: {
          run: 'const f = Lib.twice;\nreturn [Lib.N, Lib.twice(2), f(3)];',
          top: "import * as Lib from './cl_star_lib';",
          files: { cl_star_lib: lib },
        },
        class_file: {
          status: 'refused',
          by: 'converter',
          says: 'Namespace imports',
          run: 'return new Lib.$C_Unit().hp;',
          top: "import * as Lib from './cl_star_unit';",
          files: {
            cl_star_unit:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        as_a_value: {
          status: 'refused',
          by: 'converter',
          says: 'is a module, which GDScript has no value for',
          run: 'const lib = Lib;\nreturn lib.N;',
          top: "import * as Lib from './cl_star_value';",
          files: { cl_star_value: lib },
        },
        by_a_name_in_a_variable: {
          status: 'refused',
          by: 'converter',
          says: 'is a module, which GDScript has no value for',
          run: "const k = 'N' as const;\nreturn Lib[k];",
          top: "import * as Lib from './cl_star_key';",
          files: { cl_star_key: lib },
        },
        variable_that_changes: {
          run: 'const before = Lib.count;\nLib.up();\nreturn [before, Lib.count];',
          top: "import * as Lib from './cl_star_count';",
          files: {
            cl_star_count:
              'export let count: int = 0;\nexport function up(): void {\n  count += 1;\n}\n',
          },
        },
        ...valuesThrough('star', (type, value, read, file) => ({
          run: `return ${read(`M.f(${value})`)};`,
          top: `import * as M from './${file}';`,
          files: {
            [file]: `export function f(x: ${type}): ${type} {\n    return x;\n  }\n`,
          },
        })),
      },
    },
    cl_import_side_effect: {
      name: "Import for its side effect, `import './x'`",
      cases: {
        calls_a_function: {
          run: 'return names.size();',
          top: "import { names } from './cl_side_list3';\nimport './cl_side_call';",
          files: {
            cl_side_list3: 'export const names: string[] = [];\n',
            cl_side_call:
              "import { names } from './cl_side_list3';\nfunction add(name: string): int {\n  names.append(name);\n  return names.size();\n}\nexport const done = add('a');\n",
          },
        },
        a_class_with_a_static_field: {
          run: 'return names;',
          top: "import { names } from './cl_side_list4';\nimport './cl_side_class';",
          files: {
            cl_side_list4:
              'export const names: string[] = [];\nexport function add(name: string): int {\n  names.append(name);\n  return names.size();\n}\n',
            cl_side_class:
              "import { add } from './cl_side_list4';\nexport class $C_Side extends RefCounted {\n  static id: int = add('class');\n}\n",
          },
        },
        through_another_file: {
          run: 'return names;',
          top: "import { names } from './cl_side_list5';\nimport { one } from './cl_side_barrel';",
          members: '  one: int = one;',
          files: {
            cl_side_list5:
              'export const names: string[] = [];\nexport function add(name: string): int {\n  names.append(name);\n  return names.size();\n}\n',
            cl_side_barrel:
              "export { one } from './cl_side_one';\nexport { two } from './cl_side_two';\n",
            cl_side_one:
              "import { add } from './cl_side_list5';\nexport const one = add('one');\n",
            cl_side_two:
              "import { add } from './cl_side_list5';\nexport const two = add('two');\n",
          },
        },
        fills_a_list: {
          status: 'fails',
          says: 'Cannot get return value of call to "append()"',
          why: 'a function without a result can not give a constant its value',
          run: 'return names.size();',
          top: "import { names } from './cl_side_list';\nimport './cl_side_fill';",
          files: {
            cl_side_list: 'export const names: string[] = [];\n',
            cl_side_fill:
              "import { names } from './cl_side_list';\nexport const done = names.append('a');\n",
          },
        },
        statement: {
          status: 'refused',
          by: 'converter',
          says: 'so it has no GDScript script and this statement would be dropped',
          run: 'return names.size();',
          top: "import { names } from './cl_side_list2';\nimport './cl_side_stmt';",
          files: {
            cl_side_list2: 'export const names: string[] = [];\n',
            cl_side_stmt:
              "import { names } from './cl_side_list2';\nnames.append('a');\n",
          },
        },
      },
    },
    cl_import_type: {
      name: '`import type`',
      cases: {
        type_and_class: {
          run: 'const h: Hit = { damage: 2 };\nconst u: $C_Unit | null = null;\nreturn [h.damage, u === null];',
          top: "import type { Hit } from './cl_type_hit';\nimport type { $C_Unit } from './cl_type_unit';",
          files: {
            cl_type_hit: 'export type Hit = { damage: int };\n',
            cl_type_unit:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        renamed_class: {
          status: 'refused',
          by: 'godot',
          says: 'Could not find type "Hero"',
          run: 'const f = (u: Hero | null): boolean => u === null;\nreturn f(null);',
          top: "import type { $C_Unit as Hero } from './cl_type_ren';",
          files: {
            cl_type_ren:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
        namespace: {
          run: 'const h: Types.Hit = { damage: 2 };\nreturn h.damage;',
          top: "import type * as Types from './cl_type_star';",
          files: { cl_type_star: 'export type Hit = { damage: int };\n' },
        },
        default: {
          run: 'const h: Hit = { damage: 2 };\nreturn h.damage;',
          top: "import type Hit from './cl_type_def';",
          files: {
            cl_type_def: 'type Hit = { damage: int };\nexport default Hit;\n',
          },
        },
        class_without_a_godot_name: {
          status: 'refused',
          by: 'godot',
          says: 'Could not find type "_ClTypeAnon"',
          run: 'const f = (u: _ClTypeAnon | null): boolean => u === null;\nreturn f(null);',
          top: "import type { _ClTypeAnon } from './cl_type_anon';",
          files: {
            cl_type_anon: 'export class _ClTypeAnon extends RefCounted {}\n',
          },
        },
        ...valuesThrough(
          'type',
          (type, value, read, file) => ({
            run: `const h: Hit = { v: ${value} };\nreturn ${read('h.v')};`,
            top: `import type { Hit } from './${file}';`,
            files: { [file]: `export type Hit = { v: ${type} };\n` },
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_import_inline_type: {
      name: '`import { type A, b }`',
      cases: {
        mixed: {
          run: 'const h: Hit = { damage: N };\nreturn h.damage;',
          top: "import { type Hit, N } from './cl_inl_lib';",
          files: {
            cl_inl_lib:
              'export type Hit = { damage: int };\nexport const N = 6;\n',
          },
        },
        renamed: {
          run: 'const h: Blow = { damage: 1 };\nreturn h.damage;',
          top: "import { type Hit as Blow } from './cl_inl_ren';",
          files: { cl_inl_ren: 'export type Hit = { damage: int };\n' },
        },
        ...valuesThrough(
          'inline_type',
          (type, value, read, file) => ({
            run: `const h: Hit = { v: ${value} };\nreturn ${read('h.v')};`,
            top: `import { type Hit } from './${file}';`,
            files: { [file]: `export interface Hit {\n  v: ${type};\n}\n` },
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_import_require: {
      name: "`import x = require('./x')`",
      note: "Write `import * as x from './x'`.",
      cases: {
        value: {
          status: 'refused',
          by: 'converter',
          says: 'ImportEqualsDeclaration',
          run: 'return Lib.N;',
          top: "import Lib = require('./cl_req_lib');",
          files: { cl_req_lib: lib },
        },
        type_only: {
          status: 'refused',
          by: 'converter',
          says: 'ImportEqualsDeclaration',
          run: 'const h: Types.Hit = { damage: 2 };\nreturn h.damage;',
          top: "import type Types = require('./cl_req_types');",
          files: { cl_req_types: 'export type Hit = { damage: int };\n' },
        },
      },
    },
    cl_import_attributes: {
      name: "Import attributes, `with { type: 'json' }`",
      note: "They have no effect. Read JSON with `JSON.parse_string(FileAccess.get_file_as_string('res://x.json'))`.",
      test262: ['import-attributes'],
      cases: {
        json: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return data.hp;',
          top: "import data from './cl_attr_data.json' with { type: 'json' };",
          js: false,
        },
        on_a_module: {
          run: 'return N;',
          top: "import { N } from './cl_attr_lib' with { type: 'code' };",
          files: { cl_attr_lib: lib },
        },
        on_a_type: {
          run: 'const h: Hit = { v: 3 };\nreturn h.v / 2;',
          top: "import type { Hit } from './cl_attr_type' with { 'resolution-mode': 'import' };",
          files: { cl_attr_type: 'export type Hit = { v: float };\n' },
        },
      },
    },
    cl_import_npm: {
      name: "Imports from npm packages, `import { a } from 'lib'`",
      note: 'Types work. Code only from a [shared package](/typescript-to-gdscript/guide/shared-packages/) made with tstogd.',
      cases: {
        function: {
          status: 'refused',
          by: 'godot',
          says: 'Function "twice()" not found',
          run: 'return twice(4);',
          top: "import { twice } from 'cl_npm_lib';",
          files: {
            cl_npm_lib: lib,
            cl_npm_lib_types:
              "declare module 'cl_npm_lib' {\n  export function twice(n: int): int;\n}\n",
          },
        },
        type: {
          run: 'const h: Hit = { v: 3 };\nreturn h.v / 2;',
          top: "import type { Hit } from 'cl-npm-types';",
          files: {
            'node_modules/cl-npm-types/index':
              'export type Hit = { v: float };\n',
          },
        },
      },
    },
    cl_import_json: {
      name: 'Importing JSON, text and bytes',
      note: 'Read the file with `FileAccess`.',
      test262: ['json-modules', 'import-text', 'import-bytes'],
      cases: {
        json: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return data.hp;',
          top: "import data from './cl_data.json' with { type: 'json' };",
          js: false,
        },
        text: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return text;',
          top: "import text from './cl_data.txt' with { type: 'text' };",
          js: false,
        },
        bytes: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return bytes.size();',
          top: "import bytes from './cl_data.bin' with { type: 'bytes' };",
          js: false,
        },
      },
    },
    cl_import_source: {
      name: '`import source x`',
      test262: ['source-phase-imports', 'source-phase-imports-module-source'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Default imports are not supported',
          run: 'return x != null;',
          top: "import source x from './cl_source_lib';",
          files: { cl_source_lib: lib },
          js: false,
        },
      },
    },
  },
};
