import { afterEach, describe, expect, it } from 'bun:test';
import { execFile } from 'child_process';
import { cpSync, renameSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { CLI, script, TestProject } from './test-project.ts';

const HOOK = pathToFileURL(join(import.meta.dir, 'crash-at.mjs')).href;

let projects: TestProject[] = [];
afterEach(() => {
  for (const project of projects) project.dispose();
  projects = [];
});

function add(from?: TestProject): TestProject {
  const project = new TestProject();
  projects.push(project);
  if (from) cpSync(from.dir, project.dir, { recursive: true });
  return project;
}

/** `convert`, killed before its file operation number `at`. */
function crash(project: TestProject, at: number): Promise<void> {
  return new Promise((done) => {
    execFile(
      'node',
      ['--import', HOOK, CLI, 'convert', '--no-check'],
      {
        cwd: project.dir,
        env: { ...process.env, CRASH_AT: String(at) },
      },
      () => done(),
    );
  });
}

const state = (project: TestProject): Record<string, string> =>
  Object.fromEntries(
    project
      .files()
      .filter((name) => /^scripts|\.tscn$|\.godot$/.test(name))
      .map((name) => [name, project.read(name)]),
  );

/**
 * Whatever a killed run left behind, the next one gives what an undisturbed
 * one would have, and takes none of the files for the user's.
 */
async function survives(
  prepare: (project: TestProject) => void,
  points: number[],
): Promise<void> {
  const base = add();
  for (const name of ['a', 'b', 'c']) {
    base.write(`src/${name}.ts`, script(name.toUpperCase()));
  }
  await base.cli('convert', '--no-check');
  for (const name of ['a', 'b']) {
    base.write(`scripts/${name}.gd.uid`, `uid://${name}\n`);
  }
  for (const scene of ['one.tscn', 'two.tscn']) {
    base.write(
      scene,
      '[gd_scene format=3]\n[ext_resource type="Script" path="res://scripts/a.gd" id="1"]\n' +
        '[ext_resource type="Script" path="res://scripts/b.gd" id="2"]\n',
    );
  }
  prepare(base);

  const undisturbed = add(base);
  await undisturbed.cli('convert', '--no-check');
  const expected = state(undisturbed);

  await Promise.all(
    points.map(async (at) => {
      const project = add(base);
      await crash(project, at);
      const between = state(project);
      const result = await project.cli('convert', '--no-check');
      expect(result.exitCode, `at ${at}: ${result.stderr}`).toBe(0);
      expect(state(project)).toEqual(expected);
      // The kill came in time to matter.
      expect(between).not.toEqual(expected);
    }),
  );
}

describe('convert: killed halfway', () => {
  it('knows the files it had just written', async () => {
    await survives(
      (project) => {
        for (const name of ['a', 'b', 'c', 'd']) {
          project.write(`src/${name}.ts`, script(name.toUpperCase(), 'new'));
        }
      },
      [2, 5, 9],
    );
  }, 90_000);

  it('knows them although the source was edited since', async () => {
    const project = add();
    for (let i = 0; i < 6; i++) project.write(`src/s${i}.ts`, script(`S${i}`));
    await crash(project, 14);
    const written = project.files('scripts').filter((f) => f.endsWith('.gd'));
    expect(written.length).toBeGreaterThan(1);
    expect(written.length).toBeLessThan(6);
    for (let i = 0; i < 6; i++) {
      project.write(`src/s${i}.ts`, script(`S${i}`, 'edited'));
    }
    const result = await project.cli('convert', '--no-check');
    expect(result.exitCode, result.stderr).toBe(0);
    for (let i = 0; i < 6; i++) {
      expect(project.read(`scripts/s${i}.gd`)).toContain('edited');
    }
    expect(project.files('scripts').filter((f) => /tmp/.test(f))).toEqual([]);
  }, 90_000);

  it('finishes moving scripts that swap places', async () => {
    const swap = (project: TestProject): void => {
      renameSync(project.path('src/a.ts'), project.path('src/t'));
      renameSync(project.path('src/b.ts'), project.path('src/a.ts'));
      renameSync(project.path('src/t'), project.path('src/b.ts'));
    };
    await survives(swap, [2, 4, 6]);
    await survives(swap, [8, 10, 12]);
    await survives(swap, [14, 16]);
  }, 120_000);
});
