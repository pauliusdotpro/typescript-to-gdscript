import { join, resolve } from 'path';
import { COMPILER_OPTIONS } from '../../src/browser/index.ts';
import * as ts from '../../src/typescript/index.ts';
import { collectTsDiagnostics } from '../../src/checker/ts-diagnostics.ts';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import { describeFailure } from '../../src/godot-validate/run-godot.ts';
import { GodotProject, parseGodotJson } from '../godot-project.ts';
import type { Case, Reporter } from './case.ts';

export interface Outcome {
  reported?: Reporter;
  /** What was reported. */
  messages?: string[];
  /** What `run()` returned, when nothing was reported. */
  value?: unknown;
}

const TYPINGS_INDEX = resolve(import.meta.dirname, '../../typings/index.d.ts');
/** On no disk. */
const SOURCES = resolve('/cases');

/** Convert every case, and run what came out in one Godot process. */
export async function runCases(
  cases: readonly Case[],
): Promise<Map<string, Outcome>> {
  const outcomes = new Map<string, Outcome>();
  const project = new GodotProject('runtime');
  try {
    const ids = convert(cases, project, outcomes);
    project.write('cases.json', JSON.stringify(ids));
    project.write('run_cases.gd', RUNNER);
    await project.registerClasses();
    const run = await project.start(['--script', 'res://run_cases.gd']);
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
              reported: value === '<not loaded>' ? 'godot' : 'godot at runtime',
              messages: errors,
            },
      );
    }
    // A crash, or a script that never ends, takes the cases after it along.
    const [stopped, ...others] = ids.filter((id) => !outcomes.has(id));
    if (stopped !== undefined) {
      outcomes.set(stopped, {
        messages: [describeFailure(`while it ran ${stopped}`, run)],
      });
      for (const id of others) {
        outcomes.set(id, { messages: [`not run: ${stopped} stopped Godot`] });
      }
    }
  } finally {
    project.remove();
  }
  return outcomes;
}

/**
 * Writes the `.gd` of every case without an error, and returns their ids. The
 * other ones get their outcome here.
 */
function convert(
  cases: readonly Case[],
  project: GodotProject,
  outcomes: Map<string, Outcome>,
): string[] {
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

  return cases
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
      for (const { name, code } of converted) project.write(`${name}.gd`, code);
      return true;
    })
    .map(({ id }) => id);
}

/** Runs the cases one after the other, and prints what each one gave. */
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
	for id in JSON.parse_string(FileAccess.get_file_as_string("res://cases.json")):
		errors.list.clear()
		var value = "<not loaded>"
		var script = load("res://%s.gd" % id)
		if script != null and script.can_instantiate():
			var object = script.new()
			value = await object.run()
			if object is Node:
				object.free()
		var result := {"errors": errors.list, "value": value}
		print("CASE ", id, " ", Marshalls.utf8_to_base64(JSON.stringify(result, "", true, true)))
	OS.remove_logger(errors)
	quit()
`;
