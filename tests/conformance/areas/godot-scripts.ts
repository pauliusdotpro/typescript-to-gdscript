import type { Area } from '../feature.ts';
import {
  GD_TREE,
  godot,
  NO_TWIN,
  SOURCE,
  TREE,
  likeJavaScript,
} from './godot-shared.ts';

const ORDER_GD = `
var log = []
func _enter_tree():
  log.append('enter')
func _ready():
  log.append('ready')
func _process(_delta):
  if not log.has('process'): log.append('process')
func _exit_tree():
  log.append('exit')`;

export const godotScripts: Area = {
  title: 'GDScript: callbacks and the script itself',
  section: 'godot',
  features: {
    gd_virtual_callbacks: {
      name: 'Virtual engine callbacks: `_ready`, `_process`, ...',
      note: "Methods with Godot's name.",
      cases: {
        order: godot(
          ['enter', 'ready', 'process', 'exit'],
          {
            base: 'Node',
            async: true,
            run: `
${TREE}.root.add_child(this);
await ${TREE}.process_frame;
await ${TREE}.process_frame;
${TREE}.root.remove_child(this);
return this.log;`,
            members: `
  log: string[] = [];
  _enter_tree(): void {
    this.log.append('enter');
  }
  _ready(): void {
    this.log.append('ready');
  }
  _process(_delta: float): void {
    if (!this.log.has('process')) this.log.append('process');
  }
  _exit_tree(): void {
    this.log.append('exit');
  }`,
          },
          `${GD_TREE}.root.add_child(self)\nawait ${GD_TREE}.process_frame\nawait ${GD_TREE}.process_frame\n${GD_TREE}.root.remove_child(self)\nreturn log`,
          ORDER_GD,
        ),
        children_first: godot(
          ['enter parent', 'enter child', 'ready child', 'ready parent'],
          {
            base: 'Node',
            run: `
let part = new $C.Part();
part.log = this.log;
this.add_child(part);
${TREE}.root.add_child(this);
${TREE}.root.remove_child(this);
return this.log;`,
            members:
              "  log: string[] = [];\n  _enter_tree() {\n    this.log.append('enter parent');\n  }\n  _ready() {\n    this.log.append('ready parent');\n  }",
            namespace:
              "  export class Part extends Node {\n    log: string[] = [];\n    _enter_tree() {\n      this.log.append('enter child');\n    }\n    _ready() {\n      this.log.append('ready child');\n    }\n  }",
          },
          `var part = Part.new()\npart.log = log\nadd_child(part)\n${GD_TREE}.root.add_child(self)\n${GD_TREE}.root.remove_child(self)\nreturn log`,
          "var log = []\nfunc _enter_tree():\n  log.append('enter parent')\nfunc _ready():\n  log.append('ready parent')\nclass Part extends Node:\n  var log\n  func _enter_tree():\n    log.append('enter child')\n  func _ready():\n    log.append('ready child')",
        ),
        parent_class_too: godot(
          ['base', 'child'],
          {
            run: `
let c = new $C.Child();
${TREE}.root.add_child(c);
let log = c.log;
c.free();
return log;`,
            namespace:
              "  export class Base extends Node {\n    log: string[] = [];\n    _ready() {\n      this.log.append('base');\n    }\n  }\n  export class Child extends Base {\n    _ready() {\n      super._ready();\n      this.log.append('child');\n    }\n  }",
          },
          `var c = Child.new()\n${GD_TREE}.root.add_child(c)\nvar log = c.log\nc.free()\nreturn log`,
          "class Base extends Node:\n  var log = []\n  func _ready():\n    log.append('base')\nclass Child extends Base:\n  func _ready():\n    super()\n    log.append('child')",
        ),
        async_ready: godot(
          [['ready'], ['ready', 'later']],
          {
            base: 'Node',
            async: true,
            run: `
${TREE}.root.add_child(this);
let first = this.log.duplicate();
await ${TREE}.process_frame;
await ${TREE}.process_frame;
${TREE}.root.remove_child(this);
return [first, this.log];`,
            members: `
  log: string[] = [];
  async _ready() {
    this.log.append('ready');
    await ${TREE}.process_frame;
    this.log.append('later');
  }`,
          },
          `${GD_TREE}.root.add_child(self)\nvar first = log.duplicate()\nawait ${GD_TREE}.process_frame\nawait ${GD_TREE}.process_frame\n${GD_TREE}.root.remove_child(self)\nreturn [first, log]`,
          `var log = []\nfunc _ready():\n  log.append('ready')\n  await ${GD_TREE}.process_frame\n  log.append('later')`,
        ),
        input_event: godot(
          ['pressed', true],
          {
            base: 'Node',
            run: `
${TREE}.root.add_child(this);
let e = new InputEventAction();
e.action = 'ui_accept'; e.pressed = true;
${TREE}.root.push_input(e);
${TREE}.root.remove_child(this);
return [this.seen, this.same];`,
            members:
              "  seen: string = '';\n  same: boolean = false;\n  _input(event: InputEvent) {\n    if (event instanceof InputEventAction && event.is_action_pressed('ui_accept')) this.seen = 'pressed';\n    this.same = event.is_action('ui_accept');\n  }",
          },
          `${GD_TREE}.root.add_child(self)\nvar e = InputEventAction.new()\ne.action = 'ui_accept'\ne.pressed = true\n${GD_TREE}.root.push_input(e)\n${GD_TREE}.root.remove_child(self)\nreturn [seen, same]`,
          "var seen = ''\nvar same = false\nfunc _input(event):\n  if event is InputEventAction and event.is_action_pressed('ui_accept'): seen = 'pressed'\n  same = event.is_action('ui_accept')",
        ),
        notification: godot(
          [true, 5000, true],
          {
            base: 'Node',
            run: 'this.notification(5000);\nlet added = this.seen.back();\nlet p = new Node();\np.add_child(this);\nlet parented = this.seen.has(Node.NOTIFICATION_PARENTED);\np.remove_child(this);\np.free();\nreturn [this.seen.size() > 0, added, parented];',
            members:
              '  seen: int[] = [];\n  _notification(what: int) {\n    this.seen.append(what);\n  }',
          },
          'notification(5000)\nvar added = seen.back()\nvar p = Node.new()\np.add_child(self)\nvar parented = seen.has(NOTIFICATION_PARENTED)\np.remove_child(self)\np.free()\nreturn [seen.size() > 0, added, parented]',
          'var seen = []\nfunc _notification(what):\n  seen.append(what)',
        ),
        dynamic_properties: godot(
          [42, null, 5, ['magic'], 2.5],
          {
            run: `
let magic = this.get('magic');
let other = this.get('other');
this.set('magic', 5);
let names: string[] = [];
for (let p of this.get_property_list()) if (p.get('name') === 'magic') names.append(p.get('name') as string);
return [magic, other, this.get('magic'), names, (this.get('magic') as float) / 2.0];`,
            members: `
  secret: int = 42;
  _get(property: StringName): unknown {
    if (property === 'magic') return this.secret;
    return null;
  }
  _set(property: StringName, value: unknown): boolean {
    if (property === 'magic') {
      this.secret = value as int;
      return true;
    }
    return false;
  }
  _get_property_list(): Dictionary[] {
    return [{ name: 'magic', type: Variant.Type.TYPE_INT }];
  }`,
          },
          "var magic = get('magic')\nvar other = get('other')\nset('magic', 5)\nvar names = []\nfor p in get_property_list():\n  if p.name == 'magic': names.append(p.name)\nreturn [magic, other, get('magic'), names, get('magic') / 2.0]",
          "var secret = 42\nfunc _get(property):\n  if property == 'magic': return secret\n  return null\nfunc _set(property, value):\n  if property == 'magic':\n    secret = value\n    return true\n  return false\nfunc _get_property_list() -> Array[Dictionary]:\n  return [{name = 'magic', type = TYPE_INT}]",
        ),
        misspelled: {
          ...godot(
            1,
            {
              base: 'Node',
              run: `
${TREE}.root.add_child(this);
${TREE}.root.remove_child(this);
return this.n;`,
              members: '  n: int = 0;\n  _Ready() {\n    this.n += 1;\n  }',
            },
            { none: 'GDScript does not call it either' },
          ),
          status: 'warned',
          says: 'Godot never calls',
          gives: 0,
        },
      },
    },
    gd_object_by_name: {
      name: 'Members by name: `get`, `set`, `call`, `set_meta`, ...',
      cases: {
        get_set_and_call: godot(
          [2.5, 2, 2.5, true],
          {
            run: "this.set('f', 5); this.set('i', 2.9);\nreturn [(this.get('f') as float) / 2, this.i, this.call('half', 5), this.has_method('half')];",
            members:
              '  f: float = 0;\n  i: int = 0;\n  half(x: float): float {\n    return x / 2;\n  }',
          },
          "set('f', 5)\nset('i', 2.9)\nreturn [get('f') / 2, i, call('half', 5), has_method('half')]",
          'var f: float = 0\nvar i: int = 0\nfunc half(x: float) -> float:\n  return x / 2',
        ),
        missing: godot(
          [null, false, 7],
          {
            run: "return [this.get('none'), this.has_method('none'), this.get_meta('none', 7)];",
          },
          "return [get('none'), has_method('none'), get_meta('none', 7)]",
        ),
        meta: godot(
          [true, 'x', ['a']],
          {
            run: "this.set_meta('a', 'x');\nreturn [this.has_meta('a'), this.get_meta('a'), this.get_meta_list()];",
          },
          "set_meta('a', 'x')\nreturn [has_meta('a'), get_meta('a'), get_meta_list()]",
        ),
        whole_number_in_meta: likeJavaScript(2.5, {
          run: "this.set_meta('a', 5);\nreturn (this.get_meta('a') as float) / 2;",
        }),
      },
    },
    gd_static_init: {
      name: '`_static_init`',
      note: 'Written as `static _static_init(): void`.',
      cases: {
        of_script: godot(
          5,
          {
            run: 'return $C.n;',
            members:
              '  static n: int = 1;\n  static _static_init(): void {\n    $C.n = 5;\n  }',
          },
          'return n',
          'static var n = 1\nstatic func _static_init():\n  n = 5',
        ),
        runs_once: godot(
          [2, 1],
          {
            run: 'new $C.Part();\nnew $C.Part();\nreturn [$C.Part.n, $C.Part.runs];',
            namespace: `
  export class Part extends RefCounted {
    static n: int = 1;
    static runs: int = 0;
    static _static_init(): void {
      this.n = 2;
      this.runs += 1;
    }
  }`,
          },
          'Part.new()\nPart.new()\nreturn [Part.n, Part.runs]',
          'class Part:\n  static var n = 1\n  static var runs = 0\n  static func _static_init():\n    n = 2\n    runs += 1',
        ),
        after_static_fields: godot(
          [[1, 2, 3], 1.5],
          {
            run: 'return [$C.list, $C.half];',
            members:
              '  static list: int[] = [1, 2];\n  static half: float = 0;\n  static _static_init(): void {\n    $C.list.append(3);\n    $C.half = $C.list.size();\n    $C.half /= 2;\n  }',
          },
          'return [list, half]',
          'static var list = [1, 2]\nstatic var half: float = 0\nstatic func _static_init():\n  list.append(3)\n  half = list.size()\n  half /= 2',
        ),
        base_first: godot(
          ['base', 'child'],
          {
            run: 'new $C.Child();\nreturn $C.log;',
            members: '  static log: string[] = [];',
            namespace:
              "  export class Base extends RefCounted {\n    static _static_init(): void {\n      $C.log.append('base');\n    }\n  }\n  export class Child extends Base {\n    static _static_init(): void {\n      $C.log.append('child');\n    }\n  }",
          },
          NO_TWIN.files,
        ),
        whole_number_for_float: godot(
          2.5,
          {
            run: 'return $C.f / 2;',
            members:
              '  static f: float = 0;\n  static _static_init(): void {\n    $C.f = 5;\n  }',
          },
          'return f / 2',
          'static var f: float = 0\nstatic func _static_init():\n  f = 5',
        ),
      },
    },
    gd_tool: {
      name: '`@tool`',
      cases: {
        is_tool: godot(
          [true, false],
          {
            file: `
@tool
export class $C extends RefCounted {
  run(): unknown {
    let other = load('res://u_gd_no_tool.gd') as GDScript;
    return [(this.get_script() as GDScript).is_tool(), other.is_tool()];
  }
}
`,
            files: {
              u_gd_no_tool:
                'export class _U_gd_no_tool extends RefCounted {}\n',
            },
          },
          NO_TWIN.files,
        ),
        with_other_annotations: godot(
          [true, 'res://a.svg'],
          {
            file: `
/** A tool. */
@tool
@icon('res://a.svg')
@static_unload
export class $C extends RefCounted {
  run(): unknown {
    let own = ProjectSettings.get_global_class_list().filter((c) => c.get('class') === '$C');
    return [(this.get_script() as GDScript).is_tool(), own[0]!.get('icon')];
  }
}
`,
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_icon: {
      name: '`@icon`',
      cases: {
        in_class_list: godot(
          'res://turret.svg',
          {
            file: `
@icon('res://turret.svg')
export class $C extends RefCounted {
  run(): unknown {
    for (let c of ProjectSettings.get_global_class_list()) {
      if (c.get('class') === '$C') return c.get('icon');
    }
    return null;
  }
}
`,
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_static_unload: {
      name: '`@static_unload`',
      cases: {
        before_class_name: godot(
          [true, 2],
          {
            file: `
@static_unload
export class $C extends RefCounted {
  static n: int = 1;
  run(): unknown {
    $C.n += 1;
    return [${SOURCE}.begins_with('@static_unload'), $C.n];
  }
}
`,
          },
          NO_TWIN.output,
        ),
      },
    },
    gd_doc_comment: {
      name: 'Documentation comments',
      note: 'A `/** */` comment becomes `##`.',
      cases: {
        member: godot(
          [true, true],
          {
            run: `return [${SOURCE}.contains('## The ' + 'health.\\nvar hp'), ${SOURCE}.contains('## Second ' + 'line.')];`,
            members:
              '  /**\n   * The health.\n   */\n  hp: int = 1;\n  /**\n   * First.\n   * Second line.\n   */\n  f() {}',
          },
          NO_TWIN.output,
        ),
        class_and_annotated: godot(
          [true, true, true],
          {
            file: `
/** A hero. */
export class $C extends RefCounted {
  /** Its speed. */
  @exports speed: float = 1;
  /** Hit. */
  hit = gd.signal<[n: int]>();
  run(): unknown {
    let s = ${SOURCE};
    return [s.contains('## A ' + 'hero.'), s.contains('## Its ' + 'speed.\\n@export\\nvar speed'), s.contains('## H' + 'it.\\nsignal hit')];
  }
}
`,
          },
          NO_TWIN.output,
        ),
        tags: godot(
          true,
          {
            run: `return ${SOURCE}.contains('## @depre' + 'cated');`,
            members: '  /** @deprecated */\n  hp: int = 1;',
          },
          NO_TWIN.output,
        ),
      },
    },
    gd_region: {
      name: 'Code regions',
      note: '`// #region Name` and `// #endregion`.',
      cases: {
        region: godot(
          [true, true, 1],
          {
            run: `return [${SOURCE}.contains('#region ' + 'Stats'), ${SOURCE}.contains('\\n#end' + 'region'), this.hp];`,
            members: '  // #region Stats\n  hp: int = 1;\n  // #endregion',
          },
          NO_TWIN.output,
        ),
        in_function: godot(
          [true, 1],
          {
            run: `// #region Part\nlet a: int = 1;\n// #endregion\nreturn [${SOURCE}.contains('\\t#region ' + 'Part') || ${SOURCE}.contains('\\n#region ' + 'Part'), a];`,
          },
          NO_TWIN.output,
        ),
      },
    },
  },
};
