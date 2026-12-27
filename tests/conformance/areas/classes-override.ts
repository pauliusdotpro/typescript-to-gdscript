import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classesOverride: Area = {
  title: 'Classes: overriding',
  section: 'syntax',
  features: {
    cl_override: {
      name: 'Overriding a method',
      cases: {
        same_parameters: {
          ...inner(
            `
export class A extends RefCounted {
  area(w: int, h: int): int {
    return w * h;
  }
}
export class B extends A {
  area(w: int, h: int): int {
    return w * h + 100;
  }
}`,
            'const list: $C.A[] = [new $C.A(), new $C.B()];\nconst out: int[] = [];\nfor (const a of list) out.append(a.area(2, 3));\nreturn out;',
          ),
        },
        called_by_the_parent: {
          ...inner(
            `
export class A extends RefCounted {
  log: string[] = [];
  step(): void {
    this.log.append('A');
  }
  run_all(): string[] {
    this.step();
    const f = () => this.step();
    f();
    return this.log;
  }
}
export class B extends A {
  step(): void {
    super.step();
    this.log.append('B');
  }
}`,
            'return new $C.B().run_all();',
          ),
        },
        fewer_parameters: {
          ...inner(
            `
export class A extends RefCounted {
  m(a: int, b: int): int {
    return a + b;
  }
}
export class B extends A {
  m(): int {
    return 7;
  }
}`,
            'const a: $C.A = new $C.B();\nreturn a.m(1, 2);',
          ),
        },
        fewer_parameters_in_a_static_method: {
          ...inner(
            `
export class A extends RefCounted {
  static make(a: int, ...rest: int[]): int {
    return a + rest.size();
  }
}
export class B extends A {
  static make(): int {
    return 7;
  }
}`,
            'return [$C.A.make(1, 2, 3), $C.B.make()];',
          ),
        },
        fewer_parameters_of_an_engine_method: {
          ...inner(
            `
export class A extends Node {
  steps: int = 0;
  _process(): void {
    this.steps += 1;
  }
  _notification(): void {
    this.steps += 10;
  }
}`,
            'const a = new $C.A();\na.steps = 0;\na.notification(1);\n(a as Node)._process(0.5);\nconst n = a.steps;\na.free();\nreturn n;',
          ),
          js: false,
          expect: 11,
        },
        parameter_named_like_a_local: {
          ...inner(
            `
export class A extends RefCounted {
  m(a: int, _b: int): int {
    return a;
  }
}
export class B extends A {
  m(): int {
    const _a = 3;
    const _b = 4;
    return _a + _b;
  }
}`,
            'const a: $C.A = new $C.B();\nreturn a.m(1, 2);',
          ),
        },
        optional_in_the_parent: {
          ...inner(
            `
export class A extends RefCounted {
  m(a: int, b: int = 2): int {
    return a + b;
  }
}
export class B extends A {
  m(a: int, b: int): int {
    return b == null ? -a : a * b;
  }
}`,
            'const a: $C.A = new $C.B();\nreturn [a.m(3), a.m(3, 4)];',
          ),
        },
        float_for_an_int_parameter: {
          ...inner(
            `
export class A extends RefCounted {
  m(a: float): float {
    return a;
  }
}
export class B extends A {
  m(a: int): float {
    return a / 2;
  }
}`,
            'const a: $C.A = new $C.B();\nreturn a.m(2.5);',
          ),
        },
        more_optional_parameters: {
          ...inner(
            `
export class A extends RefCounted {
  m(a: int): int {
    return a;
  }
}
export class B extends A {
  m(a: int, b: int = 5): int {
    return a + b;
  }
}`,
            'const b = new $C.B();\nreturn [(b as $C.A).m(1), b.m(1, 2)];',
          ),
        },
        narrower_parameter: {
          ...inner(
            `
export class Animal extends RefCounted {
  legs: int = 4;
}
export class Dog extends Animal {}
export class A extends RefCounted {
  m(a: Animal): int {
    return a.legs;
  }
}
export class B extends A {
  m(a: Dog): int {
    return a.legs * 2;
  }
}`,
            'return new $C.B().m(new $C.Dog());',
          ),
        },
        narrower_result: {
          ...inner(
            `
export class A extends RefCounted {
  v: int = 1;
  copy(): A {
    return new $C.A();
  }
}
export class B extends A {
  w: int = 2;
  copy(): B {
    return new $C.B();
  }
}`,
            'return new $C.B().copy().w;',
          ),
        },
        other_default_value: {
          ...inner(
            `
export class A extends RefCounted {
  m(n: int = 1): int {
    return n;
  }
}
export class B extends A {
  m(n: int = 2): int {
    return n * 10;
  }
}`,
            'const a: $C.A = new $C.B();\nreturn [a.m(), a.m(3)];',
          ),
        },
        sync_with_async: {
          file: `
export class $C extends RefCounted {
  async run() {
    const a: $C.A = new $C.B();
    return await a.go();
  }
}
export namespace $C {
  export class A extends RefCounted {
    async go(): Promise<int> {
      return 1;
    }
  }
  export class B extends A {
    async go(): Promise<int> {
      await null;
      return 2;
    }
  }
}
`,
        },
        method_by_a_field: {
          status: 'refused',
          by: 'godot',
          says: 'already exists in parent class',
          ...inner(
            `
export class A extends RefCounted {
  m(): int {
    return 1;
  }
}
export class B extends A {
  m = (): int => 2;
}`,
            'return new $C.B().m();',
          ),
        },
        in_a_lambda_of_the_parent_constructor: {
          ...inner(
            "export class A extends RefCounted {\n  cb: () => string;\n  constructor() {\n    this.cb = () => this.who();\n  }\n  who(): string {\n    return 'A';\n  }\n}\nexport class B extends A {\n  who(): string {\n    return 'B';\n  }\n}",
            'return new $C.B().cb();',
          ),
          js: false,
          expect: 'B',
        },
        ...valuesThrough('override', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  f(x: ${type}): ${type} {\n    return x;\n  }\n}\nexport class B extends A {\n  f(x: ${type}): ${type} {\n    return x;\n  }\n}`,
            `const a: $C.A = new $C.B();\nreturn ${read(`a.f(${value})`)};`,
          ),
        })),
        called_through_every_type: {
          ...inner(
            "export interface Speaker {\n  say(): string;\n}\nexport class A extends RefCounted implements Speaker {\n  say(): string {\n    return 'a';\n  }\n}\nexport class B extends A {\n  say(): string {\n    return 'b';\n  }\n}",
            "const b = new $C.B();\nconst a: $C.A = b;\nconst s: $C.Speaker = b;\nconst x: any = b;\nconst f = a.say;\nconst k = 'say' as const;\nreturn [a.say(), s.say(), x.say(), f(), a[k](), [a].map((v) => v.say())];",
          ),
        },
      },
    },
    cl_accessor_override: {
      name: 'Overriding a getter or setter',
      note: 'Let the getter call a method, and override that method.',
      cases: {
        getter: {
          status: 'refused',
          by: 'converter',
          says: "GDScript can't override a property",
          ...inner(
            "export class A extends RefCounted {\n  get kind(): string {\n    return 'a';\n  }\n}\nexport class B extends A {\n  get kind(): string {\n    return 'b';\n  }\n}",
            'return new $C.B().kind;',
          ),
        },
        pair: {
          status: 'refused',
          by: 'converter',
          says: "GDScript can't override a property",
          ...inner(
            'export class A extends RefCounted {\n  n: int = 0;\n  get v(): int {\n    return this.n;\n  }\n  set v(x: int) {\n    this.n = x;\n  }\n}\nexport class B extends A {\n  get v(): int {\n    return this.n;\n  }\n  set v(x: int) {\n    this.n = x * 2;\n  }\n}',
            'const b = new $C.B();\nb.v = 4;\nreturn b.v;',
          ),
        },
        field_by_a_getter: {
          status: 'refused',
          by: 'converter',
          says: "GDScript can't override a property",
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}\nexport class B extends A {\n  // @ts-ignore\n  get v(): int {\n    return 2;\n  }\n}',
            'return new $C.B().v;',
          ),
        },
        through_a_method: {
          ...inner(
            "export class A extends RefCounted {\n  get kind(): string {\n    return this.get_kind();\n  }\n  get_kind(): string {\n    return 'a';\n  }\n}\nexport class B extends A {\n  get_kind(): string {\n    return 'b';\n  }\n}",
            'const a: $C.A = new $C.B();\nreturn a.kind;',
          ),
        },
      },
    },
  },
};
