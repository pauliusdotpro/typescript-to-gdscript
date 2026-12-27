import type { Area } from '../feature.ts';

import { WHY } from './operators-traps.ts';
import { textTraps } from './operators-traps-text.ts';

/** `bump` changes `n`, and `t` logs its argument. */
const COUNTER = `
  n: int = 1;
  log: string[] = [];
  bump(): int {
    this.n += 10;
    return 100;
  }
  t(n: string): string {
    this.log.append(n);
    return n;
  }
  add(n: string): $C {
    this.log.append('add ' + n);
    return this;
  }
  me(n: string): $C {
    this.log.append(n);
    return this;
  }
  three(a: int, b: int, c: int): int[] {
    return [a, b, c];
  }`;

export const operatorsEvaluation: Area = {
  title: 'Evaluation and conversion',
  section: 'syntax',
  features: {
    op_grouping: {
      name: 'Grouping `( )`',
      cases: {
        operators: {
          run: `
let a: int = 9; let yes = true;
return [a - (3 + 2), (a + 1) * 2, -(a + 1), (((a))), 2 ** (1 + 2), !(yes && !yes), (yes ? 1 : 2) + 1];`,
        },
        receivers: {
          run: `
let s = 'a';
return [(s + 'b').to_upper(), ([1, 2]).size(), (this).n, ((x: int) => x + 1)(1), (this.f)(3)];`,
          members: `
  n: int = 5;
  f(n: int): int {
    return n + this.n;
  }`,
        },
        around_other_syntax: {
          run: `
let a: any = 7; let o = this; let d: { n?: int } = { n: 1 };
(a as int) + 1; (d.n)! += 1; (o.n)++; ((this).n) = this.n + 1;
return [(a as int) * 2, (d.n!) * 2, (await this.later()).n, (new $C()).n, ((x: int) => ({ x }))(1), (((((1 + 2)))) * 3), (this.n > 2 && !(this.n > 9)), -(-(-this.n))];`,
          members: `
  n: int = 5;
  async later(): Promise<$C> {
    return this;
  }`,
          async: true,
        },
        lines: {
          run: `
let a: int = 1;
let r = (
  a +
  2 +
  (3 *
    4)
);
return (
  r + 1
);`,
        },
      },
    },
    op_precedence: {
      name: 'Operator precedence',
      cases: {
        arithmetic: {
          run: `
let a: int = 7; let b: int = 2;
return [a + b * 3, a - b - 1, a * b % 4, -(a ** 1), a % b * 3, -a + b, a - -b];`,
        },
        bits: {
          run: `
let a: int = 5; let b: int = 3;
return [a | b & 1, a ^ b | 8, 1 << a - b, a & b << 1, ~a & b, (a & 1) === 1, a + b & 6];`,
        },
        comparisons: {
          run: `
let a: int = 5; let b: int = 1; let f = bool(1);
return [f === a > b, a > b !== b > a, a + 1 > b * 2, !f === f, !(a > b) === f, a > b === true];`,
        },
        logic: {
          run: `
let a = bool(1); let b = bool(0); let d = bool(0);
return [a || b && d, (a || b) && d, !a && b || a, a && !b ? 1 : 2, a === b || a !== b];`,
        },
        words: {
          run: `
let d = { a: 1 }; let o: RefCounted = this; let no = bool(0);
return [
  !('a' in d), 'a' in d && 'b' in d || true, 'a' in d === true, !(o instanceof $C) === no, o instanceof $C && no,
  1 + (await this.later()) * 2, -(await this.later()), !(await this.later()) || no, (await this.later()) ** 2,
];`,
          members: `
  async later(): Promise<int> {
    return 3;
  }`,
          async: true,
        },
        conditions: {
          run: `
let f = (n: int) => n > 3 ? n > 4 ? 'x' : 'y' : n < 0 ? 'neg' : 'z';
let a: int = 5; let no = bool(0);
return [f(5), f(4), f(1), f(-1), (a > 3 ? 1 : 2) + 10, a > 3 ? 1 : 2 + 10, no || a > 3 ? 1 : 2, a > 3 && no ? 1 : 2, a > 3 ? no : !no];`,
        },
        signs_and_powers: {
          run: `
let a: int = 7; let b: int = 2;
return [-a % b, -a - -b, - -a, 20 / (a - b) / b, ~a + 1, -~a, 2 ** b ** 3, (2 ** b) ** 3, 2 * b ** 2, -(b ** 2), (-b) ** 2, a - b * -1, b ** -1.0 * 4];`,
        },
      },
    },
    op_evaluation_order: {
      name: 'Evaluation order from left to right',
      cases: {
        operands: {
          run: `
let r = [this.t('a') + this.t('b'), this.t('c')]; let d = { x: this.t('d'), y: this.t('e') };
if (this.t('f') === this.t('g')) return 'no';
let s = \`\${this.t('h')}\${this.t('i')}\`;
return [r, d, s, this.log];`,
          members: COUNTER,
        },
        index_of_a_call: {
          run: `
let r = this.list(1)[this.bump() - 100]! + this.bump();
return [r, this.n];`,
          members: `${COUNTER}
  list(n: int): int[] {
    return [this.n + n];
  }`,
        },
        chained_arguments: {
          run: `
this.add(this.t('1')).add(this.t('2')).add(this.t('3'));
return this.log;`,
          members: COUNTER,
        },
        receiver_and_argument: {
          run: `
this.me('object').add(this.t('argument'));
return this.log;`,
          members: COUNTER,
        },
        field_then_call: {
          run: 'return this.n + this.bump();',
          members: COUNTER,
        },
        arguments: {
          run: 'return this.three(this.n, this.bump(), this.n);',
          members: COUNTER,
        },
        array_literal: {
          run: 'return [this.n, this.bump(), this.n];',
          members: COUNTER,
        },
        object_literal: {
          run: 'return { a: this.n, b: this.bump(), c: this.n };',
          members: COUNTER,
        },
        comparison: {
          run: 'return this.n < this.bump() - 95;',
          members: COUNTER,
        },
        await: {
          run: 'return this.n + (await this.later());',
          members: `
  n: int = 1;
  async later(): Promise<int> {
    this.n = 10;
    return 5;
  }`,
          async: true,
        },
        function_and_argument: {
          run: `
this.pick()(this.t('argument'));
return this.log;`,
          members: `${COUNTER}
  pick(): (s: string) => string {
    this.log.append('function');
    return (s) => s;
  }`,
        },
        index_and_argument: {
          run: `
[this][this.zero()]!.add(this.t('argument'));
return this.log;`,
          members: `${COUNTER}
  zero(): int {
    this.log.append('index');
    return 0;
  }`,
        },
        getter_then_call: {
          run: 'return [this.got + this.bump(), this.got];',
          members: `${COUNTER}
  get got(): int {
    return this.n;
  }`,
        },
        static_then_call: {
          run: 'return $C.count + $C.up();',
          members: `
  static count: int = 1;
  static up(): int {
    $C.count += 10;
    return 100;
  }`,
        },
        element_then_call: {
          run: `
return [this.list[0]! + this.change(), this.list[0]];`,
          members: `
  list: int[] = [1];
  change(): int {
    this.list[0] = 50;
    return 100;
  }`,
        },
        new_arguments: {
          run: `
let r = [this.t('a'), new $C().t(this.t('b')), str(this.t('c')), maxi(len(this.t('d')), len(this.t('e')))];
return [r, this.log];`,
          members: COUNTER,
        },
        in_a_lambda: {
          run: `
let f = () => this.n + this.bump();
return f();`,
          members: COUNTER,
        },
        template: {
          run: 'return `${this.n} ${this.bump()} ${this.n}`;',
          members: COUNTER,
        },
        changed_from_outside: {
          js: false,
          expect: [
            [1, 0, 9],
            [2, 0, 8],
          ],
          run: 'return [[this.n, this.raw(), this.n], [this.m, this.by_name(), this.m]];',
          members: `
  n: int = 1;
  m: int = 2;
  raw(): int {
    gd.eval('self.n = 9');
    return 0;
  }
  by_name(): int {
    this.set('m', 8);
    return 0;
  }`,
        },
        changed_while_waiting: {
          js: false,
          expect: [3, 1, 7],
          async: true,
          base: 'Node',
          run: `
const tree = Engine.get_main_loop() as SceneTree;
tree.root.add_child(this);
const r = [this.late, await this.wait(tree), this.late];
tree.root.remove_child(this);
return r;`,
          members: `
  late: int = 3;
  async wait(tree: SceneTree): Promise<int> {
    const tween = tree.create_tween();
    tween.tween_property(this, 'late', 7, 0.01);
    await tween.finished;
    return 1;
  }`,
        },
        dictionaries: {
          js: false,
          expect: [
            [1, 100, 11],
            ['k11', 'k'],
            [11, 100, 21],
          ],
          run: `
const a = gd.dict<int, int>([[1, this.n], [2, this.bump()], [3, this.n]]);
const b = { ['k' + str(this.n)]: this.t('v'), [this.t('k')]: this.n };
const c = gd.dict<string, int>([['a', this.n], ['b', this.bump()], ['c', this.n]]);
return [a.values(), b.keys(), c.values()];`,
          members: COUNTER,
        },
        module_initializers: {
          run: 'return m.all();',
          top: "import * as m from './order_module';",
          files: {
            order_module: `
let seen: int = 0;
function next(): int { seen += 1; return seen; }
function maybe(): int | null { return null; }
export const A = maybe() ?? next();
export const B = [seen, next(), seen];
export let c: int = next() * 10 + next();
export function all(): unknown { return [A, B, c, seen]; }`,
          },
        },
        static_initializers: {
          run: 'return [$C.a, $C.b, new $C().c];',
          members: `
  static seen: int = 0;
  static next(): int { $C.seen += 1; return $C.seen; }
  static maybe(): int | null { return null; }
  static a: int = $C.maybe() ?? $C.next();
  static b: int[] = [$C.seen, $C.next(), $C.seen];
  c: int = $C.maybe() ?? 7;`,
        },
        target_parts: {
          run: `
this.at('a').list[this.i('b')] = this.i('c');
this.at('d').list[this.i('e')]! += this.i('f');
this.at('g').list[this.i('h')]!++;
return [this.list, this.log];`,
          members: `
  log: string[] = [];
  list: int[] = [1, 2, 3];
  at(s: string): $C {
    this.log.append(s);
    return this;
  }
  i(s: string): int {
    this.log.append(s);
    return 1;
  }`,
        },
        replaced_target: {
          run: `
const old = this.list;
this.list[0] = this.renew();
this.o.n = this.renew_o();
return [old, this.list, this.o.n, this.was.n];`,
          members: `
  list: int[] = [1];
  o: { n: int } = { n: 1 };
  was: { n: int } = this.o;
  renew(): int {
    this.list = [5, 6];
    return 9;
  }
  renew_o(): int {
    this.o = { n: 4 };
    return 7;
  }`,
        },
        signal_and_engine_calls: {
          js: false,
          expect: [1, 'later', 5],
          run: `
this.changed.connect(() => { this.n = 5; });
const r = [this.n, this.fire(), this.n];
return r;`,
          members: `
  changed = gd.signal();
  n: int = 1;
  fire(): string {
    this.changed.emit();
    return 'later';
  }`,
        },
        engine_setter_that_signals: {
          js: false,
          expect: [1, 4],
          base: 'Node2D',
          run: `
(Engine.get_main_loop() as SceneTree).root.add_child(this);
this.visibility_changed.connect(() => { this.n = 4; });
const r = [this.n, (this.visible = false) ? 0 : this.n];
(Engine.get_main_loop() as SceneTree).root.remove_child(this);
return r;`,
          members: '  n: int = 1;',
        },
        locals_and_parameters: {
          run: `
let a: int = 1;
const r = [a, (a = 5), a, a++, a];
return [r, this.f(2)];`,
          members: `
  f(n: int): int[] {
    return [n, (n += 1), n * (n = 10), n];
  }`,
        },
        nested_conditions: {
          run: `
const r: string[] = [];
if (this.n > this.bump()) r.append('a');
else if (this.n + this.bump() < 0) r.append('b');
else if (this.n < this.bump()) r.append('c');
else r.append('d');
return [r, this.n];`,
          members: COUNTER,
        },
        line_breaks_in_text: {
          run: `
const r: unknown[] = [];
if (this.n > this.bump()) r.append('no');
else if (len(this.t(\`a
  "b" # c
\`)) + this.bump() > 0) r.append([this.log, { k: this.n, // it's
  l: this.t(\`x
y\`), m: this.bump() }]);
return r;`,
          members: COUNTER,
        },
        in_a_case: {
          run: `
const r: string[] = [];
switch (this.n + this.bump()) {
  case 101: r.append('sum'); if (this.n - this.bump() > 0) break; r.append('after'); break;
  default: r.append('none');
}
return [r, this.n];`,
          members: COUNTER,
        },
        with_comments: {
          run: `
// before
const r = [
  this.n, // first
  /* second */ this.bump(),
  this.n, // third
];
return r; // done`,
          members: COUNTER,
        },
        inherited_method: {
          file: `
export class $C extends RefCounted {
  n: int = 1;
  sum(): int { return this.n * 2 + this.step(); }
  list(): int[] { return [this.n, this.step()]; }
  step(): int { return 1; }
  run() { const child = new $C.Child(); return [child.sum(), child.n, new $C.Child().list()]; }
}
export namespace $C {
  export class Child extends $C {
    step(): int { this.n = 50; return 3; }
  }
}`,
        },
        through_an_interface: {
          run: `
const view: { n: int } = this;
return [view.n, this.bump(), view.n];`,
          members: COUNTER,
        },
        replaced_receiver: {
          run: `
this.next = new $C();
let old = this.next;
this.next.me(this.swap());
return [old.log, this.next.log];`,
          members: `${COUNTER}
  next: $C = null!;
  swap(): string {
    this.next = new $C();
    return 'x';
  }`,
        },
      },
    },
    op_string_conversion: {
      name: 'Conversion to a string',
      note: 'Godot writes some values another way than JavaScript.',
      cases: {
        ...textTraps((x) => `String(${x})`),
        plus_number: {
          run: `
let n: int = 5;
return 'hp ' + n;`,
        },
        joined_values: {
          run: `
let whole: float = 3; let half: float = 0.5; let none: RefCounted | null = null;
let big: float = 1e21; let on = bool(1);
return ['a' + whole, half + 'a', 'a' + none, 'a' + big, on + 'a', 1 + 2 + 'a' + 1 + 2];`,
        },
        joined_in_place: {
          run: `
let s = 'a'; let n: float = 2;
s += n; s += this.hp; s += true; s += null;
return s;`,
          members: 'hp: int = 5;',
        },
        joined_in_order: {
          run: `
const s = this.next() + 'a' + this.next() + 'b' + this.n;
return s;`,
          members: 'n: int = 0;\nnext(): int { this.n += 1; return this.n; }',
        },
        number_plus_string: {
          run: `
let n: int = 5;
return n + 1 + ' hp';`,
        },
        plus_any: {
          run: `
let x: any = 5;
return 'hp ' + x;`,
        },
        dictionary_key: {
          run: `
let d: any = {}; let n: int = 1;
d[n] = 'a'; d['1'] = 'b';
return d.size();`,
          status: 'differs',
          gives: 2,
          doc: 'caveats: Number keys',
        },
      },
    },
    op_number_conversion: {
      name: 'Conversion to a number in arithmetic',
      note: 'Convert with `int(x)` or `float(x)`, which give 0 for text without a number.',
      cases: {
        int_and_float: {
          run: `
let i: int = 3; let f: float = 2; let big: int = 9007199254740991; let d: Record<string, int> = { k: 3 };
return [i / f, i * f, i + f, i > f, f === 2, i - 0.5, big + 0.0, d['k']! / f, -i / f, i ** f, i / 2.0];`,
        },
        json: {
          run: `
let d = JSON.parse_string('{"n": 3}') as { n: int }; let i: int = 2;
return [d.n / i, d.n + i, i ** d.n];`,
          js: false,
          expect: [1.5, 5, 8],
        },
        json_text: {
          run: `
let d = JSON.parse_string('{"n": "3"}') as { n: any };
return d.n * 2;`,
          js: false,
          expect: 6,
          status: 'fails',
          says: 'Invalid operands',
          why: WHY.convert,
        },
        ...Object.fromEntries(
          Object.entries({
            string: "'6'",
            boolean: 'true',
            null: 'null',
            array: '[2]',
          }).map(([name, value]) => [
            name,
            {
              run: `let x: any = ${value};\nreturn 5 - x;`,
              status: 'fails' as const,
              says: 'Invalid operands',
              why: WHY.convert,
            },
          ]),
        ),
      },
    },
  },
};
