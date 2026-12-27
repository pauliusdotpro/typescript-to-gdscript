import type { Area } from '../feature.ts';
import {
  GD_TREE,
  godot,
  NO_TWIN,
  TREE,
  fractionIntoInt,
} from './godot-shared.ts';

const HIT = `
  log: unknown[] = [];
  hit = gd.signal<[amount: int, by: string]>();
  on_hit(amount: int, by: string): void {
    this.log.append(by + str(amount));
  }`;
const GD_HIT = `
var log = []
signal hit(amount: int, by: String)
func on_hit(amount, by):
  log.append(by + str(amount))`;

export const godotSignals: Area = {
  title: 'GDScript: signals',
  section: 'godot',
  features: {
    gd_signal: {
      name: '`signal`',
      note: 'Declared as a field: `hit = gd.signal<[amount: int]>();`.',
      cases: {
        connect_and_emit: godot(
          ['x3'],
          {
            run: "this.hit.connect(this.on_hit);\nthis.hit.emit(3, 'x');\nreturn this.log;",
            members: HIT,
          },
          "hit.connect(on_hit)\nhit.emit(3, 'x')\nreturn log",
          GD_HIT,
        ),
        declared_arguments: godot(
          [
            [
              'hit',
              ['amount', 2],
              ['by', 4],
              ['at', 5],
              ['who', 24],
              ['any', 0],
            ],
            ['died'],
          ],
          {
            run: `
let list: unknown[] = [];
for (let s of (this.get_script() as GDScript).get_script_signal_list()) {
  let one: unknown[] = [s.get('name')];
  for (let a of s.get('args') as Dictionary[]) one.append([a.get('name'), a.get('type')]);
  list.append(one);
}
return list;`,
            members:
              '  hit = gd.signal<[amount: int, by: string, at: Vector2, who: Node, any: unknown]>();\n  died = gd.signal();',
          },
          'var list = []\nfor s in get_script().get_script_signal_list():\n  var one = [s.name]\n  for a in s.args: one.append([a.name, a.type])\n  list.append(one)\nreturn list',
          'signal hit(amount: int, by: String, at: Vector2, who: Node, any)\nsignal died',
        ),
        as_value: godot(
          ['hit', ['x1'], true],
          {
            run: "let s: Signal<[amount: int, by: string]> = this.hit;\ns.connect(this.on_hit);\nthis.hit.emit(1, 'x');\nreturn [str(s.get_name()), this.log, s.get_object() === this];",
            members: HIT,
          },
          "var s = hit\ns.connect(on_hit)\nhit.emit(1, 'x')\nreturn [str(s.get_name()), log, s.get_object() == self]",
          GD_HIT,
        ),
        as_parameter: godot(
          [4, 5],
          {
            run: 'this.listen(this.moved);\nthis.moved.emit(4);\nthis.moved.emit(5);\nreturn this.got;',
            members:
              '  got: int[] = [];\n  moved = gd.signal<[n: int]>();\n  listen(s: Signal<[n: int]>): void {\n    s.connect((n) => { this.got.append(n); });\n  }',
          },
          'listen(moved)\nmoved.emit(4)\nmoved.emit(5)\nreturn got',
          'var got = []\nsignal moved(n)\nfunc listen(s: Signal):\n  s.connect(func(n): got.append(n))',
        ),
        inherited: godot(
          [3, 'base 3'],
          {
            run: 'let got: unknown[] = [];\nlet c = new $C.Child();\nc.hit.connect((n) => { got.append(n); });\nc.hit.connect(c.on_hit.bind(got));\nc.fire();\nreturn got;',
            namespace: `
  export class Base extends RefCounted {
    hit = gd.signal<[int]>();
    on_hit(n: int, got: unknown[]): void {
      got.append('base ' + str(n));
    }
  }
  export class Child extends Base {
    fire(): void {
      this.hit.emit(3);
    }
  }`,
          },
          'var got = []\nvar c = Child.new()\nc.hit.connect(func(n): got.append(n))\nc.hit.connect(c.on_hit.bind(got))\nc.fire()\nreturn got',
          "class Base:\n  signal hit(n)\n  func on_hit(n, got):\n    got.append('base ' + str(n))\nclass Child extends Base:\n  func fire():\n    hit.emit(3)",
        ),
        per_object: godot(
          ['a'],
          {
            run: "let a = new $C.Part(); let b = new $C.Part(); let got: string[] = [];\na.hit.connect(() => { got.append('a'); });\nb.hit.emit();\na.hit.emit();\nreturn got;",
            namespace:
              '  export class Part extends RefCounted {\n    hit = gd.signal();\n  }',
          },
          "var a = Part.new()\nvar b = Part.new()\nvar got = []\na.hit.connect(func(): got.append('a'))\nb.hit.emit()\na.hit.emit()\nreturn got",
          'class Part:\n  signal hit',
        ),
      },
    },
    gd_signal_emit: {
      name: '`emit`',
      cases: {
        order: godot(
          ['a1', 'b1', 'method1', 'end'],
          {
            run: `
this.hit.connect((n) => { this.log.append('a' + str(n)); });
this.hit.connect((n) => { this.log.append('b' + str(n)); });
this.hit.connect(this.on_hit);
this.hit.emit(1);
this.log.append('end');
return this.log;`,
            members:
              "  log: string[] = [];\n  hit = gd.signal<[int]>();\n  on_hit(n: int): void {\n    this.log.append('method' + str(n));\n  }",
          },
          "hit.connect(func(n): log.append('a' + str(n)))\nhit.connect(func(n): log.append('b' + str(n)))\nhit.connect(on_hit)\nhit.emit(1)\nlog.append('end')\nreturn log",
          "var log = []\nsignal hit(n)\nfunc on_hit(n):\n  log.append('method' + str(n))",
        ),
        whole_number_for_float: godot(
          [1.5, 2.5, 3.5],
          {
            run: 'let got: float[] = []; let n: int = 5; let list: int[] = [7];\nthis.moved.connect((x) => { got.append(x / 2); });\nthis.moved.emit(3);\nthis.moved.emit(n);\nthis.moved.emit(list[0]!);\nreturn got;',
            members: '  moved = gd.signal<[x: float]>();',
          },
          NO_TWIN.numbers,
        ),
        whole_number_for_float_by_name: {
          unrelated: 'never frees this object',
          ...godot(
            [1.5],
            {
              run: "this.moved.connect((x) => { this.got.append(x / 2); });\nthis.emit_signal('moved', 3);\nreturn this.got;",
              members:
                '  got: float[] = [];\n  moved = gd.signal<[x: float]>();',
            },
            NO_TWIN.numbers,
          ),
        },
        nested: godot(
          ['in 1', 'in 0', 'out 0', 'out 1'],
          {
            run: 'this.hit.connect(this.on_hit);\nthis.hit.emit(1);\nreturn this.log;',
            members:
              "  log: string[] = [];\n  hit = gd.signal<[int]>();\n  on_hit(n: int): void {\n    this.log.append('in ' + str(n));\n    if (n > 0) this.hit.emit(n - 1);\n    this.log.append('out ' + str(n));\n  }",
          },
          'hit.connect(on_hit)\nhit.emit(1)\nreturn log',
          "var log = []\nsignal hit(n)\nfunc on_hit(n):\n  log.append('in ' + str(n))\n  if n > 0: hit.emit(n - 1)\n  log.append('out ' + str(n))",
        ),
        shares_objects: godot(
          [[1, 2], 5],
          {
            run: "let list: int[] = [1]; let d: Dictionary = { a: 1 };\nthis.hit.connect((l, e) => { l.append(2); e['a'] = 5; });\nthis.hit.emit(list, d);\nreturn [list, d['a']];",
            members: '  hit = gd.signal<[int[], Dictionary]>();',
          },
          "var list = [1]\nvar d = {'a': 1}\nhit.connect(func(l, e):\n  l.append(2)\n  e['a'] = 5\n)\nhit.emit(list, d)\nreturn [list, d['a']]",
          'signal hit(l, e)',
        ),
        null_and_no_handler: godot(
          [[null], 0],
          {
            run: 'this.hit.emit(null);\nlet n = this.got.size();\nthis.hit.connect((x) => { this.got.append(x); });\nthis.hit.emit(null);\nreturn [this.got, n];',
            members:
              '  got: unknown[] = [];\n  hit = gd.signal<[Node | null]>();',
          },
          'hit.emit(null)\nvar n = got.size()\nhit.connect(func(x): got.append(x))\nhit.emit(null)\nreturn [got, n]',
          'var got = []\nsignal hit(x)',
        ),
        by_name: godot(
          ['x2'],
          {
            run: "this.hit.connect(this.on_hit);\nthis.emit_signal('hit', 2, 'x');\nreturn this.log;",
            members: HIT,
          },
          "hit.connect(on_hit)\nemit_signal('hit', 2, 'x')\nreturn log",
          GD_HIT,
        ),
        floats_in_other_places: godot(
          [2.5, 3.5, 4.5, 0.5],
          {
            run: 'let got: float[] = []; let n: int = 1;\nthis.shape.connect((d) => { got.append(d.n / 2); });\nthis.list.connect((l) => { got.append(l[0]! / 2); });\nthis.maybe.connect((x) => { if (x !== null) got.append(x / 2); });\nthis.shape.emit({ n: 5 });\nthis.list.emit([7]);\nthis.maybe.emit(9);\nthis.maybe.emit(n);\nreturn got;',
            members:
              '  shape = gd.signal<[d: { n: float }]>();\n  list = gd.signal<[l: float[]]>();\n  maybe = gd.signal<[x: float | null]>();',
          },
          NO_TWIN.numbers,
        ),
        fraction_into_int: fractionIntoInt(2.5, 2, {
          run: 'let f: float = 2.5;\nthis.hit.connect(this.on_hit);\nthis.hit.emit(f);\nreturn this.v;',
          members:
            '  v: float = 0;\n  hit = gd.signal<[n: int]>();\n  on_hit(n: int): void {\n    this.v = n;\n  }',
        }),
      },
    },
    gd_signal_connect: {
      name: '`connect` and `disconnect`',
      note: 'A handler has to take every argument, or drop the last ones with `unbind(n)`.',
      cases: {
        disconnect: godot(
          [['x3'], true, false],
          {
            run: `
this.hit.connect(this.on_hit);
let connected = this.hit.is_connected(this.on_hit);
this.hit.emit(3, 'x');
this.hit.disconnect(this.on_hit);
this.hit.emit(4, 'y');
return [this.log, connected, this.hit.is_connected(this.on_hit)];`,
            members: HIT,
          },
          "hit.connect(on_hit)\nvar connected = hit.is_connected(on_hit)\nhit.emit(3, 'x')\nhit.disconnect(on_hit)\nhit.emit(4, 'y')\nreturn [log, connected, hit.is_connected(on_hit)]",
          GD_HIT,
        ),
        bind_and_unbind: godot(
          ['7end', '0'],
          {
            run: "this.died.connect(this.on_died.bind('end'));\nthis.died.connect(this.none.unbind(1));\nthis.died.emit(7);\nreturn this.log;",
            members: `
  log: string[] = [];
  died = gd.signal<[int]>();
  on_died(n: int, word: string): void {
    this.log.append(str(n) + word);
  }
  none(): void {
    this.log.append('0');
  }`,
          },
          "died.connect(on_died.bind('end'))\ndied.connect(none.unbind(1))\ndied.emit(7)\nreturn log",
          "var log = []\nsignal died(n)\nfunc on_died(n, word):\n  log.append(str(n) + word)\nfunc none():\n  log.append('0')",
        ),
        one_shot: godot(
          [['x1'], 0],
          {
            run: `
let error = this.hit.connect(this.on_hit, Object.CONNECT_ONE_SHOT);
this.hit.emit(1, 'x');
this.hit.emit(2, 'x');
return [this.log, error];`,
            members: HIT,
          },
          "var error = hit.connect(on_hit, CONNECT_ONE_SHOT)\nhit.emit(1, 'x')\nhit.emit(2, 'x')\nreturn [log, error]",
          GD_HIT,
        ),
        deferred: godot(
          [[], ['x1']],
          {
            async: true,
            run: `
this.hit.connect(this.on_hit, Object.ConnectFlags.CONNECT_DEFERRED | Object.CONNECT_ONE_SHOT);
this.hit.emit(1, 'x');
let before = this.log.duplicate();
await ${TREE}.process_frame;
return [before, this.log];`,
            members: HIT,
          },
          `hit.connect(on_hit, CONNECT_DEFERRED | CONNECT_ONE_SHOT)\nhit.emit(1, 'x')\nvar before = log.duplicate()\nawait ${GD_TREE}.process_frame\nreturn [before, log]`,
          GD_HIT,
        ),
        disconnect_while_emitting: godot(
          ['a', 'b', '|', 'b'],
          {
            run: "this.hit.connect(this.a);\nthis.hit.connect(this.b);\nthis.hit.emit();\nthis.log.append('|');\nthis.hit.emit();\nreturn this.log;",
            members:
              "  log: string[] = [];\n  hit = gd.signal();\n  a(): void {\n    this.log.append('a');\n    this.hit.disconnect(this.a);\n  }\n  b(): void {\n    this.log.append('b');\n  }",
          },
          "hit.connect(a)\nhit.connect(b)\nhit.emit()\nlog.append('|')\nhit.emit()\nreturn log",
          "var log = []\nsignal hit\nfunc a():\n  log.append('a')\n  hit.disconnect(a)\nfunc b():\n  log.append('b')",
        ),
        async_handler: godot(
          [
            ['start', 'emitted'],
            ['start', 'emitted', 'end'],
          ],
          {
            async: true,
            run: `this.hit.connect(this.work);\nthis.hit.emit();\nthis.log.append('emitted');\nlet first = this.log.duplicate();\nawait ${TREE}.process_frame;\nawait ${TREE}.process_frame;\nreturn [first, this.log];`,
            members: `  log: string[] = [];\n  hit = gd.signal();\n  async work() {\n    this.log.append('start');\n    await ${TREE}.process_frame;\n    this.log.append('end');\n  }`,
          },
          `hit.connect(work)\nhit.emit()\nlog.append('emitted')\nvar first = log.duplicate()\nawait ${GD_TREE}.process_frame\nawait ${GD_TREE}.process_frame\nreturn [first, log]`,
          `var log = []\nsignal hit\nfunc work():\n  log.append('start')\n  await ${GD_TREE}.process_frame\n  log.append('end')`,
        ),
        captured_local: {
          run: 'let n: int = 0;\nlet s = this.count(() => { n += 1; });\nreturn [n, s];',
          members:
            '  count(f: () => void): int {\n    f();\n    f();\n    return 2;\n  }',
        },
        engine_signal: godot(
          ['Part', 1, 2.5],
          {
            base: 'Node',
            run: `
this.child_entered_tree.connect((child) => { this.seen = str(child.name); this.n += 1; });
let part = new Node();
part.name = 'Part';
this.add_child(part);
${TREE}.root.add_child(this);
${TREE}.root.remove_child(this);
let bar = new HSlider();
let half: float[] = [];
${TREE}.root.add_child(bar);
bar.value_changed.connect((v) => { half.append(v / 2); });
bar.value = 5;
bar.free();
return [this.seen, this.n, half[0]];`,
            members: "  seen: string = '';\n  n: int = 0;",
          },
          `
child_entered_tree.connect(func(child):
  seen = str(child.name)
  n += 1
)
var part = Node.new()
part.name = 'Part'
add_child(part)
${GD_TREE}.root.add_child(self)
${GD_TREE}.root.remove_child(self)
var bar = HSlider.new()
var half = []
${GD_TREE}.root.add_child(bar)
bar.value_changed.connect(func(v): half.append(v / 2))
bar.value = 5
bar.free()
return [seen, n, half[0]]`,
          "var seen = ''\nvar n = 0",
        ),
      },
    },
    gd_user_signal: {
      name: '`add_user_signal`',
      cases: {
        added: godot(
          [true, 5, false],
          {
            run: `
this.add_user_signal('late', [{ name: 'n', type: Variant.Type.TYPE_INT }]);
this.connect('late', (n: int) => { this.n = n; });
this.emit_signal('late', 5);
return [this.has_user_signal('late'), this.n, this.has_signal('never')];`,
            members: '  n: int = 0;',
          },
          "add_user_signal('late', [{name = 'n', type = TYPE_INT}])\nconnect('late', func(x): n = x)\nemit_signal('late', 5)\nreturn [has_user_signal('late'), n, has_signal('never')]",
          'var n = 0',
        ),
      },
    },
  },
};
