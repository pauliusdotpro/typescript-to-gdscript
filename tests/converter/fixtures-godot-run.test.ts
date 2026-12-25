import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { GodotProject } from '../godot-project.ts';

const FIXTURES_DIR = join(import.meta.dirname, '..', 'fixtures', 'ts-to-gd');
const project = new GodotProject('fixture-run');

/**
 * RUNS fixture `.gd` files. `fixtures-godot-validate` only parses them, and a
 * property that isn't exported, a setter that never writes its field or a
 * comment on the wrong member all parse.
 */
const FIXTURES = [
  'accessors',
  'accessor-override',
  'inline-comments',
  'member-comments',
  'module-combat',
  'module-numbers',
  'module-user',
  'overloads',
  'typed-dictionaries',
];

const CHECKS = `extends SceneTree

func _initialize():
	go.call_deferred()

func exported(object: Object) -> Array:
	return object.get_property_list().filter(func(p):
		return p.usage & PROPERTY_USAGE_SCRIPT_VARIABLE and p.usage & PROPERTY_USAGE_EDITOR and p.usage & PROPERTY_USAGE_STORAGE
	).map(func(p): return p.name)

func go():
	var out := {}
	var node = load("res://accessors.gd").new()
	out.exported = exported(node)
	node.hp = -3
	node.hp += 4
	node.mp = 6
	node.level = 1000
	node.title = "t"
	node.value = 100
	node.doubled = 4
	node.shared = 9
	node.busy = true
	node.watched = 8
	node.callback = func(): out.called = true
	out.values = [node.hp, node.mp, node.level, node.value, node.doubled, node.shared, node.busy, node.changes, node.watched]

	node.title = "saved"
	node.level = 42
	node.raw_exported = 5
	var scene := PackedScene.new()
	scene.pack(node)
	ResourceSaver.save(scene, "res://saved.tscn")
	var loaded = ResourceLoader.load("res://saved.tscn", "", ResourceLoader.CACHE_MODE_IGNORE).instantiate()
	out.loaded = [loaded.hp, loaded.mp, loaded.level, loaded.title, loaded.raw_exported]

	loaded.add_child(Node.new())
	out.before_ready = loaded.kid_count
	root.add_child(loaded)
	out.after_ready = loaded.kid_count

	out.overridden = load("res://accessor-override.gd").new().measure()
	var healer = load("res://overloads.gd").new("x")
	healer.heal(12)
	healer.heal("abc")
	out.healed = healer.healed
	var dictionaries = load("res://typed-dictionaries.gd").new()
	out.dictionaries = dictionaries.test()
	out.dictionary_exports = exported(dictionaries)
	var user = load("res://module-user.gd").new()
	root.add_child(user)
	out.modules = await user.test()
	print("RESULT:", JSON.stringify(out))
	quit()
`;

let output = '';
let result: Record<string, unknown> = {};

beforeAll(async () => {
  project.write('checks.gd', CHECKS);
  for (const name of FIXTURES) {
    project.write(
      `${name}.gd`,
      readFileSync(join(FIXTURES_DIR, `${name}.gd`), 'utf-8'),
    );
  }
  await project.registerClasses();
  const { stdout, stderr } = await project.run(['--script', 'res://checks.gd']);
  output = stdout + stderr;
  result = JSON.parse(/^RESULT:(.*)$/m.exec(output)?.[1] ?? '{}');
}, 150000);

afterAll(() => project.remove());

describe('fixtures behave in Godot', () => {
  it('runs without a script error', () => {
    expect(output).not.toContain('ERROR');
  });

  it('exports properties with accessors', () => {
    expect(result['exported']).toEqual([
      'hp',
      'mp',
      'level',
      'title',
      'raw_exported',
      'untyped',
    ]);
  });

  it('writes the field, whatever the parameter is called', () => {
    expect(result['values']).toEqual([4, 6, 99, 3, 8, 9, true, 1, 8]);
    expect(result['called']).toBe(true);
  });

  it('keeps exported values through saving and loading a scene', () => {
    expect(result['loaded']).toEqual([4, 6, 42, 'saved', 5]);
  });

  it('evaluates @onready when the node is ready', () => {
    expect(result['before_ready']).toBe(0);
    expect(result['after_ready']).toBe(1);
  });

  it('overrides the functions behind a property', () => {
    expect(result['overridden']).toBe(50);
  });

  it('runs the implementation of an overloaded method', () => {
    expect(result['healed']).toBe(5);
  });

  it('keeps the element types of dictionaries', () => {
    expect(result['dictionaries']).toEqual([true, true, 1, true]);
    expect(result['dictionary_exports']).toEqual(['scores', 'scenes']);
  });

  it('reaches the members of plain modules', () => {
    expect(result['modules']).toEqual([
      [1, 2, ['1', '2']],
      [5, 9, 10, 5, null],
      [
        [2, 4],
        [false, true],
      ],
      [false, true, true, 3, 8],
      [true, 'champ(1.0, 2.0)', 5],
    ]);
  });

  it('documents each member with its own comment', async () => {
    const docs = join(project.dir, 'docs');
    mkdirSync(docs);
    await project.run(['--doctool', docs, '--gdscript-docs', 'res://']);
    const read = (name: string) => {
      const xml = readFileSync(join(docs, `${name}.xml`), 'utf8');
      const found = xml.matchAll(
        /<(?:member|constant|signal|method) name="(\w+)"[^>]*>([^]*?)<\/(?:member|constant|signal|method)>/g,
      );
      return Object.fromEntries(
        [...found]
          .map(([, member, body]) => [
            member,
            body!.replace(/<[^>]*>/g, '').trim(),
          ])
          .filter(([, text]) => text),
      );
    };
    expect(read('Accessors')).toEqual({ hp: 'Hit points.', level: 'Level.' });
    expect(read('InlineComments')).toEqual({
      speed: 'In pixels per second.',
      stopped: 'Sent when it stops.',
      run: 'Comments of every kind.',
    });
    expect(read('InlineComments.Row')).toEqual({ cells: 'Its cells.' });
    expect(read('MemberComments')).toEqual({
      IDLE: 'Doing nothing.',
      RUN: 'Moving. Fast.',
      JUMP: 'Up.',
      LIMIT: 'The limit.',
      SIZE: 'four',
      changed: 'Sent on change.',
      speed: 'In metres.',
      jump: 'Not about `run`.',
    });
    expect(read('MemberComments.Row')).toEqual({
      index: 'Its index.',
      size: 'Its size.',
    });
  }, 60000);
});
