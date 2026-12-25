import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runGodot, type GodotRun } from './run-godot.ts';

/** Printed last, so its absence means that not every script was checked. */
const DONE = 'tstogd: all scripts checked';

/**
 * Loads every script listed in the file named after `--`, one `res://` path
 * per line. Loading parses and compiles a script, and Godot prints each error
 * as it does for `--check-only --script`.
 *
 * It ends by killing its own process: `quit()` only takes effect after Godot
 * has created the autoloads and called their `_ready()`. Nothing gets lost:
 * errors go to stderr, which isn't buffered, and so does the last line.
 */
const CHECKER = `extends SceneTree

func _init():
	var list := FileAccess.open(OS.get_cmdline_user_args()[0], FileAccess.READ)
	while not list.eof_reached():
		var path := list.get_line().strip_edges()
		if path != "":
			load(path)
	printerr("${DONE}")
	OS.kill(OS.get_process_id())
`;

/** 60 s, plus time for projects of thousands of scripts. */
const timeoutFor = (scripts: number): number => 60000 + scripts * 100;

/**
 * Compile `resPaths` in one Godot run. The
 * project itself is never started: `--check-only` only applies with
 * `--script`, so a bare `--path` run plays the main scene (its code runs,
 * scripts it doesn't load go unchecked), and without a main scene Godot
 * aborts with a modal dialog, which Windows shows even in `--headless` mode.
 * The checker and the list live in a temp folder, outside the project.
 *
 * Some code of the project does run, and nothing Godot offers prevents it:
 * loading a script initialises its static variables and calls
 * `_static_init()`, also in the scripts it preloads. `--check-only` does the
 * same. No scene, node or autoload is created.
 *
 * `complete` is true when Godot got through the whole list; anything else (a
 * crash, a timeout, an executable that isn't Godot) means that scripts went
 * unchecked, whatever the output says.
 */
export async function compileGdScripts(
  godotPath: string,
  projectRoot: string,
  resPaths: string[],
  signal?: AbortSignal,
): Promise<{ run: GodotRun; complete: boolean }> {
  const dir = mkdtempSync(join(tmpdir(), 'tstogd-check-'));
  try {
    const checker = join(dir, 'check.gd');
    const list = join(dir, 'scripts.txt');
    writeFileSync(checker, CHECKER);
    writeFileSync(list, resPaths.join('\n'));
    const run = await runGodot(
      godotPath,
      ['--path', projectRoot, '--script', checker, '--', list],
      { timeoutMs: timeoutFor(resPaths.length), signal },
    );
    // However the process ended after that line, it was through.
    return { run, complete: (run.stderr + run.stdout).includes(DONE) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
