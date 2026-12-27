import type { Area } from '../feature.ts';
import {
  GD_TREE,
  godot,
  NO_TWIN,
  refused,
  SOURCE,
  TREE,
  fractionIntoInt,
} from './godot-shared.ts';

const FRAME = `await ${TREE}.process_frame;`;
const GD_FRAME = `await ${GD_TREE}.process_frame`;

export const godotFunctions: Area = {
  title: 'GDScript: callables and coroutines',
  section: 'godot',
  features: {
    gd_callable: {
      name: '`Callable`',
      note: 'A function in a variable is called directly: `f(1)` becomes `f.call(1)`. For `callv` with an array write `(f as Callable).callv(list)`.',
      cases: {
        method: godot(
          [3, 'add', true, 2, true],
          {
            run: 'let f = this.add;\nlet c = f as Callable;\nreturn [f(1, 2), str(c.get_method()), c.is_valid(), c.get_argument_count(), c.get_object() === this];',
            members: '  add(a: int, b: int): int {\n    return a + b;\n  }',
          },
          'var f = add\nreturn [f.call(1, 2), str(f.get_method()), f.is_valid(), f.get_argument_count(), f.get_object() == self]',
          'func add(a, b):\n  return a + b',
        ),
        by_name: godot(
          [5, true, false, true],
          {
            run: "let c = Callable(this, 'five');\nlet none = Callable(this, 'nothing');\nreturn [c.call(), c.is_valid(), none.is_valid(), Callable().is_null()];",
            members: '  five(): int {\n    return 5;\n  }',
          },
          "var c = Callable(self, 'five')\nvar none = Callable(self, 'nothing')\nreturn [c.call(), c.is_valid(), none.is_valid(), Callable().is_null()]",
          'func five():\n  return 5',
        ),
        whole_number_for_float: godot(
          [1.5, 1.5, 1.5],
          {
            run: 'let f = this.half; let n: int = 3; let c = f as Callable;\nreturn [f(3), f(n), c.call(3)];',
            members: '  half(x: float): float {\n    return x / 2;\n  }',
          },
          'var f = half\nvar n = 3\nreturn [f.call(3), f.call(n), f.call(3)]',
          'func half(x: float) -> float:\n  return x / 2',
        ),
        whole_number_for_float_lambda: godot(
          [1.5, 1.5],
          {
            run: 'let f = (x: float) => x / 2; let n: int = 3;\nreturn [f(3), f(n)];',
          },
          'var f = func(x: float): return x / 2\nvar n = 3\nreturn [f.call(3), f.call(n)]',
        ),
        callv: godot(
          [6, 1.5],
          {
            run: 'let list: int[] = [1, 2, 3];\nreturn [(this.sum as Callable).callv(list), this.half.callv([3])];',
            members:
              '  sum(a: int, b: int, c: int): int {\n    return a + b + c;\n  }\n  half(x: float): float {\n    return x / 2;\n  }',
          },
          'return [sum.callv([1, 2, 3]), half.callv([3])]',
          'func sum(a, b, c):\n  return a + b + c\nfunc half(x: float):\n  return x / 2',
        ),
        callv_of_a_list: refused(
          'typescript',
          'cannot be assigned to the mutable type',
          {
            run: 'let list: int[] = [1, 2];\nreturn this.sum.callv(list);',
            members: '  sum(a: int, b: int): int {\n    return a + b;\n  }',
          },
        ),
        static_and_inherited: godot(
          [6, 'child', 'child'],
          {
            run: 'let f = $C.twice; let c = new $C.Child(); let g = c.who; let b: $C.Base = c;\nreturn [f(3), g(), b.who.call()];',
            members: '  static twice(x: int): int {\n    return x * 2;\n  }',
            namespace:
              "  export class Base extends RefCounted {\n    who(): string {\n      return 'base';\n    }\n  }\n  export class Child extends Base {\n    who(): string {\n      return 'child';\n    }\n  }",
          },
          'var f = twice\nvar c = Child.new()\nvar g = c.who\nvar b: Base = c\nreturn [f.call(3), g.call(), b.who.call()]',
          "static func twice(x):\n  return x * 2\nclass Base:\n  func who():\n    return 'base'\nclass Child extends Base:\n  func who():\n    return 'child'",
        ),
        compared: godot(
          [true, false, true],
          {
            run: 'let f = this.a; let g = this.a; let h = this.b;\nreturn [f === g, f === h, f.hash() === g.hash()];',
            members: '  a(): void {}\n  b(): void {}',
          },
          'return [a == a, a == b, a.hash() == a.hash()]',
          'func a(): pass\nfunc b(): pass',
        ),
        in_field_and_array: godot(
          [8, 9, 3, 5],
          {
            run: "let first = this.f(4);\nthis.f = (x: int) => x + 5;\nlet fs: ((x: int) => int)[] = [this.f, (x) => x - 1];\nlet d: Record<string, () => int> = { five: () => 5 };\nreturn [first, this.f(4), fs[1]!(4), d['five']!()];",
            members: '  f: (x: int) => int = (x: int) => x * 2;',
          },
          "var first = f.call(4)\nf = func(x): return x + 5\nvar fs = [f, func(x): return x - 1]\nvar d = {'five': func(): return 5}\nreturn [first, f.call(4), fs[1].call(4), d['five'].call()]",
          'var f = func(x): return x * 2',
        ),
        floats_in_shapes: godot(
          [2.5, [0.5, 1]],
          {
            run: 'let f = (x: { n: float }) => x.n / 2; let l: int[] = [1, 2];\nreturn [f({ n: 5 }), l.map((x: float) => x / 2)];',
          },
          NO_TWIN.numbers,
        ),
        fraction_into_int: fractionIntoInt([2.5, 2.5], [2, 2], {
          run: 'let f = (n: int) => n; let g = this.same;\nreturn [f(2.5), g(2.5)];',
          members: '  same(n: int): int {\n    return n;\n  }',
        }),
      },
    },
    gd_callable_bind: {
      name: '`bind` and `unbind`',
      note: 'The bound arguments come after the ones of the call.',
      cases: {
        order: godot(
          ['1ab', '1', 1, ['a', 'b']],
          {
            run: "let f = this.join.bind('a', 'b');\nlet g = this.show.unbind(1);\nreturn [f(1), g(1, 9), (f as Callable).get_argument_count(), (f as Callable).get_bound_arguments()];",
            members:
              '  join(a: int, b: string, c: string): string {\n    return str(a) + b + c;\n  }\n  show(a: int): string {\n    return str(a);\n  }',
          },
          "var f = join.bind('a', 'b')\nvar g = show.unbind(1)\nreturn [f.call(1), g.call(1, 9), f.get_argument_count(), f.get_bound_arguments()]",
          'func join(a, b, c):\n  return str(a) + b + c\nfunc show(a):\n  return str(a)',
        ),
        twice: godot(
          'cab',
          {
            run: "return this.join.bind('b').bind('a')('c');",
            members:
              '  join(a: string, b: string, c: string): string {\n    return a + b + c;\n  }',
          },
          "return join.bind('b').bind('a').call('c')",
          'func join(a, b, c):\n  return a + b + c',
        ),
        whole_number_for_float: godot(
          [1.5, 2.5],
          {
            run: 'let n: int = 5; let g = (x: float) => x / 2;\nreturn [this.half.bind(3)(), g.bind(n)()];',
            members: '  half(x: float): float {\n    return x / 2;\n  }',
          },
          'var n = 5\nvar g = func(x: float): return x / 2\nreturn [half.bind(3).call(), g.bind(n).call()]',
          'func half(x: float):\n  return x / 2',
        ),
        binds_the_value: godot(
          [1, [1, 2]],
          {
            run: 'let n: int = 1; let list: int[] = [1];\nlet f = this.give.bind(n, list);\nn = 5;\nlist.append(2);\nreturn f();',
            members:
              '  give(n: int, list: int[]): unknown {\n    return [n, list];\n  }',
          },
          'var n = 1\nvar list = [1]\nvar f = give.bind(n, list)\nn = 5\nlist.append(2)\nreturn f.call()',
          'func give(n, list):\n  return [n, list]',
        ),
      },
    },
    gd_call_deferred: {
      name: '`call_deferred`',
      cases: {
        method: godot(
          [0, 2],
          {
            async: true,
            run: `this.set_n.call_deferred(2);\nlet before = this.n;\n${FRAME}\nreturn [before, this.n];`,
            members: '  n: int = 0;\n  set_n(x: int) {\n    this.n = x;\n  }',
          },
          `set_n.call_deferred(2)\nvar before = n\n${GD_FRAME}\nreturn [before, n]`,
          'var n = 0\nfunc set_n(x):\n  n = x',
        ),
        lambda_and_set_deferred: godot(
          [
            [0, 0],
            [3, 4],
          ],
          {
            async: true,
            run: `(() => { this.n = 3; }).call_deferred();\nthis.set_deferred('m', 4);\nlet before = [this.n, this.m];\n${FRAME}\nreturn [before, [this.n, this.m]];`,
            members: '  n: int = 0;\n  m: int = 0;',
          },
          `(func(): n = 3).call_deferred()\nset_deferred('m', 4)\nvar before = [n, m]\n${GD_FRAME}\nreturn [before, [n, m]]`,
          'var n = 0\nvar m = 0',
        ),
        order: godot(
          ['now', 'first', 'second'],
          {
            async: true,
            run: `this.note.call_deferred('first');\nthis.note.call_deferred('second');\nthis.note('now');\n${FRAME}\nreturn this.log;`,
            members:
              '  log: string[] = [];\n  note(s: string) {\n    this.log.append(s);\n  }',
          },
          `note.call_deferred('first')\nnote.call_deferred('second')\nnote('now')\n${GD_FRAME}\nreturn log`,
          'var log = []\nfunc note(s):\n  log.append(s)',
        ),
      },
    },
    gd_await_signal: {
      name: '`await` on a signal',
      note: 'Gives `null`, the only argument, or an array of the arguments.',
      cases: {
        one_argument: godot(
          7,
          {
            async: true,
            run: 'this.later();\nreturn await this.done;',
            members: `  done = gd.signal<[int]>();\n  async later() {\n    ${FRAME}\n    this.done.emit(7);\n  }`,
          },
          'later()\nreturn await done',
          `signal done(n)\nfunc later():\n  ${GD_FRAME}\n  done.emit(7)`,
        ),
        no_argument: godot(
          null,
          { async: true, run: `return await ${TREE}.process_frame;` },
          `return await ${GD_TREE}.process_frame`,
        ),
        more_arguments: godot(
          [7, 'x', 2],
          {
            async: true,
            run: 'this.later();\nlet got = await this.done;\nreturn [got[0], got[1], got.size()];',
            members: `  done = gd.signal<[int, string]>();\n  async later() {\n    ${FRAME}\n    this.done.emit(7, 'x');\n  }`,
          },
          'later()\nvar got = await done\nreturn [got[0], got[1], got.size()]',
          `signal done(n, s)\nfunc later():\n  ${GD_FRAME}\n  done.emit(7, 'x')`,
        ),
        whole_number_as_float: godot(
          [3.5, 2.5],
          {
            async: true,
            run: 'this.later();\nlet x = await this.one;\nthis.later2();\nlet got = await this.two;\nreturn [x / 2, got[0] / 2];',
            members: `  one = gd.signal<[float]>();\n  two = gd.signal<[float, int]>();\n  async later() {\n    ${FRAME}\n    this.one.emit(7);\n  }\n  async later2() {\n    ${FRAME}\n    let n: int = 5;\n    this.two.emit(n, 1);\n  }`,
          },
          NO_TWIN.numbers,
        ),
        returned_by_function: godot(
          3,
          {
            async: true,
            run: 'this.later();\nreturn await this.which();',
            members: `  done = gd.signal<[int]>();\n  which(): Signal<[int]> {\n    return this.done;\n  }\n  async later() {\n    ${FRAME}\n    this.done.emit(3);\n  }`,
          },
          'later()\nreturn await which()',
          `signal done(n)\nfunc which():\n  return done\nfunc later():\n  ${GD_FRAME}\n  done.emit(3)`,
        ),
        only_the_next_one: godot(
          [1, 2],
          {
            async: true,
            run: 'this.later();\nlet a = await this.done;\nlet b = await this.done;\nreturn [a, b];',
            members: `  done = gd.signal<[int]>();\n  async later() {\n    ${FRAME}\n    this.done.emit(1);\n    this.done.emit(2);\n    this.done.emit(3);\n  }`,
          },
          'later()\nvar a = await done\nvar b = await done\nreturn [a, b]',
          `signal done(n)\nfunc later():\n  ${GD_FRAME}\n  done.emit(1)\n  done.emit(2)\n  done.emit(3)`,
        ),
        timer_and_tween: godot(
          [true, 10],
          {
            async: true,
            base: 'Node2D',
            run: `
let from = Engine.get_process_frames();
await ${TREE}.create_timer(0.05).timeout;
${TREE}.root.add_child(this);
let t = this.create_tween();
t.tween_property(this, 'position:x', 10, 0.05);
await t.finished;
${TREE}.root.remove_child(this);
return [Engine.get_process_frames() > from, this.position.x];`,
          },
          `
var from = Engine.get_process_frames()
await ${GD_TREE}.create_timer(0.05).timeout
${GD_TREE}.root.add_child(self)
var t = create_tween()
t.tween_property(self, 'position:x', 10, 0.05)
await t.finished
${GD_TREE}.root.remove_child(self)
return [Engine.get_process_frames() > from, position.x]`,
        ),
      },
    },
    gd_coroutine: {
      name: 'Coroutines of freed objects',
      note: 'A coroutine ends with its object. After `await`, check other nodes with `is_instance_valid(node)`.',
      cases: {
        check_after_await: godot(
          [true, false, 'gone'],
          {
            async: true,
            run: `
let n = new Node();
let before = is_instance_valid(n);
n.queue_free();
${FRAME}
${FRAME}
return [before, is_instance_valid(n), is_instance_valid(n) ? 'there' : 'gone'];`,
          },
          `var n = Node.new()\nvar before = is_instance_valid(n)\nn.queue_free()\n${GD_FRAME}\n${GD_FRAME}\nreturn [before, is_instance_valid(n), 'there' if is_instance_valid(n) else 'gone']`,
        ),
        object_freed_while_waiting: godot(
          [['start'], ['start']],
          {
            async: true,
            run: `
let p = new $C.Part();
p.log = this.log;
p.work();
let first = this.log.duplicate();
p.free();
${FRAME}
${FRAME}
return [first, this.log];`,
            members: '  log: string[] = [];',
            namespace: `  export class Part extends Node {\n    log: string[] = [];\n    async work() {\n      this.log.append('start');\n      ${FRAME}\n      this.log.append('end');\n    }\n  }`,
          },
          `var p = Part.new()\np.log = log\np.work()\nvar first = log.duplicate()\np.free()\n${GD_FRAME}\n${GD_FRAME}\nreturn [first, log]`,
          `var log = []\nclass Part extends Node:\n  var log\n  func work():\n    log.append('start')\n    ${GD_FRAME}\n    log.append('end')`,
        ),
        freed_is_null: godot(
          [true, 'none'],
          {
            run: "let n: Node | null = new Node();\nn.free();\nreturn [n === null, n ? 'some' : 'none'];",
          },
          "var n = Node.new()\nn.free()\nreturn [n == null, 'some' if n else 'none']",
        ),
        signal_of_freed_object: godot(
          [1, 1],
          {
            run: `
let p = new $C.Part();
this.hit.connect(p.on_hit);
p.log = this.log;
this.hit.emit();
let first = this.log.size();
p.free();
this.hit.emit();
return [first, this.log.size()];`,
            members: '  hit = gd.signal();\n  log: int[] = [];',
            namespace:
              '  export class Part extends Node {\n    log: int[] = [];\n    on_hit(): void {\n      this.log.append(1);\n    }\n  }',
          },
          'var p = Part.new()\nhit.connect(p.on_hit)\np.log = log\nhit.emit()\nvar first = log.size()\np.free()\nhit.emit()\nreturn [first, log.size()]',
          'signal hit\nvar log = []\nclass Part extends Node:\n  var log\n  func on_hit():\n    log.append(1)',
        ),
        use_after_free: {
          ...godot(
            'x',
            {
              run: "let n = new Node();\nn.name = 'x';\nn.free();\nreturn str(n.name);",
            },
            { none: 'GDScript stops as well' },
          ),
          status: 'refused',
          by: 'converter',
          says: 'was freed above, and using it here ends a released game. Free it',
        },
        result_as_float: godot(
          [2.5, 2.5],
          {
            async: true,
            run: `let f = async (): Promise<float> => {\n  ${FRAME}\n  return 5;\n};\nlet x = await this.slow(); let y = await f();\nreturn [x / 2, y / 2];`,
            members: `  async slow(): Promise<float> {\n    ${FRAME}\n    return 5;\n  }`,
          },
          NO_TWIN.numbers,
        ),
      },
    },
    gd_assert: {
      name: '`assert`',
      note: "Left out of exported release builds, so don't call anything in it that has to run.",
      cases: {
        true_condition: godot(
          1,
          { run: "assert(1 + 1 === 2);\nassert(true, 'fine');\nreturn 1;" },
          "assert(1 + 1 == 2)\nassert(true, 'fine')\nreturn 1",
        ),
        condition_and_message: godot(
          true,
          {
            run: `return ${SOURCE}.contains('assert(self.n > 5, "n is too ' + 'small")');`,
            members:
              "  n: int = 1;\n  check() {\n    assert(this.n > 5, 'n is too small');\n  }",
          },
          NO_TWIN.output,
        ),
      },
    },
  },
};
