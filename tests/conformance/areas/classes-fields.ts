import type { Area } from '../feature.ts';
import { valuesThrough, BY_KEY } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classesFields: Area = {
  title: 'Classes: fields',
  section: 'syntax',
  features: {
    cl_field: {
      name: 'Fields, `x = 1`',
      note: "A child class can't give a field of its parent a new default.",
      test262: ['class-fields-public'],
      cases: {
        initializers: {
          run: 'return [this.a, this.b, this.list, this.a / 2];',
          members:
            '  a: float = 1;\n  b: float = this.a + 0.5;\n  list: float[] = [this.a, this.b];',
        },
        new_value_for_each_instance: {
          run: 'const x = new $C();\nconst y = new $C();\nx.list.append(1);\nx.map.k = 2;\nx.deep[0]!.append(5);\nreturn [y.list.size(), y.map.k, y.deep[0]!.size()];',
          members:
            '  list: int[] = [];\n  map = { k: 1 };\n  deep: int[][] = [[]];',
        },
        without_initializer: {
          run: 'return [this.a == null, this.b == null];',
          members: '  a: any;\n  b: string | undefined;',
        },
        calls_a_method: {
          run: 'return [this.first, this.second, this.n];',
          members:
            '  n: int = 0;\n  first: int = this.next();\n  second: int = this.next();\n  next(): int {\n    this.n += 1;\n    return this.n;\n  }',
        },
        arrow_function: {
          run: 'this.n = 5;\nconst f = this.get_n;\nreturn [f(), this.get_n()];',
          members: '  n: int = 1;\n  get_n = (): int => this.n;',
        },
        arrow_function_per_instance: {
          run: 'const a = new $C();\nconst b = new $C();\na.n = 2;\nb.n = 3;\nconst fs = [a.get_n, b.get_n];\nreturn [fs[0]!(), fs[1]!()];',
          members: '  n: int = 1;\n  get_n = (): int => this.n;',
        },
        used_before_its_line: {
          status: 'warned',
          gives: [0, 5],
          says: '`read()` runs for the first value of `a`, and `b` gets its own only after that',
          run: 'return [this.a, this.b];',
          members:
            '  a: int = this.read();\n  b: int = 5;\n  read(): int {\n    return this.b == null ? -1 : this.b;\n  }',
        },
        side_effect_order: {
          run: 'return $C.log;',
          members: `  static log: string[] = [];
  a: int = $C.note('a', 1);
  b: int = $C.note('b', this.a + 1);
  static note(name: string, v: int): int {
    $C.log.append(name + str(v));
    return v;
  }`,
        },
        new_object: {
          ...inner(
            'export class Part extends RefCounted {\n  v: int = 1;\n}\nexport class Whole extends RefCounted {\n  part = new $C.Part();\n}',
            'const a = new $C.Whole();\nconst b = new $C.Whole();\na.part.v = 9;\nreturn [a.part.v, b.part.v];',
          ),
        },
        redeclared_in_a_child: {
          status: 'refused',
          by: 'godot',
          says: 'already exists in parent class',
          ...inner(
            'export class A extends RefCounted {\n  hp: int = 1;\n}\nexport class B extends A {\n  hp: int = 100;\n}',
            'return new $C.B().hp;',
          ),
        },
        name_of_a_method: {
          run: 'return [this.size, this.append];',
          members: "  size: int = 3;\n  append: string = 'x';",
        },
        name_of_a_member_of_the_base: {
          status: 'refused',
          by: 'godot',
          says: 'Member "script" redefined',
          run: 'return this.script;',
          members: "  script: string = 'intro';",
        },
        name_of_an_engine_method: {
          status: 'refused',
          by: 'typescript',
          says: "Property 'get_class' in type",
          run: 'return this.get_class;',
          members: "  get_class: string = 'mage';",
        },
        gdscript_keyword_as_name: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return [this.func, this.signal, this.pass];',
          members: '  func: int = 1;\n  signal: int = 2;\n  pass: int = 3;',
        },
        freed_when_unused: {
          status: 'warned',
          says: 'never frees this object',
          gives: false,
          ...inner(
            'export class Holder extends RefCounted {\n  n: int = 1;\n  cb = (): int => this.n;\n}',
            'let holder: $C.Holder | null = new $C.Holder();\nconst weak = weakref(holder);\nholder = null;\nreturn weak.get_ref() === null;',
          ),
          js: false,
          expect: true,
        },
        added_later: {
          status: 'fails',
          says: "Invalid assignment of property or key 'extra'",
          why: "a field that the class does not declare can't be added",
          run: '(this as any).extra = 3;\nreturn (this as any).extra;',
        },
        order_of_two_objects: {
          ...inner(
            'export class Numbered extends RefCounted {\n  static made: int = 0;\n  id: int = $C.Numbered.next();\n  static next(): int {\n    $C.Numbered.made += 1;\n    return $C.Numbered.made;\n  }\n}\nexport class Bag extends RefCounted {\n  a = new $C.Numbered();\n  list = [new $C.Numbered(), new $C.Numbered()];\n  b = new $C.Numbered();\n}',
            'const bag = new $C.Bag();\nreturn [bag.a.id, bag.list[0]!.id, bag.list[1]!.id, bag.b.id];',
          ),
        },
        ...valuesThrough('field', (type, value, read) => ({
          run: `return ${read('this.v')};`,
          members: `  v: ${type} = ${value};`,
        })),
      },
    },
    cl_computed_names: {
      name: 'Computed member names, `[name]() {}`',
      note: 'Write the name itself.',
      test262: ['computed-property-names'],
      cases: {
        method: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: 'return this.hi();',
          members: "  ['hi'](): int {\n    return 1;\n  }",
        },
        field: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return this.v;',
          members: "  ['v']: int = 2;",
        },
        constant_name: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: 'return this[KEY]();',
          top: "import { KEY } from './cl_computed_key';",
          members: '  [KEY](): int {\n    return 3;\n  }',
          files: { cl_computed_key: "export const KEY = 'go';\n" },
        },
        getter: {
          status: 'refused',
          by: 'converter',
          says: 'Accessor names must be plain identifiers',
          run: 'return this.v;',
          members: "  get ['v'](): int {\n    return 4;\n  }",
        },
        static_field: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return $C.v;',
          members: "  static ['v']: int = 5;",
        },
      },
    },
    cl_quoted_names: {
      name: 'Quoted and numeric member names',
      note: 'Write a plain name.',
      cases: {
        plain_name_in_quotes: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return this.v + this.m();',
          members: "  'v': int = 2;\n  'm'(): int {\n    return 3;\n  }",
        },
        with_a_dash: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: "return this['max-hp'];",
          members: "  'max-hp': int = 2;",
        },
        method_with_a_dash: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: "return this['do-it']();",
          members: "  'do-it'(): int {\n    return 2;\n  }",
        },
        number: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return this[1];',
          members: '  1: int = 6;',
        },
        getter: {
          status: 'refused',
          by: 'converter',
          says: 'Accessor names must be plain identifiers',
          run: 'return this.v;',
          members: "  get 'v'(): int {\n    return 4;\n  }",
        },
        dollar: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return this.$el;',
          members: '  $el: int = 4;',
        },
        unicode: {
          run: 'return this.größe;',
          members: '  größe: int = 4;',
        },
      },
    },
    cl_element_access: {
      name: 'Members by a name in a variable, `this[name]`',
      cases: {
        read: {
          run: "const out: int[] = [];\nfor (const k of ['a', 'b'] as const) out.append(this[k]);\nreturn out;",
          members: '  a: int = 1;\n  b: int = 2;',
        },
        write: {
          run: "const k = 'a' as const;\nthis[k] = 5;\nthis[k] += 1;\nreturn this.a;",
          members: '  a: int = 1;',
        },
        call_a_method: {
          run: "const k = 'go' as const;\nreturn this[k](2);",
          members: '  go(n: int): int {\n    return n * 2;\n  }',
        },
        missing: {
          status: 'fails',
          says: "Invalid access to property or key 'nope'",
          why: 'a name the class does not have is an error instead of `undefined`',
          run: "const k: string = 'nope';\nreturn (this as any)[k] == null;",
        },
        in_operator: {
          run: "return ['a' in this, 'zz' in this];",
          members: '  a: int = 1;',
        },
        ...valuesThrough(
          'key',
          (type, value, read) => ({
            run: `const k = 'v' as const;\nthis[k] = ${value};\nreturn ${read('this[k]')};`,
            members: `  v!: ${type};`,
          }),
          BY_KEY,
        ),
      },
    },
    cl_auto_accessor: {
      name: 'Auto-accessor fields, `accessor x = 1`',
      cases: {
        basic: {
          run: 'this.hp += 2;\nreturn this.hp;',
          members: '  accessor hp: int = 1;',
        },
        static_one: {
          run: '$C.n += 2;\nreturn $C.n;',
          members: '  static accessor n: int = 1;',
        },
        overridden: {
          status: 'refused',
          by: 'godot',
          says: 'already exists in parent class',
          ...inner(
            'export class A extends RefCounted {\n  accessor v: int = 1;\n}\nexport class B extends A {\n  accessor v: int = 2;\n}',
            'return new $C.B().v;',
          ),
        },
        ...valuesThrough('auto', (type, value, read) => ({
          run: `this.v = ${value};\nreturn ${read('this.v')};`,
          members: `  accessor v!: ${type};`,
        })),
      },
    },
  },
};
