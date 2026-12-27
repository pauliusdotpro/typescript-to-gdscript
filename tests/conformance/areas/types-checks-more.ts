import type { Area } from '../feature.ts';

export const typesChecksMore: Area = {
  title: 'Mistakes with declarations, functions, numbers and the engine',
  section: 'checks',
  features: {
    ty_check_declarations: {
      name: 'Wrong type declarations are reported',
      cases: {
        extended_interface: {
          run: 'return 1;',
          top: `
interface A { a: float }
interface B extends A { a: string }`,
          status: 'refused',
          by: 'typescript',
          says: "Interface 'B' incorrectly extends interface 'A'",
        },
        implements_without_the_member: {
          file: `
interface Hurtable { hp: int; hurt(n: int): int; }
export class $C extends RefCounted implements Hurtable {
  hp: int = 10;
  run(): unknown { return this.hp; }
}`,
          status: 'refused',
          by: 'typescript',
          says: "Property 'hurt' is missing",
        },
        variance: {
          run: 'return 1;',
          top: 'interface Bad<out T> { put: (x: T) => void }',
          status: 'refused',
          by: 'typescript',
          says: 'variance annotation',
        },
        intrinsic_keyword: {
          run: 'return 1;',
          top: 'type Loud<S extends string> = intrinsic;',
          status: 'refused',
          by: 'typescript',
          says: "The 'intrinsic' keyword can only be used",
        },
        distributed_type_parameter: {
          run: 'return 1;',
          top: `
type Show<A extends int, B extends A> = [A, B];
type Issue<A extends int, B extends A> = A extends B ? never : Show<A, B>;`,
          status: 'refused',
          by: 'typescript',
          says: 'does not satisfy the constraint',
        },
        type_argument: {
          run: `const o: Pick<{ a: int }, 'b'> = {}; return o === null;`,
          status: 'refused',
          by: 'typescript',
          says: 'does not satisfy the constraint',
        },
        unknown_type: {
          run: 'const n: Nmber = 1; return n;',
          status: 'refused',
          by: 'typescript',
          says: "Cannot find name 'Nmber'",
        },
        same_variable_twice: {
          run: 'const a = 1; const a = 2; return a;',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Cannot redeclare block-scoped variable 'a'",
        },
        used_before_its_declaration: {
          run: 'const a = b; const b = 1; return a;',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Block-scoped variable 'b' used before its declaration",
        },
      },
    },
    ty_check_function_types: {
      name: 'A callback with narrower parameters is reported (`strictFunctionTypes`)',
      cases: {
        argument: {
          run: `return this.go((n: string) => 1);`,
          members: 'go(f: (n: int | string) => int): int { return f(1); }',
          status: 'refused',
          by: 'typescript',
          says: "Types of parameters 'n' and 'n' are incompatible",
        },
        signal_handler: {
          run: 'this.hit.connect((s: string) => {}); return 1;',
          members: 'hit = gd.signal<[n: int]>();',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Types of parameters 's' and 'n' are incompatible",
        },
        engine_callback: {
          run: 'return 1;',
          base: 'Node',
          members: '_process(delta: string): void {}',
          status: 'refused',
          by: 'typescript',
          says: "Property '_process'",
        },
      },
    },
    ty_check_bind: {
      name: 'Wrong arguments for `bind` are reported (`strictBindCallApply`)',
      cases: {
        wrong_type: {
          run: `const f = this.add.bind('a'); return f;`,
          members: 'add(a: int, b: int): int { return a + b; }',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Argument of type 'string' is not assignable to parameter of type 'int'. Type 'string' is not assignable to type 'number'.",
        },
      },
    },
    ty_check_implicit_this: {
      name: '`this` without a type is reported (`noImplicitThis`)',
      cases: {
        function_expression: {
          status: 'refused',
          by: 'converter',
          says: '`this` in a `function`',
          run: 'const f = function () { return this.n; }; return f();',
          members: 'n: int = 1;',
          js: false,
        },
      },
    },
    ty_check_signal: {
      name: 'Wrong arguments of a signal are reported',
      cases: {
        emit: {
          run: `this.hit.emit('a'); return 1;`,
          members: 'hit = gd.signal<[n: int]>();',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Argument of type 'string' is not assignable",
        },
        handler_without_the_argument: {
          run: 'this.hit.connect(() => {}); return 1;',
          members: 'hit = gd.signal<[n: int]>();',
          js: false,
          status: 'refused',
          by: 'converter',
          says: 'takes at most 0 arguments',
        },
      },
    },
    ty_check_await: {
      name: 'A forgotten `await` is reported',
      cases: {
        stored: {
          async: true,
          run: 'const x = this.load(); return x;',
          members: 'async load(): Promise<int> { return 1; }',
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
        },
        in_a_condition: {
          async: true,
          run: 'if (this.load()) return 1; return 2;',
          members: 'async load(): Promise<boolean> { return false; }',
          status: 'refused',
          by: 'converter',
          says: 'Promise value used without `await`',
        },
      },
    },
    ty_check_import: {
      name: 'A wrong import is reported',
      cases: {
        missing_file: {
          run: 'return 1;',
          top: `import { X } from './ty_nope';`,
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Cannot find module './ty_nope'",
        },
        missing_name: {
          run: 'return X;',
          top: `import { X } from './ty_has_y';`,
          files: { ty_has_y: 'export const Y = 1;' },
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "has no exported member 'X'",
        },
        missing_resource: {
          run: `return preload('res://nope.tscn') === null;`,
          js: false,
          status: 'refused',
          by: 'godot',
          says: 'Preload file "res://nope.tscn" does not exist',
        },
      },
    },
    ty_check_readonly_array: {
      name: 'Writes to a `readonly` array are reported',
      note: 'Nothing tells you: the typings have no `ReadonlyArray`, so `readonly int[]` is an ordinary array.',
      cases: {
        element: {
          run: `
const l: readonly int[] = [1, 2];
l[0] = 5;
return l;`,
        },
        method_that_writes: {
          run: `
const l: readonly int[] = [1, 2];
l.append(5);
return l;`,
        },
        given_to_a_writer: {
          run: `
const l: readonly int[] = [1, 2];
this.grow(l);
return l;`,
          members: 'grow(l: int[]): void { l.append(3); }',
        },
      },
    },
    ty_check_fraction: {
      name: 'A fraction for an `int` is reported',
      note: 'Use `int(x)`, `floori(x)` or `roundi(x)`.',
      cases: {
        literal: {
          run: 'const n: int = 2.5; return n;',
          status: 'warned',
          gives: 2,
          says: 'may have a fraction',
        },
        argument: {
          run: 'return this.f(2.5);',
          members: 'f(n: int): int { return n; }',
          status: 'warned',
          gives: 2,
          says: 'may have a fraction',
        },
      },
    },
    ty_check_number_case: {
      name: 'A `case` that a `number` never matches is reported',
      note: 'Nothing tells you. Give the variable the type `int`.',
      cases: {
        switch_on_a_number: {
          run: `
const n: number = 1;
switch (n) {
  case 1: return 'one';
  default: return 'other';
}`,
        },
      },
    },
    ty_check_fallthrough: {
      name: 'A `case` that would go on into the next one is reported',
      note: 'Nothing tells you. Repeat the code in both cases.',
      cases: {
        body_without_a_break: {
          status: 'warned',
          says: 'This case runs into the next one',
          gives: 'a',
          run: `
const n: int = 1;
let s = '';
switch (n) {
  case 1: s += 'a';
  case 2: s += 'b';
}
return s;`,
        },
      },
    },
    ty_check_number_lookup: {
      name: 'A lookup of `2.0` among whole numbers is reported',
      note: 'Nothing tells you. Write `int(x)` around the number.',
      cases: {
        key_that_is_a_number: {
          run: `
const l = [1, 2];
const four: float = 4;
return l.has(four / 2);`,
        },
      },
    },
    ty_check_engine_callback_name: {
      name: 'A misspelled engine callback such as `_Ready` is reported',
      note: 'The names are `_ready`, `_enter_tree`, `_process`.',
      cases: {
        capital_letter: {
          run: 'return 1;',
          base: 'Node',
          members: '_Ready(): void {}',
          status: 'warned',
          says: 'its callback is `_ready`',
          gives: 1,
        },
        camel_case: {
          run: 'return 1;',
          base: 'Node',
          members: '_enterTree(): void {}',
          status: 'warned',
          says: 'its callback is `_enter_tree`',
          gives: 1,
        },
      },
    },
    ty_check_lost_copy: {
      name: 'A change to a copy that is lost is reported',
      note: 'Assign the changed value back.',
      cases: {
        copied_property: {
          run: `
let p = this.position;
p.x = 1;
return this.position.x;`,
          base: 'Node2D',
          js: false,
          expect: 1,
          status: 'refused',
          by: 'converter',
          says: 'is a copy, and nothing reads it after this change: GDScript copies a',
        },
        result_of_a_call: {
          run: `
this.get_pos().x = 5;
return this.pos.x;`,
          members: `
pos: Vector2 = Vector2(1, 1);
get_pos(): Vector2 { return this.pos; }`,
          js: false,
          expect: 5,
          status: 'refused',
          by: 'converter',
          says: 'This changes a copy that is lost:',
        },
        engine_array: {
          run: `
const line = new Line2D();
line.points.append(Vector2(1, 1));
const n = line.points.size();
line.free();
return n;`,
          js: false,
          expect: 1,
        },
      },
    },
    ty_check_unused_result: {
      name: 'A result that is not used is reported',
      note: '`normalized()` and `to_upper()` return a new value and change nothing.',
      cases: {
        vector: {
          run: `
const v = Vector2(3, 4);
v.normalized();
return v.x;`,
          js: false,
          expect: 3,
          status: 'refused',
          by: 'converter',
          says: 'Nothing uses the result:',
        },
        text: {
          run: `
const s = 'a';
s.to_upper();
return s;`,
          status: 'refused',
          by: 'converter',
          says: 'Nothing uses the result:',
        },
      },
    },
    ty_check_captured_variable: {
      name: 'Raw GDScript that uses a variable shared with a closure is reported',
      cases: {
        written_in_the_closure: {
          js: false,
          status: 'refused',
          by: 'converter',
          says: "Raw GDScript can't use `n`",
          run: `
let n: int = 0;
const f = () => { n = 5; };
f();
return gd.eval('n + 1');`,
        },
      },
    },
    ty_check_missing_super: {
      name: 'A missing `super()` is reported',
      cases: {
        parent_with_a_constructor: {
          status: 'refused',
          by: 'converter',
          says: 'The constructor of `TyWithInit` never runs',
          run: 'return new TyNoSuper().n;',
          top: `import { TyNoSuper } from './TyNoSuper';`,
          files: {
            TyWithInit: `
export class TyWithInit extends RefCounted {
  n: int = 0;
  constructor() { this.n = 5; }
}`,
            TyNoSuper: `
import { TyWithInit } from './TyWithInit';
export class TyNoSuper extends TyWithInit {
  m: int = 0;
  constructor() { this.m = 1; }
}`,
          },
          js: false,
          expect: 5,
        },
      },
    },
    ty_check_method_in_text: {
      name: 'A method without `()` in a text is reported',
      note: 'Write `list.size()`.',
      cases: {
        template: {
          run: 'const l: int[] = [1]; return `n ${l.size}`;',
          js: false,
          expect: 'n 1',
          status: 'refused',
          by: 'converter',
          says: 'is the method itself, not its result. Write',
        },
      },
    },
    ty_check_vector_fraction: {
      name: 'A vector part compared with a fraction such as `0.7` is reported',
      note: 'It is never equal. Use `is_equal_approx(v.x, 0.7)`.',
      cases: {
        part_of_a_vector: {
          run: 'const v = Vector2(0.7, 0); return v.x === 0.7;',
          js: false,
          expect: true,
          status: 'warned',
          says: 'has 32 bits, too few for 0.7, so this is always false. Write',
          gives: false,
        },
      },
    },
  },
};
