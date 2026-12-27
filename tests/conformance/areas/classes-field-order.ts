import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classesFieldOrder: Area = {
  title: 'Classes: fields and constructors',
  section: 'syntax',
  features: {
    cl_field_order: {
      name: 'Order of field initializers and constructors',
      cases: {
        fields_before_own_constructor: {
          ...inner(
            'export class A extends RefCounted {\n  a: int = 1;\n  b: int = 0;\n  constructor() {\n    this.b = this.a * 2;\n    this.a = 9;\n  }\n}',
            'const a = new $C.A();\nreturn [a.a, a.b];',
          ),
          js: false,
          expect: [9, 2],
        },
        child_field_reads_what_the_parent_constructor_set: {
          ...inner(
            `
export class A extends RefCounted {
  base: int = 1;
  constructor() {
    this.base = 10;
  }
}
export class B extends A {
  twice: int = this.base * 2;
}`,
            'return new $C.B().twice;',
          ),
          js: false,
          expect: 20,
        },
        child_field_overwrites_what_the_parent_constructor_stored: {
          ...inner(
            `
export class A extends RefCounted {
  constructor() {
    this.setup();
  }
  setup(): void {}
}
export class B extends A {
  n: int = 0;
  setup(): void {
    this.n = 7;
  }
}`,
            'return new $C.B().n;',
          ),
          js: false,
          expect: 0,
        },
        parent_constructor_sees_fields_of_the_child: {
          ...inner(
            `
export class A extends RefCounted {
  seen: boolean = false;
  constructor() {
    this.seen = this.ready();
  }
  ready(): boolean {
    return false;
  }
}
export class B extends A {
  n: int = 5;
  ready(): boolean {
    return this.n == 5;
  }
}`,
            'return new $C.B().seen;',
          ),
          js: false,
          expect: false,
        },
        with_explicit_super: {
          ...inner(
            `
export class A extends RefCounted {
  base: int = 1;
  constructor(base: int) {
    this.base = base;
  }
}
export class B extends A {
  twice: int = this.base * 2;
  constructor(base: int) {
    super(base + 1);
    this.twice += 100;
  }
}`,
            'return new $C.B(4).twice;',
          ),
          js: false,
          expect: 110,
        },
        three_levels: {
          ...inner(
            `
export class A extends RefCounted {
  static log: string[] = [];
  a: int = $C.A.note('a');
  constructor() {
    $C.A.note('A');
  }
  static note(s: string): int {
    $C.A.log.append(s);
    return 1;
  }
}
export class B extends A {
  b: int = $C.A.note('b');
  constructor() {
    super();
    $C.A.note('B');
  }
}
export class C extends B {
  c: int = $C.A.note('c');
  constructor() {
    super();
    $C.A.note('C');
  }
}`,
            'new $C.C();\nreturn $C.A.log;',
          ),
          js: false,
          expect: ['a', 'A', 'b', 'B', 'c', 'C'],
        },
        three_levels_without_constructors: {
          ...inner(
            `
export class A extends RefCounted {
  a: int = 1;
}
export class B extends A {
  b: int = this.a + 1;
}
export class C extends B {
  c: int = this.a + this.b;
}`,
            'return new $C.C().c;',
          ),
        },
        side_effect_before_super: {
          ...inner(
            `
export class A extends RefCounted {
  static log: string[] = [];
  a: int = $C.A.note('a');
  static note(s: string): int {
    $C.A.log.append(s);
    return 1;
  }
  constructor(_n: int) {}
}
export class B extends A {
  constructor() {
    super($C.A.note('argument'));
  }
}`,
            'new $C.B();\nreturn $C.A.log;',
          ),
          js: false,
          expect: ['argument', 'a'],
        },
        parameter_with_the_name_of_a_field: {
          ...inner(
            'export class A extends RefCounted {\n  n: int = 1;\n  m: int = this.n;\n  constructor(n: int) {\n    this.n += n;\n  }\n}',
            'const a = new $C.A(4);\nreturn [a.n, a.m];',
          ),
          js: false,
          expect: [5, 1],
        },
        parent_constructor_with_defaults: {
          ...inner(
            `
export class A extends RefCounted {
  base: int = 1;
  constructor(base: int = 7, more: int[] = [1, 2]) {
    this.base = base + more.size();
  }
}
export class B extends A {
  twice: int = this.base * 2;
}
export class C extends B {
  thrice: int = this.twice + this.base;
}`,
            'return [new $C.B().twice, new $C.B(1).twice, new $C.B(1, [3]).twice, new $C.C(2).thrice];',
          ),
          js: false,
          expect: [18, 6, 4, 12],
        },
        parent_in_another_file: {
          run: 'const b = new ClfoKid(4);\nreturn [b.twice, b.list, b.name_];',
          top: "import { ClfoKid } from './ClfoKid';",
          files: {
            ClfoBase: `
export class ClfoBase extends RefCounted {
  base: int = 1;
  constructor(base: int, scale: Vector2 = Vector2.ONE) {
    super();
    this.base = base + int(scale.x);
  }
}`,
            ClfoKid: `
import { ClfoBase } from './ClfoBase';
export class ClfoKid extends ClfoBase {
  twice: int = this.base * 2;
  list: int[] = [this.base, this.twice];
  name_: string = 'kid';
}`,
          },
          js: false,
          expect: [10, [5, 10], 'kid'],
        },
        default_of_another_file: {
          status: 'refused',
          by: 'converter',
          says: 'the default of `n` belongs to another file',
          run: 'return new ClfdKid().twice;',
          top: "import { ClfdKid } from './ClfdKid';",
          files: {
            clfd_values: 'export const FIRST: int[] = [3];\n',
            ClfdBase: `
import { FIRST } from './clfd_values';
export class ClfdBase extends RefCounted {
  base: int = 1;
  constructor(n: int = FIRST.size()) {
    super();
    this.base = n;
  }
}`,
            ClfdKid: `
import { ClfdBase } from './ClfdBase';
export class ClfdKid extends ClfdBase {
  twice: int = this.base * 2;
}`,
          },
        },
        static_counter: {
          ...inner(
            `
export class A extends RefCounted {
  static made: int = 0;
  constructor() {
    $C.A.made += 1;
  }
}
export class B extends A {
  id: int = $C.A.made;
  tag: string = 'b';
}`,
            'new $C.B();\nreturn new $C.B().id;',
          ),
          js: false,
          expect: 2,
        },
        two_overrides_below: {
          ...inner(
            `
export class A extends RefCounted {
  constructor() {
    this.setup();
  }
  setup(): void {}
}
export class B extends A {
  n: int = 1;
  list: int[] = [];
  other: int = 5;
}
export class C extends B {
  setup(): void {
    this.n = 7;
    this.list = [1, 2];
  }
}`,
            'const c = new $C.C();\nreturn [c.n, c.list, c.other];',
          ),
          js: false,
          expect: [1, [], 5],
        },
        through_a_getter: {
          ...inner(
            `
export class A extends RefCounted {
  seen: int = 0;
  constructor() {
    this.seen = this.size_of();
  }
  size_of(): int {
    return 0;
  }
}
export class B extends A {
  n: int = 3;
  get doubled(): int {
    return this.n * 2;
  }
  size_of(): int {
    return this.doubled;
  }
}`,
            'const b = new $C.B();\nreturn [b.seen, b.doubled];',
          ),
          js: false,
          expect: [0, 6],
        },
        parent_hands_itself_out: {
          ...inner(
            `
export class Helper extends RefCounted {
  static fill(a: $C.A): void {
    (a as any).n = 9;
  }
}
export class A extends RefCounted {
  constructor() {
    $C.Helper.fill(this);
  }
}
export class B extends A {
  n: int = 1;
}`,
            'return new $C.B().n;',
          ),
          js: false,
          expect: 1,
        },
        exported_field: {
          ...inner(
            `
export class A extends Node {
  base: int = 1;
  constructor() {
    super();
    this.setup();
    this.base = 5;
  }
  setup(): void {}
}
export class B extends A {
  @exports n: int = 2;
  @exports twice: int = this.base * 2;
  @onready late: int = this.n + 1;
  setup(): void {
    this.n = 7;
  }
}`,
            `const b = new $C.B();
b.twice = 11;
const scene = new PackedScene();
scene.pack(b);
const loaded = gd.as(scene.instantiate(), $C.B)!;
const result = [b.n, b.late, loaded.n, loaded.twice];
b.free();
loaded.free();
return result;`,
          ),
          js: false,
          expect: [2, 0, 2, 11],
        },
        exported_field_without_a_type: {
          status: 'refused',
          by: 'converter',
          says: 'Give `twice` a type',
          js: false,
          ...inner(
            `
export class A extends Node {
  base: int = 1;
  constructor() {
    super();
    this.base = 5;
  }
}
export class B extends A {
  @exports twice = this.base * 2;
}`,
            'return 0;',
          ),
        },
        own_code_before_super: {
          ...inner(
            `
export class Log extends RefCounted {
  static list: string[] = [];
  static add(s: string): int {
    $C.Log.list.append(s);
    return $C.Log.list.size();
  }
}
export class A extends RefCounted {
  a: int = $C.Log.add('a');
}
export class B extends A {
  b: int = $C.Log.add('b');
  constructor() {
    $C.Log.add('first');
    super();
    $C.Log.add('last');
  }
}`,
            'const b = new $C.B();\nreturn [$C.Log.list, b.a, b.b];',
          ),
          js: false,
          expect: [['first', 'a', 'b', 'last'], 2, 3],
        },
        this_before_super: {
          status: 'refused',
          by: 'converter',
          says: 'Move `super(…)` in front of this',
          js: false,
          ...inner(
            `
export class A extends RefCounted {
  constructor() {
    this.setup();
  }
  setup(): void {}
}
export class B extends A {
  n: int = 1;
  constructor() {
    this.n = 4;
    super();
  }
  setup(): void {
    this.n = 3;
  }
}`,
            'return new $C.B().n;',
          ),
        },
        nothing_to_notice: {
          run: `const b = new ClfnKid();
const text = (load('res://ClfnKid.gd') as any).source_code as string;
return [b.list, b.n, text.contains('_init')];`,
          top: "import { ClfnKid } from './ClfnKid';",
          files: {
            ClfnBase: `
export class ClfnBase extends RefCounted {
  base: int = 1;
  constructor() {
    super();
    this.base = 5;
  }
}`,
            ClfnKid: `
import { ClfnBase } from './ClfnBase';
export class ClfnKid extends ClfnBase {
  n: int = 1;
  list: int[] = [1];
  where: Vector2 = Vector2(1, 2);
  timer: RefCounted = new RefCounted();
}`,
          },
          js: false,
          expect: [[1], 1, false],
        },
        ...valuesThrough('child_field', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  v: ${type} = ${value};\n}\nexport class B extends A {\n  w: ${type} = this.v;\n}`,
            `return ${read('new $C.B().w')};`,
          ),
        })),
      },
    },
  },
};
