import { splitTopLevel } from './engine-api-diff.ts';
import type { ApiMethod, EngineApi } from './engine-api-dump.ts';
import {
  ARGUMENTS,
  FUNCTION_ARGUMENTS,
  NOT_CALLED,
  RECEIVERS,
  SAMPLES,
} from './engine-api-samples.ts';
import { BUILTIN_INTERFACE } from './engine-api-code.ts';
import type { Declared, Typings } from './engine-api-typings.ts';

/** One call, and the type the typings say it gives. */
export interface Call {
  /** The method or function: `Array.front`. */
  what: string;
  expression: string;
  /** As the typings write it, without type parameters. */
  declared: string;
}

/** The values a type can have while the game runs; nothing for any value. */
export function kindsOf(declared: string): string[] | undefined {
  const kinds: string[] = [];
  for (const part of splitTopLevel(declared, '|')) {
    if (part === 'unknown' || part === 'any') return undefined;
    kinds.push(
      ...(KINDS[part] ?? [
        part.startsWith('Array<') ? 'Array' : part in SAMPLES ? part : 'Object',
      ]),
    );
  }
  return kinds;
}

const KINDS: Record<string, string[]> = {
  int: ['int'],
  float: ['float'],
  boolean: ['bool'],
  string: ['String', 'StringName'],
  void: ['Nil'],
  null: ['Nil'],
  Dictionary: ['Dictionary'],
  '(...args: any[]) => any': ['Callable'],
};

export function callsOf(api: EngineApi, typings: Typings): Call[] {
  const calls: Call[] = [];
  for (const c of api.builtin_classes) {
    const interfaceName = BUILTIN_INTERFACE[c.name] ?? c.name;
    const instance = typings.classes.get(interfaceName);
    const statics =
      typings.classes.get(`${c.name}Constructor`)?.instance ?? instance?.static;
    for (const m of c.methods ?? []) {
      const what = `${c.name}.${m.name}`;
      if (NOT_CALLED[what]) continue;
      const declared = (m.is_static ? statics : instance?.instance)?.get(
        m.name,
      );
      const objects = m.is_static
        ? [c.name]
        : [SAMPLES[c.name]!, ...(RECEIVERS[c.name] ?? [])];
      for (const object of objects) {
        for (const args of ARGUMENTS[what] ?? [argumentsOf(m)]) {
          calls.push({
            what,
            expression: `${object}.${m.name}(${args.join(', ')})`,
            declared: resultOf(what, declared, args.length),
          });
        }
      }
    }
  }
  for (const [name, declared] of typings.functions) {
    const f = api.utility_functions.find((u) => u.name === name);
    if ((!f && !FUNCTION_ARGUMENTS[name]) || NOT_CALLED[name]) continue;
    for (const args of FUNCTION_ARGUMENTS[name] ?? [argumentsOf(f!)]) {
      // The overloads with a type parameter give what they get.
      const generic = declared.find((d) => d.type === 'T');
      const type = /^[A-Z]\w+/.exec(args[0] ?? '')?.[0];
      calls.push({
        what: name,
        expression: `${name}(${args.join(', ')})`,
        declared:
          generic && type && type in SAMPLES
            ? type
            : resultOf(name, declared, args.length),
      });
    }
  }
  return calls;
}

const argumentsOf = (m: ApiMethod): string[] =>
  (m.arguments ?? []).map((a) => SAMPLES[a.type]!);

/** With the type parameters filled in for the samples: numbers by text. */
function resultOf(
  what: string,
  declared: readonly Declared[] | undefined,
  count: number,
): string {
  const fitting = declared?.find(
    (d) =>
      d.kind === 'function' &&
      d.parameters.filter((p) => !p.optional && !p.rest).length <= count &&
      (d.parameters.length >= count || d.parameters.some((p) => p.rest)),
  );
  const type = (fitting ?? declared?.[0])?.type ?? 'unknown';
  if (what.startsWith('Dictionary.')) {
    if (type === 'T') return 'Dictionary';
    if (type === 'keyof T | null') return 'string | null';
    if (type.startsWith('Exclude<'))
      return type.includes('null') ? 'int | null' : 'int';
  }
  if (type.startsWith('WeakRef<')) return 'WeakRef';
  if (type === 'GodotResources[P]') return 'Resource';
  return type.replaceAll(/\b[TU]\b/g, 'int');
}

const MEMBERS = `
  fired = gd.signal<[x: int]>();
  constructor() {
    this.fired.connect(this.on_connected);
  }
  on_connected(_x: int): void {}
  on_fired(_x: int): void {}
  twice(x: int, y: int = 0): int {
    return x * 2 + y;
  }
  dictionary(): Dictionary<string, int> {
    return { a: 1 };
  }
  empty(): Dictionary<string, int> {
    return {};
  }
  list(items: int[]): int[] {
    return items;
  }`;

/** A class with a method for each call. */
export function runCode(calls: readonly Call[], name: string): string {
  const methods = calls.map(({ expression, declared }, i) =>
    declared === 'void'
      ? `  call_${i}(): unknown {\n    ${expression};\n    return null;\n  }`
      : `  call_${i}(): unknown {\n    return ${expression};\n  }`,
  );
  return `export class ${name} extends RefCounted {${MEMBERS}\n${methods.join('\n')}\n}\n`;
}

export interface CallResult {
  kind: string;
  /** What Godot reported meanwhile. */
  errors: string;
}

export function parseResults(stdout: string): CallResult[] {
  return [...stdout.matchAll(/^CALL \d+ (\w+) (\S*)/gm)].map(
    ([, kind, errors]) => ({
      kind: kind!,
      errors: decodeURIComponent(errors!),
    }),
  );
}

export const RUN_API = `extends SceneTree

class Errors extends Logger:
	var list: Array[String] = []
	func _log_error(_function, _file, _line, code, rationale, _editor_notify, type, _backtraces) -> void:
		if type != ERROR_TYPE_WARNING:
			list.append(code if rationale == "" else rationale)

func _init() -> void:
	var errors := Errors.new()
	OS.add_logger(errors)
	var script = load("res://ApiRun.gd")
	for i in int(FileAccess.get_file_as_string("res://count.txt")):
		errors.list.clear()
		var object = script.new()
		var value = object.call("call_%d" % i)
		print("\\nCALL %d %s %s" % [i, type_string(typeof(value)) if value != null else "Nil", " ".join(errors.list).uri_encode()])
	OS.remove_logger(errors)
	quit()
`;
