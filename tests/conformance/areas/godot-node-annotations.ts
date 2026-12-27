import type { Feature } from '../feature.ts';
import {
  GD_TREE,
  godot,
  INFO,
  TREE,
  fractionIntoInt,
  likeJavaScript,
} from './godot-shared.ts';

/** A part of the area in `godot-annotations.ts`. */
export const nodeAnnotations: Record<string, Feature> = {
  gd_export_tool_button: {
    name: '`@export_tool_button`',
    note: 'Only in `@tool` scripts, as in Godot.',
    cases: {
      in_tool: godot(
        [['Callable', true, 'Hello,Callable', false, true], 1],
        {
          file: `
@tool
export class $C extends Node {
n: int = 0;
@export_tool_button('Hello', 'Callable') v = this.hello;
hello() {
  this.n += 1;
}
${INFO}
run() {
  this.v();
  return [this.info('v', PropertyHint.PROPERTY_HINT_TOOL_BUTTON), this.n];
}
}
`,
        },
        { none: 'a twin can not have an annotation above `extends`' },
      ),
      lambda: godot(
        2,
        {
          file: `
@tool
export class $C extends Node {
n: int = 0;
@export_tool_button('Hello') v = () => { this.n += 2; };
run() {
  this.v();
  return this.n;
}
}
`,
        },
        { none: 'a twin can not have an annotation above `extends`' },
      ),
    },
  },
  gd_onready: {
    name: '`@onready`',
    note: 'Set before `_ready()` runs. Until then it is `null`, whatever its type says.',
    cases: {
      runs_before_ready: godot(
        [true, 'Part', 'Part'],
        {
          base: 'Node',
          run: `
let before = this.part === null;
let part = new Node();
part.name = 'Part';
this.add_child(part);
${TREE}.root.add_child(this);
${TREE}.root.remove_child(this);
return [before, str(this.part!.name), this.in_ready];`,
          members: `
@onready part: Node | null = this.get_node('Part');
in_ready: string = '';
_ready() {
  this.in_ready = str(this.part!.name);
}`,
        },
        `var before = part == null\nvar p = Node.new()\np.name = 'Part'\nadd_child(p)\n${GD_TREE}.root.add_child(self)\n${GD_TREE}.root.remove_child(self)\nreturn [before, str(part.name), in_ready]`,
        "@onready var part: Node = get_node('Part')\nvar in_ready = ''\nfunc _ready():\n  in_ready = str(part.name)",
      ),
      order: godot(
        [
          ['field', 'init', 'a', 'b', 'ready'],
          [1, 2],
        ],
        {
          base: 'Node',
          run: `
${TREE}.root.add_child(this);
${TREE}.root.remove_child(this);
return [this.log, [this.a, this.b]];`,
          members: `
log: string[] = [];
@onready a: int = this.note('a', 1);
@onready b: int = this.note('b', this.a + 1);
c: int = this.note('field', 3);
constructor() {
  this.log.append('init');
}
_ready() {
  this.log.append('ready');
}
note(name: string, n: int): int {
  this.log.append(name);
  return n;
}`,
        },
        `${GD_TREE}.root.add_child(self)\n${GD_TREE}.root.remove_child(self)\nreturn [log, [a, b]]`,
        "var log = []\n@onready var a: int = note('a', 1)\n@onready var b: int = note('b', a + 1)\nvar c: int = note('field', 3)\nfunc _init():\n  log.append('init')\nfunc _ready():\n  log.append('ready')\nfunc note(who, n):\n  log.append(who)\n  return n",
      ),
      base_class_first: godot(
        ['base', 'child', 'ready'],
        {
          run: `
let c = new $C.Child();
${TREE}.root.add_child(c);
let log = c.log;
c.free();
return log;`,
          namespace: `
export class Base extends Node {
  log: string[] = [];
  @onready a: int = this.note('base');
  note(name: string): int {
    this.log.append(name);
    return 1;
  }
}
export class Child extends Base {
  @onready b: int = this.note('child');
  _ready() {
    this.log.append('ready');
  }
}`,
        },
        `var c = Child.new()\n${GD_TREE}.root.add_child(c)\nvar log = c.log\nc.free()\nreturn log`,
        "class Base extends Node:\n  var log = []\n  @onready var a: int = note('base')\n  func note(who):\n    log.append(who)\n    return 1\nclass Child extends Base:\n  @onready var b: int = note('child')\n  func _ready():\n    log.append('ready')",
      ),
      whole_number: godot(
        [0, 2.5],
        {
          base: 'Node',
          run: `
let before = this.v;
${TREE}.root.add_child(this);
${TREE}.root.remove_child(this);
return [before, this.v / 2];`,
          members: '  @onready v: float = 5;',
        },
        `var before = v\n${GD_TREE}.root.add_child(self)\n${GD_TREE}.root.remove_child(self)\nreturn [before, v / 2]`,
        '@onready var v: float = 5',
      ),
      runs_once: godot(
        [1, 9],
        {
          base: 'Node',
          run: `
${TREE}.root.add_child(this);
this.v = 9;
${TREE}.root.remove_child(this);
${TREE}.root.add_child(this);
${TREE}.root.remove_child(this);
return [this.n, this.v];`,
          members:
            '  n: int = 0;\n  @onready v: int = this.next();\n  next(): int {\n    this.n += 1;\n    return this.n;\n  }',
        },
        `${GD_TREE}.root.add_child(self)\nv = 9\n${GD_TREE}.root.remove_child(self)\n${GD_TREE}.root.add_child(self)\n${GD_TREE}.root.remove_child(self)\nreturn [n, v]`,
        'var n = 0\n@onready var v: int = next()\nfunc next():\n  n += 1\n  return n',
      ),
      whole_number_without_type: likeJavaScript(2.5, {
        base: 'Node',
        run: `${TREE}.root.add_child(this);\n${TREE}.root.remove_child(this);\nreturn this.v / 2;`,
        members: '  @onready v = 5;',
      }),
    },
  },
  gd_rpc: {
    name: '`@rpc`',
    note: 'Needs parentheses also without arguments: `@rpc()`.',
    cases: {
      config: godot(
        [
          [1, 0, null, true],
          [2, null, null, null],
          [2, 1, 4, true],
          [1, 2, null, false],
          false,
        ],
        {
          base: 'Node',
          run: `
let config = (this.get_script() as GDScript).get_rpc_config() as Dictionary;
let out: unknown[] = [];
for (let name of ['all', 'bare', 'ordered', 'remote']) {
let c = config.get(StringName(name)) as Dictionary;
out.append([c.get('rpc_mode'), c.get('transfer_mode'), c.get('channel'), c.get('call_local')]);
}
out.append(config.has(StringName('plain')));
return out;`,
          members: `
@rpc('any_peer', 'call_local', 'unreliable') all() {}
@rpc() bare() {}
@rpc('authority', 'call_local', 'unreliable_ordered', 4) ordered() {}
@rpc('any_peer', 'call_remote', 'reliable') remote() {}
plain() {}`,
        },
        "var config = get_script().get_rpc_config()\nvar out = []\nfor n in ['all', 'bare', 'ordered', 'remote']:\n  var c = config.get(StringName(n))\n  out.append([c.get('rpc_mode'), c.get('transfer_mode'), c.get('channel'), c.get('call_local')])\nout.append(config.has(&'plain'))\nreturn out",
        "@rpc('any_peer', 'call_local', 'unreliable') func all(): pass\n@rpc func bare(): pass\n@rpc('authority', 'call_local', 'unreliable_ordered', 4) func ordered(): pass\n@rpc('any_peer', 'call_remote', 'reliable') func remote(): pass\nfunc plain(): pass",
      ),
      call: godot(
        [0, 7, 1.5],
        {
          base: 'Node',
          run: `
${TREE}.root.add_child(this);
let error = this.rpc('hit', 7, 3);
${TREE}.root.remove_child(this);
return [error, this.n, this.half];`,
          members:
            "  n: int = 0;\n  half: float = 0;\n  @rpc('any_peer', 'call_local')\n  hit(x: int, f: float) {\n    this.n = x;\n    this.half = f / 2;\n  }",
        },
        `${GD_TREE}.root.add_child(self)\nvar error = rpc('hit', 7, 3)\n${GD_TREE}.root.remove_child(self)\nreturn [error, n, half]`,
        "var n: int = 0\nvar half: float = 0\n@rpc('any_peer', 'call_local')\nfunc hit(x: int, f: float):\n  n = x\n  half = f / 2",
      ),
      through_the_method: godot(
        [7, 8],
        {
          base: 'Node',
          run: `
${TREE}.root.add_child(this);
this.hit.rpc(7);
let first = this.n;
this.hit.rpc_id(1, 8);
${TREE}.root.remove_child(this);
return [first, this.n];`,
          members:
            "  n: int = 0;\n  @rpc('any_peer', 'call_local')\n  hit(x: int) {\n    this.n = x;\n  }",
        },
        `${GD_TREE}.root.add_child(self)\nhit.rpc(7)\nvar first = n\nhit.rpc_id(1, 8)\n${GD_TREE}.root.remove_child(self)\nreturn [first, n]`,
        "var n = 0\n@rpc('any_peer', 'call_local')\nfunc hit(x):\n  n = x",
      ),
      overridden: godot(
        [1, 2],
        {
          run: "let base = new $C.Base(); let child = new $C.Child();\nlet mode = (o: Node) => ((o.get_script() as GDScript).get_rpc_config() as Dictionary).get(StringName('hit')) as Dictionary;\nlet r = [mode(base).get('rpc_mode'), mode(child).get('rpc_mode')];\nbase.free(); child.free();\nreturn r;",
          namespace:
            "  export class Base extends Node {\n    @rpc('any_peer') hit() {}\n  }\n  export class Child extends Base {\n    @rpc('authority') hit() {}\n  }",
        },
        "var base = Base.new()\nvar child = Child.new()\nvar mode = func(o): return o.get_script().get_rpc_config().get(&'hit')\nvar r = [mode.call(base).get('rpc_mode'), mode.call(child).get('rpc_mode')]\nbase.free()\nchild.free()\nreturn r",
        "class Base extends Node:\n  @rpc('any_peer') func hit(): pass\nclass Child extends Base:\n  @rpc('authority') func hit(): pass",
      ),
      fraction_into_int: fractionIntoInt(2.5, 2, {
        base: 'Node',
        run: `${TREE}.root.add_child(this);\nthis.rpc('hit', 2.5);\n${TREE}.root.remove_child(this);\nreturn this.n;`,
        members:
          "  n: float = 0;\n  @rpc('any_peer', 'call_local')\n  hit(x: int) {\n    this.n = x;\n  }",
      }),
    },
  },
};
