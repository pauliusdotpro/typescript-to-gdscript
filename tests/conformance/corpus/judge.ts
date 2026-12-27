import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { COMPILER_OPTIONS } from '../../../src/browser/index.ts';
import { collectTsDiagnostics } from '../../../src/checker/ts-diagnostics.ts';
import { convertTsToGd } from '../../../src/converter/ts-to-gd/index.ts';
import { describeFailure } from '../../../src/godot-validate/run-godot.ts';
import type { TransformDiagnostic } from '../../../src/converter/common/index.ts';
import * as ts from '../../../src/typescript/index.ts';
import { GodotProject, parseGodotJson } from '../../godot-project.ts';
import { sameRecords, type Records } from './oracle.ts';
import { RECORDER_GD, RECORDER_TYPES } from './recorder.ts';
import type { Variant } from './variants.ts';

/**
 * - `skipped`: can't be judged.
 * - `refused`: an error before the game runs.
 * - `passed`: records the same as JavaScript.
 * - `silent`: records something else, and nothing says so.
 * - `warned`: would be `silent` or `fails`, but the converter gave a warning.
 * - `fails`: an error while the game runs, a crash, or a loop without an end.
 */
export type Verdict =
  'skipped' | 'refused' | 'passed' | 'silent' | 'fails' | 'warned';

export interface Judged {
  verdict: Verdict;
  by?: 'converter' | 'typescript' | 'godot';
  messages?: string[];
  /** Of the converter, whatever the verdict. */
  warnings?: string[];
  /** Of `warned`: what it would be without the warning. */
  was?: 'silent' | 'fails';
  /** The statements to blame for a warning, in the adapted script. */
  warnedLines?: number[];
  /** Where the errors are in the adapted script, or in `run()` of the `.gd`. */
  lines?: number[];
  /** The first records that differ. */
  differences?: { expected?: unknown; actual?: unknown }[];
  /** What the test became. */
  source?: string;
  gd?: string;
}

const TYPINGS_INDEX = resolve(
  import.meta.dirname,
  '../../../typings/index.d.ts',
);
/** On no disk. */
const SOURCES = resolve('/corpus');
const pathOf = (name: string): string => join(SOURCES, `${name}.ts`);
/** A batch takes a few seconds, so this is a loop without an end. */
const GODOT_TIMEOUT = 20_000;

/** Runs what `convert` made. The verdicts are by name. */
export async function play(
  runnable: ReadonlyMap<string, string>,
  expected: ReadonlyMap<string, Records>,
  goesOn: () => void,
  warned: Converted['warned'] = new Map(),
): Promise<Map<string, Judged>> {
  const judged = new Map<string, Judged>();
  if (runnable.size === 0) return judged;
  const project = new GodotProject('corpus');
  const release = await godotSlot(goesOn);
  try {
    for (const [name, code] of runnable) project.write(`${name}.gd`, code);
    project.write('rec_x.gd', RECORDER_GD);
    project.write('run_corpus.gd', RUNNER);
    await project.registerClasses();
    for (let left = [...runnable.keys()]; left.length > 0;) {
      goesOn();
      project.write('names.json', JSON.stringify(left));
      const run = await project.start(
        ['--script', 'res://run_corpus.gd'],
        GODOT_TIMEOUT,
      );
      for (const [, name, result] of run.stdout.matchAll(
        /^CASE (\w+) (\S+)/gm,
      )) {
        judged.set(
          name!,
          compare(expected.get(name!)!, parseGodotJson(result!) as GodotResult),
        );
      }
      left = left.filter((name) => !judged.has(name));
      if (run.failure?.startsWith('could not be started'))
        throw new Error(describeFailure('for the corpus', run));
      const stopped = left.shift();
      if (stopped !== undefined) {
        // The other forms of the test would most likely do the same.
        const forms = [
          stopped,
          ...left.filter((name) => testOf(name) === testOf(stopped)),
        ];
        const messages = [run.failure ?? `Godot stopped with ${run.code}`];
        for (const name of forms)
          judged.set(name, { verdict: 'fails', messages });
        left = left.filter((name) => !judged.has(name));
      }
    }
  } finally {
    release();
    project.remove();
  }
  for (const [name, gd] of runnable) {
    const own = judged.get(name)!;
    const { verdict } = own;
    const told = warned.get(name);
    judged.set(name, {
      ...own,
      gd,
      ...(told && {
        warnings: told.map((d) => d.message),
        warnedLines: told.map((d) => d.line),
      }),
      ...(told &&
        (verdict === 'silent' || verdict === 'fails') && {
          verdict: 'warned' as const,
          was: verdict,
        }),
    });
  }
  return judged;
}

