/**
 * Runs every case in a release export too, as players get it, and prints where
 * the result is not the one of the editor build:
 *
 *   bun tests/conformance/release.ts [text in the case id]
 *
 * Fails on a difference that `release-known.ts` doesn't have, and on one it has
 * that is gone. Windows only. Needs the export templates of Godot's version, or
 * the path of `windows_release_x86_64.exe` in `GODOT_RELEASE_TEMPLATE`.
 */
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { isDeepStrictEqual } from 'util';
import { resolveGodotPath } from '../../src/config/index.ts';
import {
  describeFailure,
  runGodot,
} from '../../src/godot-validate/run-godot.ts';
import { toCase } from '../runtime/case.ts';
import { runCases, type Build, type Outcome } from '../runtime/run-cases.ts';
import { AREAS } from './areas/index.ts';
import { RELEASE_KNOWN, type ReleaseDifference } from './release-known.ts';
import { runAreas, type Result } from './run.ts';

const TEMPLATE = 'windows_release_x86_64.exe';

export async function findTemplate(): Promise<string> {
  if (process.platform !== 'win32') {
    throw new Error('This check exports a Windows game, so it needs Windows.');
  }
  const own = process.env.GODOT_RELEASE_TEMPLATE;
  const godot = await runGodot(resolveGodotPath(), ['--version'], {
    timeoutMs: 60_000,
  });
  const version = godot.stdout.match(
    /^(\d+\.\d+(?:\.\d+)?\.[a-z]+\d*)\./m,
  )?.[1];
  if (version === undefined) {
    throw new Error(describeFailure('when asked for its version', godot));
  }
  const path =
    own ??
    join(process.env.APPDATA!, 'Godot/export_templates', version, TEMPLATE);
  if (!existsSync(path)) {
    throw new Error(
      `The release template is missing: ${path}\n` +
        `Install the export templates of Godot ${version} (in the editor: Editor > Manage Export Templates), ` +
        `or set GODOT_RELEASE_TEMPLATE to the path of a ${TEMPLATE}.`,
    );
  }
  return path;
}

/**
 * Exports the project as a game is shipped, with the scripts as binary tokens.
 * A game has no `--script`, so the runner is its main loop.
 */
export const releaseBuild =
  (template: string): Build =>
  async (project) => {
    project.write(
      'project.godot',
      `config_version=5

[application]

config/name="cases"
run/main_scene="res://main.tscn"
run/main_loop_type="RunCases"
run/flush_stdout_on_print=true
`,
    );
    project.write(
      'main.tscn',
      '[gd_scene format=3]\n\n[node name="Main" type="Node"]\n',
    );
    project.write(
      'export_presets.cfg',
      `[preset.0]

name="release"
platform="Windows Desktop"
runnable=true
export_filter="all_resources"
include_filter=""
exclude_filter=""
script_export_mode=2

[preset.0.options]

custom_template/release=${JSON.stringify(template.replaceAll('\\', '/'))}
debug/export_console_wrapper=0
binary_format/embed_pck=false
binary_format/architecture="x86_64"
application/modify_resources=false
`,
    );
    const runner = 'run_cases.gd';
    project.write(
      runner,
      `class_name RunCases\n${readFileSync(join(project.dir, runner), 'utf-8')}`,
    );
    const game = join(project.dir, '.game', 'game.exe');
    mkdirSync(join(project.dir, '.game'));
    const exported = await project.start(
      ['--export-release', 'release', game],
      600_000,
    );
    if (exported.code !== 0 || !existsSync(game)) {
      throw new Error(describeFailure('during the export', exported));
    }
    return () =>
      runGodot(game, ['--', join(project.dir, 'cases.json')], {
        timeoutMs: 60_000,
      });
  };

const GROUPS = {
  crash: 'Ends the game',
  silent: 'An error in the editor, a wrong result without an error in release',
  recovers: "An error in the editor, JavaScript's result in release",
  other: 'Another value',
  refusal: 'Loads in only one of them',
} as const;

interface Difference {
  group: keyof typeof GROUPS;
  result: Result;
  release: Outcome;
}

