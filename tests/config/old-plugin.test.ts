import { afterEach, describe, expect, it } from 'bun:test';
import { spawn } from 'child_process';
import {
  oldPluginHint,
  withoutOldPlugin,
} from '../../src/config/old-plugin.ts';
import { withAgentInstructions } from '../../src/cli/init.ts';
import { CLI, script, TestProject } from '../output/test-project.ts';

const ENTRY = '{ "name": "typescript-to-gdscript/ts-plugin" }';

let project: TestProject;
afterEach(() => project?.dispose());

/** A project whose tsconfig.json was made by an earlier `tstogd init`. */
function oldProject(plugins = `[\n      ${ENTRY}\n    ]`): TestProject {
  project = new TestProject();
  const text = project.read('tsconfig.json');
  project.write(
    'tsconfig.json',
    text.replace('"types":[]', `"types": [],\n    "plugins": ${plugins}`),
  );
  project.write('src/a.ts', script('A'));
  return project;
}

/** Until `text` is in what the CLI prints, or it ends. */
function printed(
  args: string[],
  text: string,
  answers: string[] = [],
): Promise<string> {
  const child = spawn('node', [CLI, ...args], { cwd: project.dir });
  let output = '';
  let asked = 0;
  return new Promise((done) => {
    const read = (chunk: Buffer): void => {
      output += chunk.toString();
      const questions = output.match(/(\)|\]): /g)?.length ?? 0;
      for (; asked < questions; asked++) {
        child.stdin.write(`${answers[asked] ?? ''}\n`);
      }
      if (text && output.includes(text)) child.kill();
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('close', () => done(output));
  });
}

describe('withoutOldPlugin', () => {
  const cases: [string, string, string | undefined][] = [
    ['the only one', `{ "a": 1,\n  "plugins": [${ENTRY}]\n}`, '{ "a": 1\n}'],
    ['the first option', `{ "plugins": [ ${ENTRY}, ], "a": 1 }`, '{ "a": 1 }'],
    ['nothing else', `{ "plugins": [${ENTRY}] }`, '{  }'],
    [
      'one with options, after another',
      '{ "plugins": [{ "name": "x" }, { "name": "typescript-to-gdscript/ts-plugin", "debug": true }] }',
      '{ "plugins": [{ "name": "x" }] }',
    ],
    [
      'one before another, with comments',
      `{ // mine\n  "plugins": [${ENTRY}, { "name": "x" }] }`,
      '{ // mine\n  "plugins": [{ "name": "x" }] }',
    ],
    ['none', '{ "plugins": [{ "name": "x" }] }', undefined],
  ];
  it.each(cases)('takes out %s', (_, before, after) => {
    expect(withoutOldPlugin(before)).toBe(after);
  });
});

describe('a project with the old plugin in tsconfig.json', () => {
  it('is told once by convert and watch, and only then', async () => {
    oldProject();
    const { stdout, stderr, exitCode } = await project.cli('convert');
    expect(exitCode).toBe(0);
    expect((stdout + stderr).split('ts-plugin')).toHaveLength(2);
    expect(stderr).toContain('"tstogd lsp"');
    expect(await printed(['watch'], 'ts-plugin')).toContain('is gone');
    const other = new TestProject();
    try {
      expect(oldPluginHint(other.path('tsconfig.json'))).toBeUndefined();
    } finally {
      other.dispose();
    }
  });

  it('counts an entry of a config it extends, not a comment', () => {
    oldProject();
    project.write('base.json', project.read('tsconfig.json'));
    project.write('tsconfig.json', '{ "extends": "./base.json" }');
    expect(oldPluginHint(project.path('tsconfig.json'))).toContain('is gone');
    project.write('tsconfig.json', `{ /* "plugins": [${ENTRY}] */ }`);
    expect(oldPluginHint(project.path('tsconfig.json'))).toBeUndefined();
    project.write('tsconfig.json', '{ broken');
    expect(oldPluginHint(project.path('tsconfig.json'))).toBeUndefined();
    expect(oldPluginHint(undefined)).toBeUndefined();
  });

  it('gets it removed by init, if the user wants that', async () => {
    const fresh = JSON.parse(oldProject().read('tsconfig.json'));
    delete fresh.compilerOptions.plugins;
    project.write('.gitignore', 'node_modules/\n');
    project.write('AGENTS.md', withAgentInstructions('')!);
    const before = project.read('tsconfig.json');
    expect(await printed(['init'], '', ['n'])).toContain('Remove the entry');
    expect(project.read('tsconfig.json')).toBe(before);
    expect(await printed(['init'], '', ['y'])).toContain('Removed the old');
    expect(JSON.parse(project.read('tsconfig.json'))).toEqual(fresh);
  });
});

it('init writes no plugin into a new tsconfig.json', async () => {
  project = new TestProject();
  project.delete('tsconfig.json');
  project.write('.gitignore', 'node_modules/\n');
  project.write('AGENTS.md', withAgentInstructions('')!);
  await printed(['init'], '', ['y', 'n']);
  const { compilerOptions } = JSON.parse(project.read('tsconfig.json'));
  expect(compilerOptions).toMatchObject({ noLib: true, types: [] });
  expect(compilerOptions).not.toHaveProperty('plugins');
});