/** At most two Godot at once, over all processes of this script. */
async function godotSlot(goesOn: () => void): Promise<() => void> {
  for (;;) {
    for (const slot of [0, 1]) {
      const dir = join(tmpdir(), `tstogd-corpus-slot-${slot}`);
      const owner = join(dir, 'pid');
      try {
        mkdirSync(dir);
        writeFileSync(owner, String(process.pid));
        return () => rmSync(dir, { recursive: true, force: true });
      } catch {
        try {
          process.kill(Number(readFileSync(owner, 'utf8')), 0);
        } catch (error) {
          // Its process was stopped.
          if ((error as NodeJS.ErrnoException).code === 'ESRCH')
            rmSync(dir, { recursive: true, force: true });
        }
      }
    }
    goesOn();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

const testOf = (name: string): string => name.replace(/_[^_]*$/, '');

interface GodotResult {
  errors: string[];
  lines: number[];
  records: Records | null;
}

function compare(
  expected: Records,
  { errors, lines, records: actual }: GodotResult,
): Judged {
  if (actual === null) {
    const messages = errors.filter(
      (e) => !e.startsWith('Failed to load script'),
    );
    return {
      verdict: 'refused',
      by: 'godot',
      messages: messages.length > 0 ? messages : errors,
    };
  }
  if (errors.length > 0) return { verdict: 'fails', messages: errors, lines };
  if (sameRecords(expected, actual)) return { verdict: 'passed' };
  const loud = actual.find(
    ([kind, threw], i) =>
      kind === 'throws' && threw && expected[i]?.[1] === false,
  );
  if (loud)
    return {
      verdict: 'fails',
      messages: ['an error where JavaScript has none'],
      lines,
    };
  const failed = actual.filter(([kind]) => kind === 'fail');
  const others = actual.filter(([kind]) => kind !== 'fail');
  const differences: Judged['differences'] = failed.map((record) => ({
    actual: record,
  }));
  for (let i = 0; i < Math.max(expected.length, others.length); i++) {
    const [a, b] = [expected[i], others[i]];
    if (!a || !b || !sameRecords([a], [b]))
      differences.push({ expected: a, actual: b });
  }
  return { verdict: 'silent', differences: differences.slice(0, 12) };
}

export interface Converted {
  /** The `.gd` of every variant without an error, by name. */
  runnable: Map<string, string>;
  maps: Map<string, string>;
  refused: Map<string, Judged>;
  /** The warnings of every variant that has some. */
  warned: Map<string, TransformDiagnostic[]>;
}

export function convert(variants: readonly Variant[]): Converted {
  const files = new Map(variants.map((v) => [pathOf(v.name), v.godot]));
  const recorder = join(SOURCES, 'recorder.d.ts');
  files.set(recorder, RECORDER_TYPES);
  const program = ts.createProgram(
    [TYPINGS_INDEX, ...files.keys()],
    COMPILER_OPTIONS,
    files,
  );
  const typeErrors = new Map<string, TransformDiagnostic[]>();
  for (const diagnostic of collectTsDiagnostics(program, SOURCES)) {
    if (diagnostic.severity !== 'error') continue;
    const name = diagnostic.file.replace(/^.*[\\/]|\.ts$/g, '');
    typeErrors.set(name, [...(typeErrors.get(name) ?? []), diagnostic]);
  }
  const runnable = new Map<string, string>();
  const maps = new Map<string, string>();
  const refused = new Map<string, Judged>();
  const warned = new Map<string, TransformDiagnostic[]>();
  for (const { name } of variants) {
    const { code, diagnostics, sourceMap } = convertTsToGd({
      filePath: pathOf(name),
      rootDir: SOURCES,
      program,
      sourceMap: true,
    });
    const own = diagnostics.filter(
      (d) => d.severity === 'error' || d.severity === 'type-error',
    );
    const types = typeErrors.get(name) ?? [];
    const errors = own.length > 0 ? own : types;
    const warnings = diagnostics.filter((d) => d.severity === 'warning');
    if (warnings.length > 0) warned.set(name, warnings);
    if (errors.length === 0) {
      runnable.set(name, code);
      maps.set(name, sourceMap!);
      continue;
    }
    refused.set(name, {
      verdict: 'refused',
      by: own.length > 0 ? 'converter' : 'typescript',
      messages: errors.map((d) => d.message),
      lines: [...own, ...types].map((d) => d.line),
      ...(warnings.length > 0 && { warnings: warnings.map((d) => d.message) }),
    });
  }
  return { runnable, maps, refused, warned };
}

const RUNNER = `extends SceneTree

class Errors extends Logger:
	func _log_error(_function, file, line, code, rationale, _editor_notify, type, backtraces) -> void:
		if type != ERROR_TYPE_WARNING:
			for trace in backtraces:
				for i in trace.get_frame_count():
					if trace.get_frame_function(i) == "run" and trace.get_frame_file(i) != "res://run_corpus.gd":
						RecX.lines.append(trace.get_frame_line(i))
			RecX.errors.append("%s (%s:%d)" % [code if rationale == "" else rationale, file, line])

func _init() -> void:
	process_frame.connect(go, CONNECT_ONE_SHOT)

func go() -> void:
	OS.add_logger(Errors.new())
	for id in JSON.parse_string(FileAccess.get_file_as_string("res://names.json")):
		RecX.errors.clear()
		RecX.lines.clear()
		RecX.list = []
		var records = null
		var script = load("res://%s.gd" % id)
		if script != null and script.can_instantiate():
			var object = script.new()
			var state := {"done": false}
			run(object, state)
			var until := Time.get_ticks_msec() + 2000
			while not state.done and Time.get_ticks_msec() < until:
				await process_frame
			records = RecX.list
		var result := {"errors": RecX.errors, "lines": RecX.lines, "records": records}
		print("CASE ", id, " ", Marshalls.utf8_to_base64(JSON.stringify(result, "", true, true)))
	quit()

func run(object: Object, state: Dictionary) -> void:
	await object.run()
	state.done = true
`;
