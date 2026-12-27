import type { Area } from '../feature.ts';

export const classesDecorators: Area = {
  title: 'Classes: decorators',
  section: 'syntax',
  features: {
    cl_decorator_class: {
      name: 'Class decorators of your own',
      note: 'Only the annotations of Godot, such as `@tool`, are supported.',
      test262: ['decorators'],
      cases: {
        plain: {
          status: 'refused',
          by: 'converter',
          says: '`@seen` is a function of yours, and Godot runs none for a decorator.',
          file: `
import { seen } from './cl_deco_class';
@seen
export class $C extends RefCounted {
  run(): unknown {
    return 1;
  }
}
`,
          files: {
            cl_deco_class:
              'export function seen(_target: any, _context: any): void {}\n',
          },
        },
        factory: {
          status: 'refused',
          by: 'converter',
          says: '`@tag` is a function of yours, and Godot runs none for a decorator.',
          file: `
import { tag } from './cl_deco_tag';
@tag('x')
export class $C extends RefCounted {
  run(): unknown {
    return 1;
  }
}
`,
          files: {
            cl_deco_tag:
              'export function tag(_name: string): (target: any, context: any) => void {\n  return (_target: any, _context: any): void => {};\n}\n',
          },
        },
        named_like_an_annotation: {
          status: 'refused',
          by: 'converter',
          says: '`@tool` is a function of yours, and Godot runs none for a decorator.',
          file: `
import { tool, runs } from './cl_deco_named';
@tool
export class $C extends RefCounted {
  run(): unknown {
    return runs();
  }
}
`,
          files: {
            cl_deco_named:
              'let count: int = 0;\nexport function tool(_target: any, _context: any): void {\n  count += 1;\n}\nexport function runs(): int {\n  return count;\n}\n',
          },
        },
      },
    },
    cl_decorator_method: {
      name: 'Method decorators of your own',
      note: 'Call the wrapper in the method.',
      cases: {
        replaces_the_method: {
          status: 'refused',
          by: 'converter',
          says: '`@twice` is a function of yours, and Godot runs none for a decorator.',
          run: 'return this.go();',
          top: "import { twice } from './cl_deco_method';",
          members: '  @twice\n  go(): int {\n    return 2;\n  }',
          files: {
            cl_deco_method:
              'export function twice(f: any, _context: any): any {\n  return () => f() * 2;\n}\n',
          },
        },
        static_method: {
          status: 'refused',
          by: 'converter',
          says: '`@same` is a function of yours, and Godot runs none for a decorator.',
          run: 'return $C.go();',
          top: "import { same } from './cl_deco_static';",
          members: '  @same\n  static go(): int {\n    return 2;\n  }',
          files: {
            cl_deco_static:
              'export function same(f: any, _context: any): any {\n  return f;\n}\n',
          },
        },
        member_of_an_object: {
          status: 'refused',
          by: 'converter',
          says: 'A decorator is a GDScript annotation',
          run: 'return this.go();',
          top: "import * as Deco from './cl_deco_object';",
          members: '  @Deco.same\n  go(): int {\n    return 2;\n  }',
          files: {
            cl_deco_object:
              'export function same(f: any, _context: any): any {\n  return f;\n}\n',
          },
        },
      },
    },
    cl_decorator_field: {
      name: 'Field decorators of your own',
      cases: {
        changes_the_value: {
          status: 'refused',
          by: 'converter',
          says: '`@plus` is a function of yours, and Godot runs none for a decorator.',
          run: 'return this.n;',
          top: "import { plus } from './cl_deco_field';",
          members: '  @plus\n  n: int = 2;',
          files: {
            cl_deco_field:
              'export function plus(_v: any, _context: any): any {\n  return (n: int) => n + 1;\n}\n',
          },
        },
        two_on_one_field: {
          status: 'refused',
          by: 'converter',
          says: '`@add` is a function of yours, and Godot runs none for a decorator.',
          run: 'return this.n;',
          top: "import { add, mul } from './cl_deco_two';",
          members: '  @add @mul\n  n: int = 2;',
          files: {
            cl_deco_two:
              'export function add(_v: any, _context: any): any {\n  return (n: int) => n + 1;\n}\nexport function mul(_v: any, _context: any): any {\n  return (n: int) => n * 10;\n}\n',
          },
        },
      },
    },
    cl_decorator_accessor: {
      name: 'Decorators of your own on `get`, `set` and `accessor`',
      cases: {
        getter: {
          status: 'refused',
          by: 'converter',
          says: '`@twice` is a function of yours, and Godot runs none for a decorator.',
          run: 'return this.v;',
          top: "import { twice } from './cl_deco_getter';",
          members: '  @twice\n  get v(): int {\n    return 2;\n  }',
          files: {
            cl_deco_getter:
              'export function twice(f: any, _context: any): any {\n  return () => f() * 2;\n}\n',
          },
        },
        auto_accessor: {
          status: 'refused',
          by: 'converter',
          says: '`@keep` is a function of yours, and Godot runs none for a decorator.',
          run: 'return this.v;',
          top: "import { keep } from './cl_deco_auto';",
          members: '  @keep\n  accessor v: int = 2;',
          files: {
            cl_deco_auto:
              'export function keep(_target: any, _context: any): void {}\n',
          },
        },
      },
    },
    cl_decorator_parameter: {
      name: 'Parameter decorators (`experimentalDecorators`)',
      note: 'They exist only in the older decorators of TypeScript.',
      cases: {
        method: {
          status: 'refused',
          by: 'typescript',
          says: 'Decorators are not valid here',
          run: 'return this.go(1);',
          top: "import { mark } from './cl_deco_param';",
          members: '  go(@mark n: int): int {\n    return n;\n  }',
          files: {
            cl_deco_param:
              'export function mark(_target: any, _key: string, _index: int): void {}\n',
          },
          js: false,
        },
      },
    },
    cl_decorator_legacy: {
      name: 'Older decorators, `(target, key, descriptor)`',
      cases: {
        method: {
          status: 'refused',
          by: 'converter',
          says: '`@traced` is a function of yours, and Godot runs none for a',
          run: 'return this.go();',
          top: "import { traced } from './cl_deco_legacy';",
          members: '  @traced\n  go(): int {\n    return 1;\n  }',
          files: {
            cl_deco_legacy:
              'export function traced(_target: any, _key: string, descriptor: any): any {\n  return descriptor;\n}\n',
          },
          js: false,
        },
      },
    },
  },
};
