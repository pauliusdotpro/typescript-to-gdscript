import { join, resolve } from 'path';
import { COMPILER_OPTIONS } from '../../src/browser/index.ts';
import { collectTsDiagnostics } from '../../src/checker/ts-diagnostics.ts';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import * as ts from '../../src/typescript/index.ts';
import type { GodotProject } from '../godot-project.ts';

const TYPINGS_INDEX = resolve(import.meta.dirname, '../../typings/index.d.ts');
/** On no disk. */
const SOURCES = resolve('/engine-api');

export interface Refusal {
  by: 'typescript' | 'converter' | 'godot';
  /** `<class>.<method>` of the generated code. */
  where: string;
  message: string;
}

/** Converts the files, and lets Godot load every script that comes out. */
export async function compile(
  files: ReadonlyMap<string, string>,
  project: GodotProject,
): Promise<Refusal[]> {
  const refusals: Refusal[] = [];
  const paths = new Map(
    [...files].map(([name, text]) => [join(SOURCES, `${name}.ts`), text]),
  );
  const program = ts.createProgram(
    [TYPINGS_INDEX, ...paths.keys()],
    COMPILER_OPTIONS,
    paths,
  );
  for (const { file, line, message } of collectTsDiagnostics(
    program,
    SOURCES,
  )) {
    const name = nameOf(file);
    refusals.push({
      by: 'typescript',
      where: placeOf(name, files.get(name)!, line, TS_METHOD),
      message,
    });
  }
  const scripts = new Map<string, string>();
  for (const name of files.keys()) {
    const { code, diagnostics } = convertTsToGd({
      filePath: join(SOURCES, `${name}.ts`),
      rootDir: SOURCES,
      program,
    });
    for (const d of diagnostics) {
      if (d.severity !== 'error' && d.severity !== 'type-error') continue;
      refusals.push({
        by: 'converter',
        where: placeOf(name, files.get(name)!, d.line, TS_METHOD),
        message: d.message,
      });
    }
    scripts.set(name, code);
    project.write(`${name}.gd`, code);
  }
  project.write('load_all.gd', LOADER);
  project.write('scripts.json', JSON.stringify([...scripts.keys()]));
  const run = await project.run(['--script', 'res://load_all.gd'], 120_000);
  for (const [, message, name, line] of run.stdout.matchAll(
    /^REFUSED (.*) \(res:\/\/(\w+)\.gd:(\d+)\)$/gm,
  )) {
    refusals.push({
      by: 'godot',
      where: placeOf(name!, scripts.get(name!)!, Number(line), GD_METHOD),
      message: message!,
    });
  }
  if (!run.stdout.includes(`LOADED ${scripts.size}`))
    throw new Error(run.stdout.slice(-2000));
  return refusals;
}

const nameOf = (path: string) => path.replace(/^.*[\\/]|\.ts$/g, '');
const TS_METHOD = /^ +(\w+)\(.*\{$/;
const GD_METHOD = /^\s*(?:static )?func (\w+)\(/;

/** The method around a line. */
function placeOf(
  name: string,
  text: string,
  line: number,
  method: RegExp,
): string {
  const lines = text.split('\n');
  for (let i = line - 1; i >= 0; i--) {
    const found = method.exec(lines[i] ?? '');
    if (found) return `${name.replace(/^Api(Value)?_/, '')}.${found[1]}`;
  }
  return name;
}

const LOADER = `extends SceneTree

class Errors extends Logger:
	func _log_error(_function, file, line, code, rationale, _editor_notify, type, _backtraces) -> void:
		if type != ERROR_TYPE_WARNING:
			print("REFUSED %s (%s:%d)" % [(code if rationale == "" else rationale).replace("\\n", " "), file, line])

func _init() -> void:
	OS.add_logger(Errors.new())
	var count := 0
	for name in JSON.parse_string(FileAccess.get_file_as_string("res://scripts.json")):
		load("res://%s.gd" % name)
		count += 1
	print("LOADED ", count)
	quit()
`;
