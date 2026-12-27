import { join, resolve } from 'path';
import { COMPILER_OPTIONS } from '../../src/browser/index.ts';
import * as ts from '../../src/typescript/index.ts';
import { collectTsDiagnostics } from '../../src/checker/ts-diagnostics.ts';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import { describeFailure } from '../../src/godot-validate/run-godot.ts';
import type { GodotRun } from '../../src/godot-validate/run-godot.ts';
import { GodotProject, parseGodotJson } from '../godot-project.ts';
import type { Case, Reporter } from './case.ts';

export interface Outcome {
  reported?: Reporter;
  /** What was reported. */
  messages?: string[];
  /** What `run()` returned, when nothing was reported. */
  value?: unknown;
  /** What it returned all the same, after an error at runtime. */
  returned?: unknown;
  /** Warnings of the converter. They stop nothing. */
  warnings?: string[];
}

/**
 * The Godot that runs the cases. It gets the project once all scripts are
 * there, and gives a function that runs the ids in `cases.json`.
 */
export type Build = (project: GodotProject) => Promise<() => Promise<GodotRun>>;

const editorBuild: Build = (project) =>
  Promise.resolve(() => project.start(['--script', 'res://run_cases.gd']));

const TYPINGS_INDEX = resolve(import.meta.dirname, '../../typings/index.d.ts');
/** On no disk. */
const SOURCES = resolve('/cases');

/** Convert every case, and run what came out in one Godot process. */
export async function runCases(
  cases: readonly Case[],
  build = editorBuild,
): Promise<Map<string, Outcome>> {
  const outcomes = new Map<string, Outcome>();
  const project = new GodotProject('runtime');
  try {
    const { ids, warnings } = convert(cases, project, outcomes);
    project.write('run_cases.gd', RUNNER);
    // What these leave running may still go wrong after `run()` has returned.
    const waits = new Set(
      cases
        .filter((c) => /await|async|connect|deferred|create_t/.test(c.source))
        .map((c) => c.id),
    );
    await project.registerClasses();
    const start = await build(project);
    const alone = new Set(cases.filter((c) => c.alone).map((c) => c.id));
    const groups = [
      ids.filter((id) => !alone.has(id)),
      ...ids.filter((id) => alone.has(id)).map((id) => [id]),
    ];
    for (let left = groups.shift(); left; left = nextOf(left, groups)) {
      project.write(
        'cases.json',
        JSON.stringify(left.map((id) => [id, waits.has(id)])),
      );
      const run = await start();
      for (const [, id, result] of run.stdout.matchAll(/^CASE (\w+) (\S+)/gm)) {
        const { errors, value } = parseGodotJson(result!) as {
          errors: string[];
          value: unknown;
        };
        outcomes.set(
          id!,
          errors.length === 0
            ? { value }
            : {
                reported:
                  value === '<not loaded>' ? 'godot' : 'godot at runtime',
                messages: errors,
                ...(value !== '<not loaded>' && { returned: value }),
              },
        );
      }
      left = left.filter((id) => !outcomes.has(id));
      if (run.failure?.startsWith('could not be started')) {
        throw new Error(describeFailure('for the cases', run));
      }
      const stopped = left.shift();
      if (stopped !== undefined) {
        outcomes.set(stopped, {
          messages: [describeFailure(`while it ran ${stopped}`, run)],
        });
      }
    }
    for (const [id, list] of warnings) {
      outcomes.set(id, { ...outcomes.get(id), warnings: list });
    }
  } finally {
    project.remove();
  }
  return outcomes;
}

/** A crash, or a script that never ends, stops Godot: the rest gets another. */
const nextOf = (left: string[], groups: string[][]): string[] | undefined =>
  left.length > 0 ? left : groups.shift();

/**
 * Writes the `.gd` of every case without an error, and returns their ids. The
 * other ones get their outcome here.
 */
