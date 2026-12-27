import type { FeatureCase } from '../feature.ts';

/**
 * The same thing written by hand in GDScript. What it gives in the same Godot
 * has to be what the case expects: `engine-api-gdscript.test.ts` runs them.
 */
export interface Twin {
  /** The body of `run()`, indented with two spaces. */
  run: string;
  /** Goes before `run()`. */
  members?: string;
}
export interface GodotCase extends FeatureCase {
  /** Or why there is none. */
  gdscript: Twin | { none: string };
}

/** A case that needs Godot: JavaScript can't tell the result. */
export function godot(
  expect: unknown,
  source: FeatureCase,
  run: string | { none: string },
  members?: string,
): GodotCase {
  const gdscript = typeof run === 'string' ? { run, members } : run;
  return { ...source, js: false, expect, gdscript };
}

/** Why a case has no twin in GDScript. */
export const NO_TWIN = {
  output: { none: 'looks at the text of the script' },
  helper: { none: 'a helper that only TypeScript needs' },
  numbers: { none: 'expects the numbers of JavaScript' },
  files: { none: 'is about several files' },
};

/** Code for Godot that is refused before it runs. */
export function refused(
  by: NonNullable<FeatureCase['by']>,
  says: string,
  source: FeatureCase,
): FeatureCase {
  return { ...source, js: false, status: 'refused', by, says };
}

/** One wording for one cause: the report groups by it. */
export const WHY = {
  json: 'data from `JSON.parse_string` has only floats, also where the type says `int`',
  copy: 'the change is made to a copy and lost',
  stringName:
    'the typings say `string` where Godot wants a `StringName`, and Godot refuses that',
};

/** A number that JavaScript would give, and Godot does not. */
export const trap = (
  why: keyof typeof WHY,
  expect: unknown,
  gives: unknown,
  source: FeatureCase,
): GodotCase => ({
  ...godot(expect, source, NO_TWIN.numbers),
  status: 'wrong',
  gives,
  why: WHY[why],
});

/** A fraction that goes into an `int`. */
export const fractionIntoInt = (
  expect: unknown,
  gives: unknown,
  source: FeatureCase,
): GodotCase => ({
  ...godot(expect, source, NO_TWIN.numbers),
  status: 'warned',
  gives,
  says: 'may have a fraction',
});

/** Numbers that GDScript would count with as ints. */
export const likeJavaScript = (
  expect: unknown,
  source: FeatureCase,
): GodotCase => godot(expect, source, NO_TWIN.numbers);

/** Two values that the typings call `int`, divided. */
export const intDivision = (
  expect: unknown,
  gives: unknown,
  source: FeatureCase,
): GodotCase => ({
  ...godot(expect, source, NO_TWIN.numbers),
  status: 'differs',
  gives,
  doc: 'caveats: Integer division',
});

/** The scene tree of the running project. */
export const TREE = '(Engine.get_main_loop() as SceneTree)';
/** The same in a twin. */
export const GD_TREE = 'Engine.get_main_loop()';

/** The source that Godot loaded, for what has no effect in a running game. */
export const SOURCE = '(this.get_script() as GDScript).source_code';

/** `info(name, hint)`: how the list of properties describes one. */
export const INFO = `
  info(name: string, hint: PropertyHint): unknown[] {
    for (let p of this.get_property_list()) {
      if (p.get('name') !== name) continue;
      let usage = p.get('usage') as int;
      return [type_string(p.get('type') as int), p.get('hint') === hint, p.get('hint_string'), (usage & 2) !== 0, (usage & 4) !== 0];
    }
    return ['not in the list'];
  }`;
export const GD_INFO = `
func info(property_name, hint):
  for p in get_property_list():
    if p.name == property_name:
      return [type_string(p.type), p.hint == hint, p.hint_string, p.usage & 2 != 0, p.usage & 4 != 0]
  return ['not in the list']
`;

/**
 * Declares `v`, and reads it from the list of properties: its type and hint, and
 * whether it is saved and shown in the inspector.
 */
export function exported(
  declaration: string,
  type: string,
  hint: string,
  hintString: string,
  gdscript: string,
  shown = true,
): GodotCase {
  return godot(
    [type, true, hintString, true, shown],
    {
      base: 'Node',
      run: `return this.info('v', PropertyHint.PROPERTY_HINT_${hint});`,
      members: `  ${declaration}\n${INFO}`,
    },
    `return info('v', PROPERTY_HINT_${hint})`,
    `${gdscript}\n${GD_INFO}`,
  );
}
