import type { Area } from '../feature.ts';
import { valuesThrough, IN_AN_OBJECT } from './classes-traps.ts';

export const namespacesDeclare: Area = {
  title: 'Ambient declarations',
  section: 'types',
  features: {
    cl_ns_declare: {
      name: '`declare namespace`, `declare class`, `declare const`',
      note: 'TypeScript only: Godot has to have the name.',
      cases: {
        unused_at_runtime: {
          file: `
declare namespace Extern {
  const N: int;
  function f(): int;
  type Id = string;
}
declare class Addon {
  v: int;
}
declare let counter: int;
declare function helper(n: int): int;
export class $C extends RefCounted {
  run(): unknown {
    const id: Extern.Id = 'x';
    return id;
  }
}
`,
        },
        of_a_godot_function: {
          file: `
declare function len(list: any): int;
export class $C extends RefCounted {
  run(): unknown {
    return len([1, 2]);
  }
}
`,
        },
        class_as_an_annotation: {
          status: 'refused',
          by: 'godot',
          says: 'Could not find type "Addon"',
          file: `
declare class Addon {
  v: int;
}
export class $C extends RefCounted {
  run(): unknown {
    const a: Addon | null = null;
    return a === null;
  }
}
`,
        },
        ...valuesThrough(
          'declare',
          (type, value, read) => ({
            run: `const h: Extern.Hit = { v: ${value} };\nreturn ${read('h.v')};`,
            top: `declare namespace Extern {\n  type Hit = { v: ${type} };\n}`,
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_ns_declare_module: {
      name: '`declare module`',
      cases: {
        ambient: {
          run: "const id: Id = 'x';\nreturn id;",
          top: "import type { Id } from 'cl-some-lib';",
          files: {
            cl_ns_ambient:
              "declare module 'cl-some-lib' {\n  export const N: int;\n  export type Id = string;\n}\n",
          },
        },
        adds_to_another_file: {
          file: `
import { $C_Unit } from './cl_ns_augment';
declare module './cl_ns_augment' {
  interface $C_Unit {
    extra?: int;
  }
}
export class $C extends RefCounted {
  run(): unknown {
    return new $C_Unit().hp;
  }
}
`,
          files: {
            cl_ns_augment:
              'export class $C_Unit extends RefCounted {\n  hp: int = 4;\n}\n',
          },
        },
        wildcard: {
          run: "const path: Path = 'x.png';\nreturn path;",
          top: "import type { Path } from './hero.clpng';",
          files: {
            cl_ns_wildcard:
              "declare module '*.clpng' {\n  export type Path = string;\n}\n",
          },
        },
        ...valuesThrough(
          'declare_module',
          (type, value, read, file) => ({
            run: `const h: Hit = { v: ${value} };\nreturn ${read('h.v')};`,
            top: `import type { Hit } from 'lib_${file}';`,
            files: {
              [file]: `declare module 'lib_${file}' {\n  export type Hit = { v: ${type} };\n}\n`,
            },
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_ns_declare_global: {
      name: '`declare global`',
      cases: {
        types: {
          file: `
declare global {
  type ClGlobalId = string;
  interface ClGlobalHit {
    damage: int;
  }
}
export class $C extends RefCounted {
  run(): unknown {
    const id: ClGlobalId = 'x';
    const hit: ClGlobalHit = { damage: 2 };
    return [id, hit.damage];
  }
}
`,
        },
        variable: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "globalThis" not declared',
          file: `
declare global {
  var cl_global_n: int | undefined;
}
export class $C extends RefCounted {
  run(): unknown {
    globalThis.cl_global_n = 3;
    return cl_global_n;
  }
}
`,
        },
        ...valuesThrough(
          'declare_global',
          (type, value, read, file) => ({
            run: `const h: Hit_${file} = { v: ${value} };\nreturn ${read('h.v')};`,
            top: `declare global {\n  interface Hit_${file} {\n    v: ${type};\n  }\n}`,
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_ns_reference: {
      name: 'Triple-slash references, `/// <reference …>`',
      cases: {
        path: {
          file: `/// <reference path="./cl_ref_types.ts" />
import type { Hit } from './cl_ref_types';
export class $C extends RefCounted {
  run(): unknown {
    const h: Hit = { damage: 2 };
    return h.damage;
  }
}
`,
          files: { cl_ref_types: 'export type Hit = { damage: int };\n' },
        },
        lib: {
          file: `/// <reference no-default-lib="true" />
export class $C extends RefCounted {
  run(): unknown {
    return 3;
  }
}
`,
        },
        ...valuesThrough(
          'reference',
          (type, value, read, file) => ({
            file: `/// <reference path="./${file}.ts" />\nimport type { Hit } from './${file}';\nexport class $C extends RefCounted {\n  run(): unknown {\n    const h: Hit = { v: ${value} };\n    return ${read('h.v')};\n  }\n}\n`,
            files: { [file]: `export type Hit = { v: ${type} };\n` },
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_ns_umd: {
      name: '`export as namespace X`',
      note: 'It belongs in a `.d.ts` file.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'NamespaceExportDeclaration',
          file: `
export as namespace MyLib;
export class $C extends RefCounted {
  run(): unknown {
    return 1;
  }
}
`,
          js: false,
        },
      },
    },
  },
};
