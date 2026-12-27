import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';

export const modulesRuntime: Area = {
  title: 'Modules: at runtime',
  section: 'syntax',
  features: {
    cl_module_live_binding: {
      name: 'Live bindings: an import follows the variable',
      cases: {
        seen_by_the_importer: {
          run: 'const before = count;\nup();\nup();\nreturn [before, count, count / 4];',
          top: "import { count, up } from './cl_live_count';",
          files: {
            cl_live_count:
              'export let count: float = 0;\nexport function up(): void {\n  count += 1;\n}\n',
          },
        },
        through_a_re_export: {
          run: 'up();\nreturn n;',
          top: "import { n, up } from './cl_live_two';",
          files: {
            cl_live_two: "export { count as n, up } from './cl_live_one';\n",
            cl_live_one:
              'export let count: int = 0;\nexport function up(): void {\n  count += 1;\n}\n',
          },
        },
        replaced_function: {
          run: 'const before = pick();\nswap();\nreturn [before, pick()];',
          top: "import { pick, swap } from './cl_live_func';",
          files: {
            cl_live_func:
              'export let pick = (): int => 1;\nexport function swap(): void {\n  pick = () => 2;\n}\n',
          },
        },
        in_an_arrow_function: {
          run: 'const f = () => count;\nup();\nreturn f();',
          top: "import { count, up } from './cl_live_arrow';",
          files: {
            cl_live_arrow:
              'export let count: int = 0;\nexport function up(): void {\n  count += 1;\n}\n',
          },
        },
        default_export_is_a_copy: {
          run: 'up();\nreturn n;',
          top: "import { default as n, up } from './cl_live_default';",
          files: {
            cl_live_default:
              'let count: int = 5;\nexport function up(): void {\n  count += 1;\n}\nexport default count;\n',
          },
        },
        ...valuesThrough('live', (type, value, read, file) => ({
          run: `put(${value});\nreturn ${read('v')};`,
          top: `import { v, put } from './${file}';`,
          files: {
            [file]: `export let v: ${type};\nexport function put(x: ${type}): void {\n  v = x;\n}\n`,
          },
        })),
        in_every_place: {
          run: 'const f = (n: int = count): int => n + count;\nup();\nawait null;\nconst after = f();\nreturn [this.first, after, this.got, `${count}`];',
          async: true,
          top: "import { count, up } from './cl_live_places';",
          members:
            '  first: int = count;\n  get got(): int {\n    return count;\n  }',
          files: {
            cl_live_places:
              'export let count: int = 1;\nexport function up(): void {\n  count += 1;\n}\n',
          },
        },
      },
    },
    cl_module_shared_state: {
      name: 'One copy of a module for all importers',
      cases: {
        two_importers: {
          run: 'add_a();\nadd_b();\nlist.append(3);\nreturn list;',
          top: "import { list } from './cl_shared_list';\nimport { add_a } from './cl_shared_a';\nimport { add_b } from './cl_shared_b';",
          files: {
            cl_shared_list: 'export const list: int[] = [];\n',
            cl_shared_a:
              "import { list } from './cl_shared_list';\nexport function add_a(): void {\n  list.append(1);\n}\n",
            cl_shared_b:
              "import { list } from './cl_shared_list';\nexport function add_b(): void {\n  list.append(2);\n}\n",
          },
        },
        initialized_once: {
          run: 'return [a(), b(), made.size()];',
          top: "import { a } from './cl_once_a';\nimport { b } from './cl_once_b';\nimport { made } from './cl_once_log';",
          files: {
            cl_once_log:
              'export const made: int[] = [];\nexport function note(): int {\n  made.append(1);\n  return made.size();\n}\n',
            cl_once_one:
              "import { note } from './cl_once_log';\nexport const id = note();\n",
            cl_once_a:
              "import { id } from './cl_once_one';\nexport function a(): int {\n  return id;\n}\n",
            cl_once_b:
              "import { id } from './cl_once_one';\nexport function b(): int {\n  return id;\n}\n",
          },
        },
        object_constant: {
          run: 'state.hp = 5;\nstate.tags.append(1);\nreturn [read_hp(), state.tags];',
          top: "import { state, read_hp } from './cl_shared_obj';",
          files: {
            cl_shared_obj:
              'export const state = { hp: 1, tags: [0] };\nexport function read_hp(): int {\n  return state.hp;\n}\n',
          },
        },
        list_of_numbers_constant: {
          run: 'grow();\nLIST[0] = 9;\nreturn LIST;',
          top: "import { LIST, grow } from './cl_shared_const';",
          files: {
            cl_shared_const:
              'export const LIST = [1, 2];\nexport function grow(): void {\n  LIST.append(3);\n}\n',
          },
        },
        ...valuesThrough('shared', (type, value, read, file) => ({
          run: `S.v = ${value};\nreturn ${read('read_v()')};`,
          top: `import { S, read_v } from './${file}';`,
          files: {
            [file]: `export const S: { v?: ${type} } = {};\nexport function read_v(): ${type} {\n  return S.v!;\n}\n`,
          },
        })),
      },
    },
    cl_module_cycle: {
      name: 'Circular imports',
      cases: {
        functions: {
          run: 'return [even(4), even(3)];',
          top: "import { even } from './cl_cyc_even';",
          files: {
            cl_cyc_even:
              "import { odd } from './cl_cyc_odd';\nexport function even(n: int): boolean {\n  return n === 0 ? true : odd(n - 1);\n}\n",
            cl_cyc_odd:
              "import { even } from './cl_cyc_even';\nexport function odd(n: int): boolean {\n  return n === 0 ? false : even(n - 1);\n}\n",
          },
        },
        classes: {
          run: 'const a = new $C_A();\nreturn [a.make().make() instanceof $C_A, a.make().name_of()];',
          top: "import { $C_A } from './cl_cyc_a';",
          files: {
            cl_cyc_a:
              "import { $C_B } from './cl_cyc_b';\nexport class $C_A extends RefCounted {\n  make(): $C_B {\n    return new $C_B();\n  }\n}\n",
            cl_cyc_b:
              "import { $C_A } from './cl_cyc_a';\nexport class $C_B extends RefCounted {\n  make(): $C_A {\n    return new $C_A();\n  }\n  name_of(): string {\n    return 'b';\n  }\n}\n",
          },
        },
        value_not_ready_yet: {
          run: 'return [a, b];',
          top: "import { a } from './cl_cyc_va';\nimport { b } from './cl_cyc_vb';",
          files: {
            cl_cyc_va:
              "import { b } from './cl_cyc_vb';\nexport const a: int = b + 1;\nexport function base(): int {\n  return 10;\n}\n",
            cl_cyc_vb:
              "import { base } from './cl_cyc_va';\nexport const b: int = base() + 1;\n",
          },
        },
        with_the_main_class: {
          run: 'return other();',
          top: "import { other } from './cl_cyc_main';",
          members: '  static n: int = 3;',
          files: {
            cl_cyc_main:
              "import { $C } from './cl_module_cycle_with_the_main_class';\nexport function other(): int {\n  return $C.n + 1;\n}\n",
          },
        },
        ...valuesThrough('cycle', (type, value, read, file) => ({
          run: `return ${read(`f(${value})`)};`,
          top: `import { f } from './${file}';`,
          files: {
            [file]: `import { g } from './${file}_2';\nexport function f(x: ${type}): ${type} {\n  return g(x, 1);\n}\n`,
            [`${file}_2`]: `import { f } from './${file}';\nexport function g(x: ${type}, n: int): ${type} {\n  return n > 0 ? g(x, n - 1) : n < 0 ? f(x) : x;\n}\n`,
          },
        })),
      },
    },
    cl_module_order: {
      name: 'Order in which modules are evaluated',
      cases: {
        reached_through_another_module: {
          run: 'return log;',
          top: "import { log } from './cl_order3_log';\nimport { b } from './cl_order3_b';",
          members: '  sum(): int {\n    return b;\n  }',
          files: {
            cl_order3_log:
              'export const log: string[] = [];\nexport function note(s: string): int {\n  log.append(s);\n  return log.size();\n}\n',
            cl_order3_b:
              "import { note } from './cl_order3_log';\nimport { c } from './cl_order3_c';\nexport const b = note('b') + c;\n",
            cl_order3_c:
              "import { note } from './cl_order3_log';\nexport const c = note('c');\n",
          },
        },
        shared_by_a_class_and_its_parent: {
          run: 'const k = new ClmsKid();\nreturn [k.quarter(8), k.half_of(8), k.mode(), k.make().v, k.all()];',
          top: "import { ClmsKid } from './ClmsKid';",
          files: {
            clms_mu:
              'export enum Mode {\n  A = 3,\n  B,\n}\nexport function half(n: int): int {\n  return int(n * 0.5);\n}\n',
            clms_anon:
              'export class _ClmsAnon extends RefCounted {\n  v: int = 6;\n}\n',
            ClmsBase: `
import { half, Mode } from './clms_mu';
import * as Mu from './clms_mu';
import { _ClmsAnon } from './clms_anon';
export class ClmsBase extends RefCounted {
  half_of(n: int): int {
    return half(n) + new _ClmsAnon().v;
  }
  mode(): int {
    return Mode.A + Mu.Mode.B;
  }
}
`,
            ClmsKid: `
import { half, Mode } from './clms_mu';
import * as Mu from './clms_mu';
import { ClmsBase } from './ClmsBase';
import { _ClmsAnon } from './clms_anon';
export class ClmsKid extends ClmsBase {
  quarter(n: int): int {
    return half(half(n));
  }
  make(): _ClmsAnon {
    return new _ClmsAnon();
  }
  all(): int[] {
    return [Mode.B, Mu.half(4), Mu.Mode.A];
  }
}
`,
          },
        },
        imports_first: {
          run: 'return log;',
          top: "import { log } from './cl_order_log';\nimport { b } from './cl_order_b';\nimport { a } from './cl_order_a';",
          members: '  sum(): int {\n    return a + b;\n  }',
          files: {
            cl_order_log:
              'export const log: string[] = [];\nexport function note(s: string): int {\n  log.append(s);\n  return log.size();\n}\n',
            cl_order_a:
              "import { note } from './cl_order_log';\nexport const a = note('a');\n",
            cl_order_b:
              "import { note } from './cl_order_log';\nimport { c } from './cl_order_c';\nexport const b = note('b') + c;\n",
            cl_order_c:
              "import { note } from './cl_order_log';\nexport const c = note('c');\n",
          },
        },
        declarations_in_order: {
          run: 'return [a, b, c];',
          top: "import { a, b, c } from './cl_order_decl';",
          files: {
            cl_order_decl:
              'let n: int = 0;\nfunction next(): int {\n  n += 1;\n  return n;\n}\nexport const a = next();\nexport const b = [next()];\nexport const c = next() + a;\n',
          },
        },
        before_the_class: {
          run: 'return log;',
          top: "import { log, note } from './cl_order_class_log';\nimport { first } from './cl_order_class_a';",
          members:
            "  static a: int = note('static');\n  b: int = note('field') + first;",
          files: {
            cl_order_class_log:
              'export const log: string[] = [];\nexport function note(s: string): int {\n  log.append(s);\n  return 1;\n}\n',
            cl_order_class_a:
              "import { note } from './cl_order_class_log';\nexport const first = note('module');\n",
          },
        },
        imports_used_the_other_way_round: {
          run: 'return log;',
          top: "import { log } from './cl_order2_log';\nimport { b } from './cl_order2_b';\nimport { a } from './cl_order2_a';",
          members: '  sum(): int {\n    return b + a;\n  }',
          files: {
            cl_order2_log:
              'export const log: string[] = [];\nexport function note(s: string): int {\n  log.append(s);\n  return log.size();\n}\n',
            cl_order2_a:
              "import { note } from './cl_order2_log';\nexport const a = note('a');\n",
            cl_order2_b:
              "import { note } from './cl_order2_log';\nexport const b = note('b');\n",
          },
        },
      },
    },
    cl_module_top_level_code: {
      name: 'Statements at the top level of a file',
      note: 'Put them in a function and call it.',
      cases: {
        in_a_module: {
          status: 'refused',
          by: 'converter',
          says: 'code to run in a function',
          run: 'return list;',
          top: "import { list } from './cl_top_mod';",
          files: {
            cl_top_mod:
              'export const list: int[] = [];\nfor (const i of range(3)) {\n  list.append(i);\n}\n',
          },
        },
        beside_a_class: {
          status: 'refused',
          by: 'converter',
          says: 'Top-level statement outside class is not supported',
          file: '\nprint(1);\nexport class $C extends RefCounted {\n  run(): unknown {\n    return 1;\n  }\n}\n',
        },
      },
    },
    cl_module_beside_class: {
      name: 'Functions and variables beside a class',
      note: 'Use the namespace and static members of the class, or a file of their own.',
      cases: {
        constant: {
          status: 'refused',
          by: 'converter',
          says: '(SPEED) is not supported',
          file: '\nconst SPEED = 5;\nexport class $C extends RefCounted {\n  run(): unknown {\n    return SPEED;\n  }\n}\n',
        },
        variable: {
          status: 'refused',
          by: 'converter',
          says: '(count) is not supported',
          file: '\nlet count = 0;\nexport class $C extends RefCounted {\n  run(): unknown {\n    count += 2;\n    return count;\n  }\n}\n',
        },
        function: {
          status: 'refused',
          by: 'converter',
          says: 'Top-level statement outside class is not supported',
          file: '\nfunction twice(n: int): int {\n  return n * 2;\n}\nexport class $C extends RefCounted {\n  run(): unknown {\n    return twice(2);\n  }\n}\n',
        },
        exported: {
          status: 'refused',
          by: 'converter',
          says: '(MAX) is not supported',
          run: 'return new $C_Unit().hp + MAX;',
          top: "import { $C_Unit, MAX } from './cl_beside_unit';",
          files: {
            cl_beside_unit:
              'export const MAX = 7;\nexport class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
      },
    },
    cl_module_top_level_await: {
      name: 'Top-level `await`',
      note: 'Use `await` in an `async` method; at the top level nothing waits.',
      test262: ['top-level-await'],
      cases: {
        that_waits: {
          status: 'refused',
          by: 'converter',
          says: 'Godot loads a script at once and does not wait for its variables, so',
          run: 'return n;',
          top: "import { n } from './cl_tla_wait';",
          files: {
            cl_tla_wait:
              'async function load_it(): Promise<int> {\n  await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;\n  return 4;\n}\nexport const n = await load_it();\n',
          },
          js: false,
          expect: 4,
        },
        in_a_module: {
          run: 'return n;',
          top: "import { n } from './cl_tla_mod';",
          files: {
            cl_tla_mod:
              'async function load_it(): Promise<int> {\n  return 4;\n}\nexport const n = await load_it();\n',
          },
          js: false,
          expect: 4,
        },
      },
    },
    cl_module_dynamic_import: {
      name: "`import('./x')`",
      note: "Use `const x: any = load('res://x.gd')`, then `x.f()`, or `x.new()` for a class.",
      test262: ['dynamic-import'],
      cases: {
        module: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: ImportKeyword',
          run: "const lib = await import('./cl_dyn_lib');\nreturn lib.N;",
          async: true,
          files: { cl_dyn_lib: 'export const N = 4;\n' },
        },
        class: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: ImportKeyword',
          run: "const lib = await import('./cl_dyn_unit');\nreturn new lib.$C_Unit().hp;",
          async: true,
          files: {
            cl_dyn_unit:
              'export class $C_Unit extends RefCounted {\n  hp: int = 5;\n}\n',
          },
        },
      },
    },
    cl_module_import_meta: {
      name: '`import.meta`',
      note: 'For the path of the script: `(this.get_script() as Script).resource_path`.',
      test262: ['import.meta'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: MetaProperty',
          run: 'return import.meta !== null;',
          js: false,
        },
      },
    },
    cl_import_defer: {
      name: '`import defer * as x`',
      note: "Write `import * as x from './x'`.",
      test262: ['import-defer'],
      cases: {
        basic: {
          run: 'return Lib.N;',
          top: "import defer * as Lib from './cl_defer_lib';",
          files: { cl_defer_lib: 'export const N = 4;\n' },
          js: false,
          expect: 4,
        },
        evaluated_at_first_use: {
          status: 'refused',
          by: 'converter',
          says: 'Godot loads the file together with this one, so what it does runs at',
          run: 'const before = names.size();\nconst done = Lib.done;\nreturn [before, names.size(), done === null];',
          top: "import { names } from './cl_defer_list';\nimport defer * as Lib from './cl_defer_fill';",
          files: {
            cl_defer_list: 'export const names: string[] = [];\n',
            cl_defer_fill:
              "import { names } from './cl_defer_list';\nfunction fill(): int {\n  names.append('a');\n  return 1;\n}\nexport const done = fill();\n",
          },
          js: false,
          expect: [0, 1, false],
        },
        ...valuesThrough('defer', (type, value, read, file) => ({
          run: `return ${read('M.V')};`,
          top: `import defer * as M from './${file}';`,
          files: { [file]: `export const V: ${type} = ${value};\n` },
        })),
      },
    },
  },
};