function convert(
  cases: readonly Case[],
  project: GodotProject,
  outcomes: Map<string, Outcome>,
): { ids: string[]; warnings: Map<string, string[]> } {
  const files = new Map<string, string>();
  const pathOf = (name: string) => join(SOURCES, `${name}.ts`);
  for (const { id, source, files: others } of cases) {
    for (const [name, text] of Object.entries({ [id]: source, ...others })) {
      files.set(pathOf(name), text);
    }
  }
  const program = ts.createProgram(
    [TYPINGS_INDEX, ...files.keys()],
    COMPILER_OPTIONS,
    files,
  );

  const typeErrors = new Map<string, string[]>();
  for (const { file, message } of collectTsDiagnostics(program, SOURCES)) {
    const name = file.replace(/^.*[\\/]|\.ts$/g, '');
    typeErrors.set(name, [...(typeErrors.get(name) ?? []), message]);
  }

  const warnings = new Map<string, string[]>();
  const ids = cases
    .filter(({ id, files: others }) => {
      const names = [id, ...Object.keys(others)];
      const converted = names.map((name) => ({
        name,
        ...convertTsToGd({
          filePath: pathOf(name),
          rootDir: SOURCES,
          program,
        }),
      }));
      const refused = converted
        .flatMap((c) => c.diagnostics)
        .filter((d) => d.severity === 'error' || d.severity === 'type-error');
      const wrongTypes = names.flatMap((name) => typeErrors.get(name) ?? []);
      if (refused.length > 0) {
        outcomes.set(id, {
          reported: 'converter',
          messages: refused.map((d) => d.message),
        });
      } else if (wrongTypes.length > 0) {
        outcomes.set(id, { reported: 'typescript', messages: wrongTypes });
      }
      if (outcomes.has(id)) return false;
      const warned = converted
        .flatMap((c) => c.diagnostics)
        .filter((d) => d.severity === 'warning');
      if (warned.length > 0) {
        warnings.set(
          id,
          warned.map((d) => d.message),
        );
      }
      for (const { name, code } of converted) project.write(`${name}.gd`, code);
      return true;
    })
    .map(({ id }) => id);
  return { ids, warnings };
}

/**
 * Runs the cases one after the other, and prints what each one gave. JSON has no
 * NaN, no infinity and no `-0`, and JavaScript can't read every 64-bit number, so
 * those go out as text, like in `js-oracle.ts`.
 */
const RUNNER = `extends SceneTree

class Errors extends Logger:
	var list: Array[String] = []
	func _log_error(_function, file, line, code, rationale, _editor_notify, type, _backtraces) -> void:
		if type != ERROR_TYPE_WARNING:
			list.append("%s (%s:%d)" % [code if rationale == "" else rationale, file, line])

func _init() -> void:
	process_frame.connect(go, CONNECT_ONE_SHOT)

func go() -> void:
	var errors := Errors.new()
	OS.add_logger(errors)
	# An exported game has it outside of its files.
	var args := OS.get_cmdline_user_args()
	var list := "res://cases.json" if args.is_empty() else args[0]
	for entry in JSON.parse_string(FileAccess.get_file_as_string(list)):
		var id: String = entry[0]
		var waits: bool = entry[1]
		errors.list.clear()
		var value = "<not loaded>"
		var script = load("res://%s.gd" % id)
		if script != null and script.can_instantiate():
			var object = script.new()
			var state := {"done": false, "value": "<never finished>"}
			run(object, state)
			var until := Time.get_ticks_msec() + 3000
			while not state.done and Time.get_ticks_msec() < until:
				await process_frame
			value = plain(state.value)
			if object is Node:
				object.free()
		if waits:
			await process_frame
			await process_frame
		var result := {"errors": errors.list, "value": value}
		print("CASE ", id, " ", Marshalls.utf8_to_base64(JSON.stringify(result, "", false, true)))
	OS.remove_logger(errors)
	quit()

func run(object: Object, state: Dictionary) -> void:
	state.value = await object.run()
	state.done = true

func plain(value: Variant, depth := 0) -> Variant:
	if depth > 20:
		return "<too deep>"
	if value is float and not is_finite(value):
		return "<NaN>" if is_nan(value) else "<Infinity>" if value > 0 else "<-Infinity>"
	if typeof(value) == TYPE_OBJECT and value == null:
		return null
	if value is float and value == 0 and atan2(0.0, value) > 1:
		return "<-0>"
	if (value is float or value is int) and absf(value) >= 2.0 ** 53 and absf(value) < 9e18 and value == floor(value):
		return "<int %d>" % int(value)
	if value is Callable:
		return "<function>"
	if value is Dictionary:
		var result := {}
		for key in value:
			result[key] = plain(value[key], depth + 1)
		return result
	if value is Array:
		var result := []
		for element in value:
			result.append(plain(element, depth + 1))
		return result
	return value
`;