const stopped = (o: Outcome): boolean =>
  o.reported === undefined && o.messages !== undefined;
const valueOf = (o: Outcome): unknown =>
  o.reported === undefined ? o.value : o.returned;

function compare(result: Result, release: Outcome): Difference | undefined {
  const editor = result.outcome;
  const found = (group: Difference['group']) => ({ group, result, release });
  if (stopped(editor) !== stopped(release)) {
    return found(stopped(release) ? 'crash' : 'other');
  }
  if ((editor.reported === 'godot') !== (release.reported === 'godot')) {
    return found('refusal');
  }
  if (
    editor.reported === release.reported &&
    isDeepStrictEqual(valueOf(editor), valueOf(release))
  ) {
    return undefined;
  }
  if (editor.reported === undefined || release.reported !== undefined) {
    return found('other');
  }
  return found(
    isDeepStrictEqual(release.value, result.expected) ? 'recovers' : 'silent',
  );
}

const isKnown = (
  { release }: Difference,
  known: ReleaseDifference | undefined,
): boolean =>
  known !== undefined &&
  (known.crashes ?? false) === stopped(release) &&
  isDeepStrictEqual(known.gives, valueOf(release));

/** What a build made of a case, in a line. */
function describe(outcome: Outcome): string {
  const messages = outcome.messages?.join(' | ').replaceAll(/\s*\n\s*/g, ' | ');
  // The rest is what other cases printed before it.
  if (stopped(outcome)) return outcome.messages![0]!.split('\n')[0]!;
  const value = JSON.stringify(valueOf(outcome));
  return messages === undefined ? value : `${value} with ${messages}`;
}

async function main(): Promise<number> {
  const [only = ''] = process.argv.slice(2);

  const template = await findTemplate().catch((error: Error) => {
    console.error(error.message);
    return undefined;
  });
  if (template === undefined) return 2;
  const results = (await runAreas(AREAS)).filter(({ id }) => id.includes(only));
  if (results.length === 0) {
    console.error(`No case has "${only}" in its id.`);
    return 2;
  }
  // What the converter or TypeScript refuses never gets to Godot.
  const inGodot = results.filter(
    ({ outcome: { reported } }) =>
      reported !== 'converter' && reported !== 'typescript',
  );
  const outcomes = await runCases(
    inGodot.map(
      ({ id, declared: { status: _s, by: _b, doc: _d, ...source } }) =>
        toCase(id, source),
    ),
    releaseBuild(template),
  );
  const differences = inGodot.flatMap((result) => {
    const release = outcomes.get(result.id) ?? { messages: ['not run'] };
    return compare(result, release) ?? [];
  });

  for (const [group, title] of Object.entries(GROUPS)) {
    const own = differences.filter((d) => d.group === group);
    if (own.length === 0) continue;
    console.log(`\n${title}: ${own.length}`);
    for (const { result, release } of own) {
      console.log(`\n  ${result.id}`);
      console.log(`    editor:     ${describe(result.outcome)}`);
      console.log(`    release:    ${describe(release)}`);
      console.log(`    JavaScript: ${JSON.stringify(result.expected)}`);
      const known = RELEASE_KNOWN[result.id];
      if (known) console.log(`    known:      ${known.why}`);
    }
  }

  const unknown = differences.filter(
    (d) => !isKnown(d, RELEASE_KNOWN[d.result.id]),
  );
  const different = new Set(differences.map((d) => d.result.id));
  const gone = Object.keys(RELEASE_KNOWN).filter(
    (id) => id.includes(only) && !different.has(id),
  );
  console.log(
    `\n${results.length} cases, ${inGodot.length} of them run in Godot, ${differences.length} differ in release.`,
  );
  for (const { result } of unknown) {
    console.log(`Not in release-known.ts, or not like that: ${result.id}`);
  }
  for (const id of gone) {
    console.log(`In release-known.ts, but no difference any more: ${id}`);
  }
  return unknown.length + gone.length > 0 ? 1 : 0;
}

if (import.meta.main) process.exit(await main());
