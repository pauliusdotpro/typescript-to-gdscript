/**
 * Facts about the engine API that its XML class docs leave out: which object
 * parameters and results are never null, which classes can't be instantiated,
 * and the properties without documentation. Godot writes them into
 * `extension_api.json` (`godot --headless --dump-extension-api-with-docs`).
 *
 * `typings-overrides/extension-api.json` is that dump for the bundled Godot
 * version, cut down by `scripts/trim-extension-api.mjs` to what is read here,
 * so a full dump of a custom build has the same shape and works, too.
 */

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { GodotClassXml, GodotPropertyXml } from './xml-parser.ts';

export const EXTENSION_API_FILE = 'extension-api.json';

interface ApiValue {
  type?: string;
  meta?: string;
}

interface ApiArgument extends ApiValue {
  name: string;
  default_value?: string;
}

export interface ApiClass {
  name: string;
  is_instantiable?: boolean;
  methods?: {
    name: string;
    return_value?: ApiValue;
    arguments?: ApiArgument[];
  }[];
  properties?: {
    name: string;
    type: string;
    setter?: string;
    getter?: string;
    description?: string;
  }[];
}

/** By class name. Empty when no override directory has the file. */
export type ExtensionApi = ReadonlyMap<string, ApiClass>;

/** The file of the last directory that has one: it describes one engine. */
export function loadExtensionApi(overrideDirs: string[]): ExtensionApi {
  const file = overrideDirs
    .map((dir) => join(dir, EXTENSION_API_FILE))
    .filter((path) => existsSync(path))
    .at(-1);
  if (!file) return new Map();
  const { classes } = JSON.parse(readFileSync(file, 'utf-8')) as {
    classes: ApiClass[];
  };
  return new Map(classes.map((c) => [c.name, c]));
}

/**
 * Whether passing `null` for an object parameter makes sense. The engine
 * marks the ones where it is an error. Of the others, a `null` default says
 * it outright, and a setter (`set_surface_override_material(0, null)`) is how
 * a value is cleared. The rest is unknown, and stays non-null.
 */
export function acceptsNull(
  api: ExtensionApi,
  className: string,
  methodName: string,
  index: number,
  defaultValue: string | undefined,
): boolean {
  const required =
    api
      .get(className)
      ?.methods?.find((m) => m.name === methodName)?.arguments?.[index]
      ?.meta === 'required';
  if (required) return false;
  return defaultValue === 'null' || methodName.startsWith('set_');
}

/** Whether the engine guarantees that the method returns an object. */
export function returnsNonNull(
  api: ExtensionApi,
  className: string,
  methodName: string,
): boolean {
  return (
    api.get(className)?.methods?.find((m) => m.name === methodName)
      ?.return_value?.meta === 'required'
  );
}

/**
 * Add the properties a class has but its docs don't mention: Godot leaves out
 * those it calls internal, and they work in a script like any other
 * (`Control.anchors_preset`). Changes `classes`, so that the typings and the
 * registry both have them.
 */
export function addUndocumentedProperties(
  classes: Map<string, GodotClassXml>,
  api: ExtensionApi,
): void {
  for (const [name, { properties = [] }] of api) {
    const cls = classes.get(name);
    if (!cls) continue;
    const documented = new Set(cls.properties.map((p) => p.name));
    for (const p of properties) {
      if (p.description !== undefined || documented.has(p.name)) continue;
      // The type of the inspector's hint; a documented getter knows better.
      const getter = cls.methods.find((m) => m.name === p.getter);
      cls.properties.push({
        name: p.name,
        ...(getter && getter.returnType !== 'Variant'
          ? { type: getter.returnType, ...getter.returnEnum }
          : propertyType(p.type)),
        description: 'An internal property, not documented by Godot.',
        // Without accessor methods: the dump does not say whether they take
        // an index. An empty setter still means read-only.
        ...(p.setter ? {} : { setter: '', getter: p.getter }),
      });
    }
  }
}

/** A property type of the dump, as the XML docs would write it. */
function propertyType(
  type: string,
): Pick<GodotPropertyXml, 'type' | 'enumName' | 'isBitfield'> {
  const enumMatch = /^(enum|bitfield)::(.+)$/.exec(type);
  if (enumMatch)
    return {
      type: 'int',
      enumName: enumMatch[2],
      isBitfield: enumMatch[1] === 'bitfield',
    };
  // `typedarray::int`, or with a hint `typedarray::24/17:Material`
  const element = /^typedarray::(?:\d+\/\d+:)?(\w+)$/.exec(type)?.[1];
  if (element) return { type: `${element}[]` };
  if (type.startsWith('typeddictionary::')) return { type: 'Dictionary' };
  return { type: /^\w+$/.test(type) ? type : 'Variant' };
}
