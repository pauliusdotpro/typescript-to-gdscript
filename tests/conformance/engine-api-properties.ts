import type { GodotProject } from '../godot-project.ts';
import { tsName } from './engine-api-diff.ts';
import type { EngineApi } from './engine-api-dump.ts';
import { kindsOf } from './engine-api-run.ts';
import type { Typings } from './engine-api-typings.ts';

const READER = `extends SceneTree

func _init() -> void:
	process_frame.connect(go, CONNECT_ONE_SHOT)

func go() -> void:
	for entry in JSON.parse_string(FileAccess.get_file_as_string("res://classes.json")):
		var object = ClassDB.instantiate(entry[0])
		for property in entry[1]:
			var value = object.get(property)
			print("PROPERTY %s %s %s" % [entry[0], property, type_string(typeof(value)) if value != null else "Nil"])
		if not object is RefCounted:
			object.free()
	print("END")
	quit()
`;

/** Reads every property of a new object of each class, and compares the types. */
export async function readProperties(
  api: EngineApi,
  typings: Typings,
  project: GodotProject,
): Promise<{ read: number; wrong: string[] }> {
  const byName = new Map(api.classes.map((c) => [c.name, c]));
  const singletons = new Set(api.singletons.map((s) => s.type));
  // A new object of these takes the place of the singleton, and freeing it breaks Godot.
  const replacesSingleton = (name: string | undefined): boolean =>
    name !== undefined &&
    (singletons.has(name) || replacesSingleton(byName.get(name)?.inherits));
  const classes = api.classes
    .filter(
      (c) =>
        c.is_instantiable &&
        c.api_type === 'core' &&
        !replacesSingleton(c.name),
    )
    .map((c) => [c.name, (c.properties ?? []).map((p) => p.name)]);
  project.write('classes.json', JSON.stringify(classes));
  project.write('read_properties.gd', READER);
  const { stdout } = await project.run(
    ['--script', 'res://read_properties.gd'],
    120_000,
  );
  if (!stdout.includes('\nEND')) throw new Error(stdout.slice(-2000));
  let read = 0;
  const wrong: string[] = [];
  for (const [, owner, name, kind] of stdout.matchAll(
    /^PROPERTY (\w+) (\S+) (\w+)/gm,
  )) {
    const declared = typings.classes.get(tsName(owner!))?.instance.get(name!);
    const type = declared?.find((d) => d.kind === 'value')?.type;
    if (type === undefined) continue;
    read += 1;
    const isEnum = typings.enums.has(type.replace(/^GodotObject\./, 'Object.'));
    const kinds = kindsOf(isEnum ? 'int' : type);
    if (kinds && !kinds.includes(kind!))
      wrong.push(`${owner}.${name}: ${type}, but is ${kind}`);
  }
  return { read, wrong };
}
