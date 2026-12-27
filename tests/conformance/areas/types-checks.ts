import type { Area } from '../feature.ts';

export const typesChecks: Area = {
  title: 'Mistakes that TypeScript reports',
  section: 'checks',
  features: {
    ty_check_argument: {
      name: 'Wrong argument types are reported',
      cases: {
        own_method: {
          run: `return this.f('a');`,
          members: 'f(n: int): int { return n; }',
          status: 'refused',
          by: 'typescript',
          says: "Argument of type 'string' is not assignable to parameter of type 'int'.",
        },
        engine_method: {
          run: `
const l: int[] = [];
l.append('a');
return l;`,
          status: 'refused',
          by: 'typescript',
          says: "Argument of type 'string' is not assignable",
        },
        too_few: {
          run: 'return this.f(1);',
          members: 'f(n: int, m: int): int { return n + m; }',
          status: 'refused',
          by: 'typescript',
          says: 'Expected 2 arguments, but got 1',
        },
        too_many: {
          run: 'return this.f(1, 2);',
          members: 'f(n: int): int { return n; }',
          status: 'refused',
          by: 'typescript',
          says: 'Expected 1 arguments, but got 2',
        },
        no_overload: {
          run: 'return this.f(true);',
          members: `
f(n: int): int;
f(n: string): int;
f(n: any): int { return n === null ? 0 : 1; }`,
          status: 'refused',
          by: 'typescript',
          says: 'No overload matches this call',
        },
        generic_constraint: {
          run: 'return this.len(5);',
          members: 'len<T extends { size: int }>(x: T): int { return x.size; }',
          status: 'refused',
          by: 'typescript',
          says: "Argument of type 'number' is not assignable",
        },
        branded_type: {
          run: 'return this.read(5);',
          top: `
declare const brand: unique symbol;
type UserId = int & { readonly [brand]: true };`,
          members: 'read(id: UserId): int { return id * 2; }',
          status: 'refused',
          by: 'typescript',
          says: "is not assignable to parameter of type 'UserId'",
        },
        callback_parameter: {
          run: `return this.go((s: string) => 1);`,
          members: 'go(f: (n: int) => int): int { return f(1); }',
          status: 'refused',
          by: 'typescript',
          says: "Argument of type '(s: string) => number' is not assignable to parameter of type '(n: int) => int'.",
        },
      },
    },
    ty_check_assignment: {
      name: 'Wrong assignments are reported',
      cases: {
        variable: {
          run: `const n: int = 'a'; return n;`,
          status: 'refused',
          by: 'typescript',
          says: "Type 'string' is not assignable to type 'number'",
        },
        field: {
          run: `this.n = 'a'; return this.n;`,
          members: 'n: int = 1;',
          status: 'refused',
          by: 'typescript',
          says: "Type 'string' is not assignable to type 'number'",
        },
        array_element: {
          run: `const l: int[] = [1, 'a']; return l;`,
          status: 'refused',
          by: 'typescript',
          says: "Type 'string' is not assignable to type 'number'",
        },
        literal_type: {
          run: `const m: 'fast' | 'slow' = 'quick'; return m;`,
          status: 'refused',
          by: 'typescript',
          says: `'"quick"' is not assignable`,
        },
        template_pattern: {
          run: `const a: \`item_\${string}\` = 'thing'; return a;`,
          status: 'refused',
          by: 'typescript',
          says: 'is not assignable to type',
        },
        impossible_intersection: {
          run: `const x: string & int = 'a'; return x;`,
          status: 'refused',
          by: 'typescript',
          says: "is not assignable to type 'never'",
        },
        primitive_to_object: {
          run: `const a: object = 5; return a;`,
          status: 'refused',
          by: 'typescript',
          says: "Type 'number' is not assignable to type 'object'",
        },
        constant: {
          run: `const n = 1; n = 2; return n;`,
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Cannot assign to 'n' because it is a constant",
        },
      },
    },
    ty_check_return: {
      name: 'Wrong return types are reported',
      cases: {
        value: {
          run: 'return this.f();',
          members: `f(): int { return 'a'; }`,
          status: 'refused',
          by: 'typescript',
          says: "Type 'string' is not assignable to type 'number'",
        },
        branch_of_a_conditional: {
          run: 'return this.f(true);',
          members: `f(c: boolean): int { return c ? 'a' : 1; }`,
          status: 'refused',
          by: 'typescript',
          says: "Type 'string' is not assignable to type 'number'",
        },
        missing: {
          run: 'return this.f(-1);',
          members: 'f(n: int): int { if (n > 0) return 1; }',
          status: 'refused',
          by: 'typescript',
          says: 'Function lacks ending return statement',
        },
      },
    },
    ty_check_member: {
      name: 'Unknown and missing members are reported',
      cases: {
        typo: {
          run: 'return this.speeed;',
          members: 'speed: int = 1;',
          status: 'refused',
          by: 'typescript',
          says: "Did you mean 'speed'?",
        },
        engine_member: {
          run: `const n: Node = null!; return n.nmae;`,
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Property 'nmae' does not exist on type 'Node'",
        },
        missing_in_a_literal: {
          run: `const o: { a: int; b: int } = { a: 1 }; return o.a;`,
          status: 'refused',
          by: 'typescript',
          says: "Property 'b' is missing",
        },
        extra_in_a_literal: {
          run: `const o: { a: int } = { a: 1, b: 2 }; return o.a;`,
          status: 'refused',
          by: 'typescript',
          says: "'b' does not exist in type",
        },
        nothing_in_common: {
          run: `
const wide = { colour: 'red' };
return this.paint(wide);`,
          members:
            'paint(o: { color?: string; width?: int }): boolean { return o.color == null; }',
          status: 'refused',
          by: 'typescript',
          says: 'has no properties in common',
        },
        tuple_index: {
          run: `
const t: [int, int] = [1, 2];
return t[2] == null;`,
          status: 'refused',
          by: 'typescript',
          says: "has no element at index '2'",
        },
        unknown_key: {
          run: `const k: keyof Stats = 'xp'; return k;`,
          top: 'type Stats = { hp: int; mp: int };',
          status: 'refused',
          by: 'typescript',
          says: 'is not assignable to type',
        },
        missing_in_a_mapped_type: {
          run: `const o: Required<Stats> = {}; return o.hp == null;`,
          top: 'type Stats = { hp?: int };',
          status: 'refused',
          by: 'typescript',
          says: "Property 'hp' is missing",
        },
        same_name_twice: {
          run: 'return { a: 1, a: 2 };',
          status: 'refused',
          by: 'typescript',
          says: 'cannot have multiple properties with the same name',
        },
        without_this: {
          run: 'return speed;',
          members: 'speed: int = 1;',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Did you mean the instance member 'this.speed'?",
        },
        javascript_method: {
          run: 'const l: int[] = []; l.push(1); return l;',
          status: 'refused',
          by: 'typescript',
          says: "Property 'push' does not exist",
        },
        private_member: {
          run: 'return new TyPrivate().n;',
          top: `import { TyPrivate } from './TyPrivate';`,
          files: {
            TyPrivate:
              'export class TyPrivate extends RefCounted { private n: int = 1; }',
          },
          status: 'refused',
          by: 'typescript',
          says: "Property 'n' is private",
        },
      },
    },
    ty_check_unknown: {
      name: 'Use of an `unknown` value is reported',
      cases: {
        operator: {
          run: `const x: unknown = 5; return x + 1;`,
          status: 'refused',
          by: 'typescript',
          says: "'x' is of type 'unknown'",
        },
        parsed_json: {
          run: `
const d = JSON.parse_string('{"a": 1}');
return d.a;`,
          js: false,
          status: 'refused',
          by: 'typescript',
          says: 'unknown',
        },
      },
    },
    ty_check_union: {
      name: 'A union that is not narrowed is reported',
      cases: {
        member_of_one: {
          run: `
const x: { a: int } | { b: int } = this.pick();
return x.a;`,
          members: 'pick(): { a: int } | { b: int } { return { a: 1 }; }',
          status: 'refused',
          by: 'typescript',
          says: "Property 'a' does not exist on type",
        },
        method_of_one: {
          run: `return this.f('a');`,
          members: 'f(x: int | string): string { return x.to_upper(); }',
          status: 'refused',
          by: 'typescript',
          says: "Property 'to_upper' does not exist on type",
        },
        case_not_handled: {
          run: `return this.f({ kind: 'line' });`,
          top: `type Shape = { kind: 'square'; w: int } | { kind: 'line' };`,
          members: `
f(s: Shape): int {
  if (s.kind === 'square') return 1;
  const rest: never = s;
  return rest === null ? 0 : 2;
}`,
          status: 'refused',
          by: 'typescript',
          says: "is not assignable to type 'never'",
        },
        no_overlap: {
          run: `
const m: 'a' | 'b' = this.pick();
return m === 'c';`,
          members: `pick(): 'a' | 'b' { return 'a'; }`,
          status: 'refused',
          by: 'typescript',
          says: 'This comparison appears to be unintentional',
        },
      },
    },
    ty_check_readonly: {
      name: 'Writes to `readonly` members are reported',
      cases: {
        object_member: {
          run: `
const o: { readonly x: int } = { x: 1 };
o.x = 2;
return o.x;`,
          status: 'refused',
          by: 'typescript',
          says: "Cannot assign to 'x' because it is a read-only property",
        },
        field: {
          run: 'this.max = 2; return this.max;',
          members: 'readonly max: int = 1;',
          status: 'refused',
          by: 'typescript',
          says: "Cannot assign to 'max' because it is a read-only property",
        },
        tuple: {
          run: `
const t: readonly [int, string] = [3, 'x'];
t[0] = 1;
return t;`,
          status: 'refused',
          by: 'typescript',
          says: 'read-only property',
        },
        const_object: {
          run: `
const o = { x: 1 } as const;
o.x = 1;
return o.x;`,
          status: 'refused',
          by: 'typescript',
          says: "Cannot assign to 'x' because it is a read-only property",
        },
      },
    },
    ty_check_operators: {
      name: 'Operators on wrong types are reported',
      cases: {
        arithmetic: {
          run: `const s = 'a'; return s * 2;`,
          status: 'refused',
          by: 'typescript',
          says: 'must be of type',
        },
        value_types: {
          run: 'return Vector2(1, 2) + Vector2(3, 4);',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Operator '+' cannot be applied to types 'Vector2' and 'Vector2'",
        },
        never_null: {
          run: `
const s = 'a';
if ({ s }) return s;
return '';`,
          status: 'refused',
          by: 'converter',
          says: 'An object is always true',
        },
        always_true: {
          run: `
if (this.go) return 1;
return 0;`,
          members: 'go(): boolean { return false; }',
          status: 'refused',
          by: 'typescript',
          says: 'This condition will always return true',
        },
        method_without_a_call: {
          run: `const l: int[] = []; return l.size > 0;`,
          js: false,
          status: 'refused',
          by: 'converter',
          says: 'is the method itself, not its result. Write',
        },
      },
    },
    ty_check_null: {
      name: 'A possible `null` is reported (`strictNullChecks`)',
      cases: {
        member: {
          run: `return this.o.n;`,
          members: 'o: { n: int } | null = { n: 1 };',
          status: 'refused',
          by: 'typescript',
          says: 'Object is possibly',
        },
        engine_result: {
          run: `
const n = this.get_node('A');
return n.get_child_count();`,
          base: 'Node',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "'n' is possibly 'null'",
        },
        null_assigned: {
          run: `const s: string = null; return s;`,
          status: 'refused',
          by: 'typescript',
          says: "Type 'null' is not assignable to type 'string'",
        },
        null_for_an_empty_object_type: {
          run: `const a: {} = null; return a;`,
          status: 'refused',
          by: 'typescript',
          says: "Type 'null' is not assignable to type '{}'",
        },
        optional_member: {
          run: `
const o: { n?: int } = { n: 1 };
return o.n + 1;`,
          status: 'refused',
          by: 'typescript',
          says: "possibly 'undefined'",
        },
        dictionary_read: {
          run: `
const d: Dictionary<string, int> = { a: 1 };
return d['a'] + 1;`,
          status: 'refused',
          by: 'typescript',
          says: "possibly 'undefined'",
        },
      },
    },
    ty_check_implicit_any: {
      name: 'A missing type is reported (`noImplicitAny`)',
      cases: {
        parameter: {
          run: 'return this.f(1);',
          members: 'f(n) { return n; }',
          status: 'refused',
          by: 'typescript',
          says: "Parameter 'n' implicitly has an 'any' type",
        },
      },
    },
    ty_check_uninitialized: {
      name: 'A value that is not set is reported',
      cases: {
        field: {
          run: 'return this.n;',
          members: 'n: int;',
          status: 'refused',
          by: 'typescript',
          says: "Property 'n' has no initializer",
        },
        local: {
          run: `
let n: int;
if (this.on) n = 1;
return n;`,
          members: 'on: boolean = true;',
          status: 'refused',
          by: 'typescript',
          says: "Variable 'n' is used before being assigned",
        },
        never_set: {
          run: `
let n: int;
const f = () => n;
return f() == null;`,
          status: 'refused',
          by: 'typescript',
          says: 'used before being assigned',
        },
      },
    },
  },
};
