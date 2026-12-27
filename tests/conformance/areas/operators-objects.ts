import type { Area } from '../feature.ts';
import { access } from './operators-access.ts';

export const operatorsObjects: Area = {
  title: 'Object and type operators',
  section: 'syntax',
  features: {
    op_typeof: {
      name: '`typeof x`',
      note: 'Use `gd.is(x, String)`, and for a number `gd.is(x, int) || gd.is(x, float)`.',
      cases: {
        value: {
          run: `
let a: int = 1;
return typeof a;`,
        },
        any_value: {
          run: `
let r: any[] = [];
for (let x of [1, 'a', true, null, [1], {}, () => 1] as any[]) r.append(typeof x);
return r;`,
        },
        narrowing: {
          run: `
let a: int | string = this.id();
if (typeof a === 'string') return a + '!';
return a * 2;`,
          members: `
  id(): int | string {
    return 4;
  }`,
        },
      },
    },
    op_void: {
      name: '`void x`',
      note: 'Leave it out.',
      cases: {
        statement: {
          run: `
void this.hit();
return this.n;`,
          members: `
  n: int = 0;
  hit(): int {
    this.n += 1;
    return this.n;
  }`,
        },
        arrow_body: {
          run: `
let f = () => void this.hit();
f();
return this.n;`,
          members: `
  n: int = 0;
  hit(): int {
    this.n += 1;
    return this.n;
  }`,
        },
      },
    },
    op_delete: {
      name: '`delete d.x`',
      note: "Write `d.erase('x')`, which gives `false` for a missing key.",
      cases: {
        property: {
          run: `
let d: { a?: int; b: int } = { a: 1, b: 2 };
delete d.a;
return d;`,
        },
        key: {
          run: `
let d: Record<string, int> = { a: 1 }; let key = 'a';
let gone = delete d[key];
return [gone, d];`,
        },
      },
    },
    op_new: {
      name: '`new Class()`',
      cases: {
        plain: {
          run: `
let a = new $C(); let b = new $C;
a.n = 5;
return [a.n, b.n, new $C().n, a === b, new $C().get_n(), (new $C()).n];`,
          members: `
  n: int = 1;
  get_n(): int {
    return this.n + 1;
  }`,
        },
        arguments: {
          file: `
export class $C extends RefCounted {
  run(): unknown {
    let p = new $C.Point(1); let q = new $C.Point(3, 4);
    return [p.x, p.y, q.x, q.y, new $C.Point(5).sum(), [new $C.Point(7)][0]!.x];
  }
}
export namespace $C {
  export class Point extends RefCounted {
    x: int = 0;
    y: int = 0;
    constructor(x: int, y: int = 2) {
      super();
      this.x = x;
      this.y = y;
    }
    sum(): int {
      return this.x + this.y;
    }
  }
}`,
        },
        arguments_without_super: {
          run: `
let p = new $C.Point(1); let q = new $C.Point(3, 4);
return [p.x, p.y, q.x, q.y, new $C.Point(5).sum(), [new $C.Point(7)][0]!.x];`,
          namespace: `
  export class Point extends RefCounted {
    x: int = 0;
    y: int = 0;
    constructor(x: int, y: int = 2) {
      this.x = x;
      this.y = y;
    }
    sum(): int {
      return this.x + this.y;
    }
  }`,
          js: false,
          expect: [1, 2, 3, 4, 7, 7],
        },
        numbers_in_arguments: {
          run: `
let p = new $C.Point(3, 2.5); let any: any = new $C.Point(5, 1);
return [p.x / 2, p.y, any.x / 2];`,
          namespace: `
  export class Point extends RefCounted {
    x: float;
    y: int = 0;
    constructor(x: float, y: float) {
      this.x = x;
      this.y = y;
    }
  }`,
          js: false,
          expect: [1.5, 2.5, 2.5],
          status: 'warned',
          says: 'may have a fraction',
          gives: [1.5, 2, 2.5],
        },
        places: {
          run: `
let make = () => new $C(); let list = [new $C(), make()]; let d = { k: new $C() };
list[0]!.n = 5; this.own(); this.own();
return [list[0]!.n, list[1]!.n, d.k.n, $C.make().n, list[0] === list[1], this.lazy() === this.lazy(), $C.first === null];`,
          members: `
  n: int = 1;
  static first: $C | null = null;
  static make(): $C {
    return new $C();
  }
  own(other: $C = new $C()): void {
    other.n += 1;
    this.n = other.n;
  }
  lazy(): $C {
    return new $C();
  }`,
        },
        class_in_variable: {
          run: `
let K = $C; let table = { k: $C };
return [new K().n, new table.k().n, new (this.pick())().n, new this.kind().n];`,
          members: `
  n: int = 1;
  kind: any = $C;
  pick(): typeof $C {
    return $C;
  }`,
        },
      },
    },
    op_this: {
      name: '`this`',
      cases: {
        members: {
          run: `
let me = this;
me.n += 1;
let before = [this.n, me === this, [this][0]!.n, { me: this }.me.n];
return [before, this.plus(2).plus(3).n];`,
          members: `
  n: int = 1;
  plus(x: int): this {
    this.n += x;
    return this;
  }`,
        },
        in_arrows: {
          run: `
let f = () => () => this.n;
let g = (x: int) => { this.n += x; };
g(4);
return [f()(), this.field()];`,
          members: `
  n: int = 1;
  field: () => int = () => this.n * 2;`,
        },
        method_in_arrow: {
          run: `
let list = [() => this.get_n(), () => this.get_n() + 1];
this.n = 5;
return [list[0]!(), list[1]!()];`,
          members: `
  n: int = 3;
  get_n(): int {
    return this.n;
  }`,
        },
        places: {
          file: `
export class $C extends RefCounted {
  n: int = 1;
  copy: int = this.n + 1;
  def(x: int = this.n): int {
    return x;
  }
  get got(): int {
    return this.n * 2;
  }
  async wait(): Promise<this> {
    return this;
  }
  async run() {
    let list = [1, 2]; let r: int[] = [];
    let each = () => { for (let x of list) r.append(x + this.n); };
    each();
    this.n = 7;
    let later = (await this.wait()).n;
    let d = { f: () => this.n, me: this };
    return [r, later, d.f(), d.me.n, this.copy, this.def(), this.got, new $C.Child().child()];
  }
}
export namespace $C {
  export class Child extends $C {
    m: int = 5;
    child(): int[] {
      let f = () => this.n + this.m;
      return [f(), this.got, super.def()];
    }
  }
}
`,
        },
        static_of_a_subclass: {
          file: `
export class $C extends RefCounted {
  static make(): $C {
    return new this();
  }
  run(): unknown {
    return $C.Child.make() instanceof $C.Child;
  }
}
export namespace $C {
  export class Child extends $C {}
}
`,
          status: 'refused',
          by: 'converter',
          says: '`this`',
        },
        bound_method: {
          run: `
let f = this.get_n.bind(this);
return f();`,
          members: `
  n: int = 3;
  get_n(): int {
    return this.n;
  }`,
          status: 'refused',
          by: 'converter',
          says: 'This function takes at most 0 arguments',
        },
        static_method: {
          run: '$C.up(); $C.up(); return $C.count;',
          members: `
  static count: int = 0;
  static up(): void {
    this.count += 1;
  }`,
        },
        object_of_a_function: {
          status: 'refused',
          by: 'converter',
          says: '`this` in a `function`',
          run: `
let o = { n: 5, get_n: function () { return this.n; } };
return o.get_n();`,
          members: '  n: int = 1;',
        },
        this_parameter: {
          status: 'refused',
          by: 'converter',
          says: '`this` in a `function`',
          run: `
let o = { n: 5, get_n: function (this: { n: int }): int { return this.n; } };
return o.get_n();`,
          members: '  n: int = 1;',
        },
      },
    },
    ...access,
    op_prototype_method: {
      name: 'Adding to a prototype, `A.prototype.f = ...`',
      note: 'Write the method in the class.',
      cases: {
        method: {
          run: `
($C as any).prototype.twice = function (n: int) { return n * 2; };
return (this as any).twice(4);`,
          status: 'refused',
          by: 'godot',
          says: 'Cannot find member "prototype"',
        },
        of_a_built_in: {
          run: `
(Array as any).prototype.last = function () { return 1; };
return ([1] as any).last();`,
          status: 'refused',
          by: 'godot',
          says: 'Cannot find member "prototype"',
        },
        read: {
          run: 'return $C.prototype.run === this.run;',
          status: 'refused',
          by: 'godot',
          says: 'Cannot find member "prototype"',
        },
      },
    },
    op_constructor_function: {
      name: 'Constructor functions, `function A() {}` with `new A()`',
      note: 'Write a class.',
      cases: {
        function: {
          status: 'refused',
          by: 'converter',
          says: '`this` in a `function`',
          run: `
let Point: any = function (this: any, x: int) { this.x = x; };
return new Point(3).x;`,
        },
        declaration: {
          file: `
function Point(this: any, x: int) {
  this.x = x;
}
export class $C extends RefCounted {
  run(): unknown {
    return new (Point as any)(3).x;
  }
}
`,
          status: 'refused',
          by: 'converter',
          says: 'Top-level statement outside class',
        },
      },
    },
  },
};
