import type { Area } from '../feature.ts';
import {
  GD_TREE,
  godot,
  NO_TWIN,
  refused,
  SOURCE,
  TREE,
} from './godot-shared.ts';

const FAMILY = `
let ui = new Node(); ui.name = 'UI';
let label = new Label(); label.name = 'Label'; label.text = 'hi';
this.add_child(ui); ui.add_child(label);
ui.owner = this; label.owner = this;`;
const GD_FAMILY = `
var ui = Node.new()
ui.name = 'UI'
var label = Label.new()
label.name = 'Label'
label.text = 'hi'
add_child(ui)
ui.add_child(label)
ui.owner = self
label.owner = self`;

const ITEM = {
  U_gd_item: `
export class U_gd_item extends Resource {
  @exports price: int = 1;
  @exports weight: float = 1;
  @exports tags: string[] = [];
  @exports parts: U_gd_item[] = [];
  secret: int = 1;
  changes: int = 0;
}`,
};
const USE_ITEM = "import { U_gd_item } from './U_gd_item';";

export const godotNodes: Area = {
  title: 'GDScript: nodes and resources',
  section: 'godot',
  features: {
    gd_get_node: {
      name: '`$Node`',
      note: "`this.get_node('UI/Label')`, typed from your scenes. Use `gd.as(node, Label)` where no scene tells the type.",
      cases: {
        path: godot(
          ['hi', true, true],
          {
            base: 'Node',
            run: `${FAMILY}
let found = gd.as(this.get_node('UI/Label'), Label)!;
return [found.text, found === label, this.get_node_or_null('None') === null];`,
          },
          `${GD_FAMILY}\nvar found = $UI/Label as Label\nreturn [found.text, found == label, get_node_or_null('None') == null]`,
        ),
        node_path_and_relatives: godot(
          ['Label', 'UI', true, 1],
          {
            base: 'Node',
            run: `${FAMILY}\nlet l = this.get_node(NodePath('UI/Label'))!;\nreturn [str(l.name), str(l.get_parent()!.name), l.get_node('../..') === this, ui.get_child_count()];`,
          },
          `${GD_FAMILY}\nvar l = get_node(^'UI/Label')\nreturn [str(l.name), str(l.get_parent().name), l.get_node('../..') == self, ui.get_child_count()]`,
        ),
        wrong_class: godot(
          [true, true],
          {
            base: 'Node',
            run: `${FAMILY}\nreturn [gd.as(this.get_node('UI/Label'), Sprite2D) === null, gd.as(this.get_node_or_null('None'), Label) === null];`,
          },
          `${GD_FAMILY}\nreturn [($UI/Label as Sprite2D) == null, (get_node_or_null('None') as Label) == null]`,
        ),
        missing_node: {
          ...godot(
            true,
            { base: 'Node', run: "return this.get_node('None') === null;" },
            { none: 'GDScript reports it as well' },
          ),
          status: 'fails',
          says: 'Node not found',
          why: '`get_node` of a path that is not there reports an error. `get_node_or_null` does not',
        },
      },
    },
    gd_unique_node: {
      name: '`%Unique`',
      note: "`this.get_node('%Label')`.",
      cases: {
        found: godot(
          [true, 'hi'],
          {
            base: 'Node',
            run: `${FAMILY}\nlabel.unique_name_in_owner = true;\nreturn [this.get_node('%Label') === label, (this.get_node('%Label') as Label).text];`,
          },
          `${GD_FAMILY}\nlabel.unique_name_in_owner = true\nreturn [%Label == label, %Label.text]`,
        ),
      },
    },
    gd_groups: {
      name: 'Groups',
      cases: {
        nodes: godot(
          [true, 1, 5, 7],
          {
            base: 'Node',
            run: `
this.add_to_group('gd_enemies');
${TREE}.root.add_child(this);
let list = ${TREE}.get_nodes_in_group('gd_enemies');
${TREE}.call_group('gd_enemies', 'hit', 5);
let n = this.n;
${TREE}.set_group('gd_enemies', 'n', 7);
${TREE}.root.remove_child(this);
return [this.is_in_group('gd_enemies'), list.size(), n, this.n];`,
            members: '  n: int = 0;\n  hit(x: int) {\n    this.n += x;\n  }',
          },
          `add_to_group('gd_enemies')\n${GD_TREE}.root.add_child(self)\nvar list = ${GD_TREE}.get_nodes_in_group('gd_enemies')\n${GD_TREE}.call_group('gd_enemies', 'hit', 5)\nvar before = n\n${GD_TREE}.set_group('gd_enemies', 'n', 7)\n${GD_TREE}.root.remove_child(self)\nreturn [is_in_group('gd_enemies'), list.size(), before, n]`,
          'var n = 0\nfunc hit(x):\n  n += x',
        ),
        loop_over_names: godot(
          ['a', 'b'],
          {
            base: 'Node',
            run: "this.add_to_group('a'); this.add_to_group('b');\nlet r: string[] = [];\nfor (let g of this.get_groups()) r.append(g);\nr.sort();\nreturn r;",
          },
          "add_to_group('a')\nadd_to_group('b')\nvar r: Array[String] = []\nfor g in get_groups(): r.append(g)\nr.sort()\nreturn r",
        ),
        list_as_declared: godot(
          0,
          {
            base: 'Node',
            run: 'let names: string[] = this.get_groups();\nreturn names.size();',
          },
          "var names: Array[String] = Array(get_groups(), TYPE_STRING, '', null)\nreturn names.size()",
        ),
      },
    },
    gd_scene: {
      name: 'Instances of scenes',
      cases: {
        pack_and_instantiate: godot(
          ['hi', 'Label', true],
          {
            base: 'Node',
            run: `${FAMILY}
let scene = new PackedScene();
scene.pack(this);
let copy = scene.instantiate();
let l = gd.as(copy.get_node('UI/Label'), Label)!;
let result = [l.text, str(l.name), l !== label];
copy.free();
return result;`,
          },
          `${GD_FAMILY}\nvar scene = PackedScene.new()\nscene.pack(self)\nvar copy = scene.instantiate()\nvar l = copy.get_node('UI/Label')\nvar result = [l.text, str(l.name), l != label]\ncopy.free()\nreturn result`,
        ),
        saved_and_loaded: godot(
          [8, 2.5, ['a'], 1, true],
          {
            base: 'Node',
            run: `
this.hp = 8; this.speed = 5; this.names = ['a']; this.lost = 8;
let scene = new PackedScene();
scene.pack(this);
ResourceSaver.save(scene, 'user://gd_scene.tscn');
let loaded = ResourceLoader.load('user://gd_scene.tscn', '', ResourceLoader.CacheMode.CACHE_MODE_IGNORE) as PackedScene;
let copy = loaded.instantiate() as $C;
let result = [copy.hp, copy.speed / 2, copy.names, copy.lost, (copy as Node) instanceof $C];
copy.free();
DirAccess.remove_absolute('user://gd_scene.tscn');
return result;`,
            members:
              '  @exports hp: int = 1;\n  @exports speed: float = 1;\n  @exports names: string[] = [];\n  lost: int = 1;',
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_free: {
      name: 'Freeing objects',
      note: 'Remove the node itself with `this.queue_free()`.',
      cases: {
        free: godot(
          [true, false],
          {
            run: 'let n = new Node();\nlet before = is_instance_valid(n);\nn.free();\nreturn [before, is_instance_valid(n)];',
          },
          'var n = Node.new()\nvar before = is_instance_valid(n)\nn.free()\nreturn [before, is_instance_valid(n)]',
        ),
        queue_free: godot(
          [true, true, false],
          {
            async: true,
            run: `
let n = new Node();
${TREE}.root.add_child(n);
n.queue_free();
let before = is_instance_valid(n); let queued = n.is_queued_for_deletion();
await ${TREE}.process_frame;
await ${TREE}.process_frame;
return [before, queued, is_instance_valid(n)];`,
          },
          `var n = Node.new()\n${GD_TREE}.root.add_child(n)\nn.queue_free()\nvar before = is_instance_valid(n)\nvar queued = n.is_queued_for_deletion()\nawait ${GD_TREE}.process_frame\nawait ${GD_TREE}.process_frame\nreturn [before, queued, is_instance_valid(n)]`,
        ),
        children_too: godot(
          false,
          {
            run: 'let p = new Node(); let c = new Node();\np.add_child(c);\np.free();\nreturn is_instance_valid(c);',
          },
          'var p = Node.new()\nvar c = Node.new()\np.add_child(c)\np.free()\nreturn is_instance_valid(c)',
        ),
        free_itself: refused('godot', 'free', {
          base: 'Node',
          run: 'this.free();\nreturn 1;',
        }),
        weakref: godot(
          [true, true],
          {
            run: `
let r: RefCounted | null = new RefCounted();
let w = weakref(r);
let alive = w.get_ref() !== null;
r = null;
return [alive, w.get_ref() === null];`,
          },
          'var r = RefCounted.new()\nvar w = weakref(r)\nvar alive = w.get_ref() != null\nr = null\nreturn [alive, w.get_ref() == null]',
        ),
        reference_count: godot(
          [1, 2, 4],
          {
            run: 'let r = new RefCounted();\nlet a = r.get_reference_count();\nlet s = r;\nlet b = s.get_reference_count();\nlet l = [r];\nreturn [a, b, l[0]!.get_reference_count()];',
          },
          'var r = RefCounted.new()\nvar a = r.get_reference_count()\nvar s = r\nvar b = s.get_reference_count()\nvar l = [r]\nreturn [a, b, l[0].get_reference_count()]',
        ),
        instanceof_after_free: {
          ...godot(
            false,
            {
              run: 'let n: any = new Node();\nn.free();\nreturn n instanceof Node;',
            },
            { none: 'GDScript stops as well' },
          ),
          status: 'fails',
          says: 'previously freed',
          why: 'using a freed object stops the function',
        },
        freed_in_a_field: godot(
          ['none', 'none', true],
          {
            run: "this.t = new Node(); let l: Node[] = [this.t];\nthis.t.free();\nlet a = this.t ? 'some' : 'none';\nlet b = 'none';\nif (this.t !== null) b = 'some';\nreturn [a, b, l.size() === 1];",
            members: '  t: Node | null = null;',
          },
          "t = Node.new()\nvar l = [t]\nt.free()\nvar a = 'some' if t else 'none'\nvar b = 'none'\nif t != null: b = 'some'\nreturn [a, b, l.size() == 1]",
          'var t',
        ),
      },
    },
    gd_preload: {
      name: '`preload` and `load`',
      cases: {
        script: godot(
          [3, 1.5, true],
          {
            run: `
const Part = preload('res://u_gd_preloaded.gd') as GDScript;
let p = Part.new() as any;
return [p.n, p.f / 2, Part.resource_path === 'res://u_gd_preloaded.gd'];`,
            files: {
              u_gd_preloaded:
                'export class _U_gd_preloaded extends RefCounted {\n  n: int = 3;\n  f: float = 3;\n}\n',
            },
          },
          NO_TWIN.files,
        ),
        in_field_and_static: godot(
          [4, 4, true],
          {
            run: 'return [(this.part.new() as any).n, ($C.shared.new() as any).n, this.part === $C.shared];',
            members:
              "  part = preload('res://u_gd_preloaded2.gd') as GDScript;\n  static shared = load('res://u_gd_preloaded2.gd') as GDScript;",
            files: {
              u_gd_preloaded2:
                'export class _U_gd_preloaded2 extends RefCounted {\n  n: int = 4;\n}\n',
            },
          },
          NO_TWIN.files,
        ),
        path_in_variable: godot(
          [5, false],
          {
            run: "let path = 'res://u_gd_loaded.gd';\nreturn [((load(path) as GDScript).new() as any).n, ResourceLoader.exists('res://none.gd')];",
            files: {
              u_gd_loaded:
                'export class _U_gd_loaded extends RefCounted {\n  n: int = 5;\n}\n',
            },
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_resource: {
      name: 'Resources of your own',
      note: 'Only exported fields are saved and duplicated.',
      cases: {
        save_and_load: godot(
          [7, 2.5, ['a', 'b'], 9, 1, true, true],
          {
            run: `
let made = new U_gd_item();
made.price = 7; made.weight = 5; made.tags = ['a', 'b']; made.secret = 5;
let part = new U_gd_item(); part.price = 9;
made.parts.append(part);
ResourceSaver.save(made, 'user://gd_item.tres');
let item = ResourceLoader.load('user://gd_item.tres', '', ResourceLoader.CacheMode.CACHE_MODE_IGNORE) as U_gd_item;
let result = [item.price, item.weight / 2, item.tags, item.parts[0]!.price, item.secret, item instanceof U_gd_item, item !== made];
DirAccess.remove_absolute('user://gd_item.tres');
return result;`,
            top: USE_ITEM,
            files: ITEM,
          },
          NO_TWIN.files,
        ),
        duplicate: godot(
          [5, 6, true, 1],
          {
            run: `
let a = new $C.Stats();
a.hp = 5; a.lost = 5; a.list.append(1);
let b = a.duplicate() as $C.Stats;
let same = gd.ops.eq(b.list, a.list);
b.hp = 6;
return [a.hp, b.hp, same, b.lost];`,
            namespace:
              '  export class Stats extends Resource {\n    @exports hp: int = 1;\n    @exports list: int[] = [];\n    lost: int = 1;\n  }',
          },
          'var a = Stats.new()\na.hp = 5\na.lost = 5\na.list.append(1)\nvar b = a.duplicate()\nvar same = b.list == a.list\nb.hp = 6\nreturn [a.hp, b.hp, same, b.lost]',
          'class Stats extends Resource:\n  @export var hp: int = 1\n  @export var list: Array[int] = []\n  var lost = 1',
        ),
        changed_signal: godot(
          2,
          {
            run: 'let item = new U_gd_item();\nitem.changed.connect(() => { item.changes += 1; });\nitem.emit_changed();\nitem.emit_changed();\nreturn item.changes;',
            top: USE_ITEM,
            files: ITEM,
          },
          NO_TWIN.files,
        ),
      },
    },
    gd_singleton: {
      name: 'Engine singletons: `Input`, `OS`, `Time`, ...',
      cases: {
        calls: godot(
          [4, true, 0, true],
          {
            run: "return [Engine.get_version_info().get('major'), Time.get_ticks_msec() > 0, Input.MOUSE_MODE_VISIBLE, InputMap.has_action('ui_accept')];",
          },
          "return [Engine.get_version_info().major, Time.get_ticks_msec() > 0, Input.MOUSE_MODE_VISIBLE, InputMap.has_action('ui_accept')]",
        ),
        setting_and_signal: godot(
          [true, null, 5],
          {
            run: "let none = ProjectSettings.get_setting('gd/none') as unknown;\nProjectSettings.set_setting('gd/none', 5);\nlet v = ProjectSettings.get_setting('gd/none') as unknown;\nProjectSettings.set_setting('gd/none', null);\nreturn [!Input.joy_connection_changed.is_null(), none, v];",
          },
          "var none = ProjectSettings.get_setting('gd/none')\nProjectSettings.set_setting('gd/none', 5)\nvar v = ProjectSettings.get_setting('gd/none')\nProjectSettings.set_setting('gd/none', null)\nreturn [not Input.joy_connection_changed.is_null(), none, v]",
        ),
        in_a_variable: godot(
          true,
          {
            run: 'let i = Input; let t = Time;\nreturn t.get_ticks_msec() > 0 && !i.is_action_pressed("ui_accept");',
          },
          "var i = Input\nvar t = Time\nreturn t.get_ticks_msec() > 0 and not i.is_action_pressed('ui_accept')",
        ),
      },
    },
    gd_print: {
      name: '`print` and `push_error`',
      cases: {
        print: godot(
          null,
          {
            run: "print('a', 1, [2]);\nprints('a', 1);\nprintt('a', 1);\nreturn null;",
          },
          "print('a', 1, [2])\nprints('a', 1)\nprintt('a', 1)\nreturn null",
        ),
        push_error: godot(
          true,
          {
            run: `return ${SOURCE}.contains('push_error("bad ", ' + '1)');`,
            members: "  fail() {\n    push_error('bad ', 1);\n  }",
          },
          NO_TWIN.output,
        ),
      },
    },
  },
};
