import { afterEach, describe, expect, it } from 'bun:test';
import { execFile, spawn } from 'child_process';
import { descendants } from '../../src/godot-validate/run-godot.ts';
import { suspend, untilEnded } from '../compiler-process.ts';
import { TestProject } from '../output/test-project.ts';
import { Editor, userSettings } from './editor.ts';

const isWindows = process.platform === 'win32';

/** The processes below `pid`, with what each of them runs. */
async function processesBelow(pid: number): Promise<Map<number, string>> {
  const [file, args] = isWindows
    ? [
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.Name)" }',
        ],
      ]
    : ['ps', ['-A', '-o', 'pid=,ppid=,comm=']];
  const table = await new Promise<string>((done) =>
    execFile(file as string, args as string[], (_, stdout) => done(stdout)),
  );
  const names = new Map(
    table.split(/\r?\n/).map((line) => {
      const [id, , ...name] = line.trim().split(/\s+/);
      return [Number(id), name.join(' ')];
    }),
  );
  return new Map(
    descendants(pid, table)
      .map((id): [number, string] => [id, names.get(id) ?? ''])
      .filter(([, name]) => !/conhost|powershell|\bps$/i.test(name)),
  );
}

let project: TestProject;
const editors: Editor[] = [];
async function start(
  options: Parameters<typeof Editor.start>[1] = {},
): Promise<Editor> {
  const env = { ...userSettings(project, { trusted: true }), ...options.env };
  const editor = await Editor.start(project, { ...options, env });
  editors.push(editor);
  return editor;
}
/** A script Godot takes half a minute to load. */
const SLOW =
  'export class __CLASS__ extends Node {\n' +
  '  static wait(): int {\n    OS.delay_msec(30000);\n    return 1;\n  }\n' +
  '  static a: int = __CLASS__.wait();\n}\n';

/** Open a script that keeps the compiler and Godot busy. */
async function startBusy(options?: Parameters<typeof start>[0]) {
  const editor = await start(options);
  editor.open('src/slow.ts', SLOW);
  const deadline = Date.now() + 20_000;
  let below = new Map<number, string>();
  const hasBoth = (): boolean =>
    [...below.values()].some((name) => /tsc/i.test(name)) &&
    [...below.values()].some((name) => /godot/i.test(name));
  // The first Godot only tells its version, and is gone soon.
  await Bun.sleep(1500);
  while (!hasBoth() && Date.now() < deadline) {
    below = await processesBelow(editor.server.pid!);
  }
  expect([...below.values()].join()).toMatch(/godot/i);
  return { editor, pids: [...below.keys()] };
}

afterEach(async () => {
  for (const editor of editors.splice(0)) {
    if (editor.server.exitCode === null) editor.server.kill('SIGKILL');
    await editor.exited;
  }
  project?.dispose();
});

describe('the processes of the server', () => {
  it('end when the editor shuts it down', async () => {
    project = new TestProject({ disableGodotLint: false });
    const { editor, pids } = await startBusy();
    const shutdown = await editor.request('shutdown');
    expect(shutdown).toBeNull();
    await expect(editor.request('textDocument/diagnostic')).rejects.toThrow(
      '-32600',
    );
    editor.notify('exit');
    expect(await editor.exited).toBe(0);
    await untilEnded(...pids);
  });

  it('end when the editor is gone without a word', async () => {
    project = new TestProject({ disableGodotLint: false });
    const { editor, pids } = await startBusy();
    editor.server.stdin!.end();
    expect(await editor.exited).toBe(1);
    await untilEnded(...pids);
  });

  it('end with the editor, even if something keeps the pipe open', async () => {
    project = new TestProject();
    const fake = spawn('node', ['-e', 'setInterval(() => {}, 1000)']);
    const editor = await start({ processId: fake.pid });
    editor.open('src/a.ts', 'export class A extends Node {}');
    await editor.shown('src/a.ts', () => true);
    fake.kill('SIGKILL');
    expect(await editor.exited).toBe(1);
  });

  it('of the compiler ends with a server that gets killed', async () => {
    project = new TestProject();
    const editor = await start();
    editor.open('src/a.ts', 'export class A extends Node {}');
    await editor.shown('src/a.ts', () => true);
    const below = await processesBelow(editor.server.pid!);
    expect([...below.values()].join()).toMatch(/tsc/i);
    editor.server.kill('SIGKILL');
    await editor.exited;
    await untilEnded(...below.keys());
  });
});

it('goes on with another compiler when that one dies', async () => {
  project = new TestProject();
  const editor = await start();
  const source = (value: string): string =>
    `export class A extends Node {\n  t: String = '';\n  a = ${value};\n}\n`;
  editor.open('src/a.ts', source('1'));
  await editor.shown('src/a.ts', (all) => all.length === 0);
  for (const value of ['1 in [this.t]', '2']) {
    const below = await processesBelow(editor.server.pid!);
    const [pid] = [...below].find(([, name]) => /tsc/i.test(name))!;
    process.kill(pid, 'SIGKILL');
    await untilEnded(pid);
    editor.change('src/a.ts', source(value));
    await editor.shown('src/a.ts', (all) =>
      value === '2' ? all.length === 0 : all.length === 1,
    );
  }
  expect(editor.logs('showMessage')).toBe('');
});

it('ends a compiler that gives no answer, and goes on with another', async () => {
  project = new TestProject();
  const editor = await start({ env: { TSTOGD_COMPILER_TIMEOUT: '2' } });
  const source = (value: string): string =>
    `export class A extends Node {\n  t: String = '';\n  a = ${value};\n}\n`;
  editor.open('src/a.ts', source('1'));
  await editor.shown('src/a.ts', (all) => all.length === 0);
  const below = await processesBelow(editor.server.pid!);
  const [pid] = [...below].find(([, name]) => /tsc/i.test(name))!;
  suspend(pid);
  editor.change('src/a.ts', source('1 in [this.t]'));
  await editor.shown('src/a.ts', (all) => all.length === 1);
  await untilEnded(pid);
  expect(editor.logs('showMessage')).toBe('');
});

it('keeps standard output for the protocol, whoever prints', async () => {
  project = new TestProject();
  const noise =
    'const { write } = process.stdout; setInterval(() => {' +
    'if (process.stdout.write !== write) { console.log("NOISE"); process.stdout.write("RAW\\n"); } }, 1);';
  const editor = await start({
    env: {
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(noise)}`,
    },
  });
  editor.open('src/a.ts', 'export class A extends Node {}');
  await editor.shown('src/a.ts', () => true);
  await editor.until(() => editor.stderr.includes('RAW') || undefined);
  expect(editor.stderr).toContain('NOISE');
  expect(await editor.quit()).toBe(0);
});

it('starts with the Node.js inside of VS Code', async () => {
  project = new TestProject();
  const electron =
    'Object.defineProperty(process.versions, "electron", { value: "39.0.0" });';
  const editor = await start({
    env: {
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(electron)}`,
    },
  });
  editor.open('src/a.ts', 'export class A extends Node {}');
  await editor.shown('src/a.ts', (all) => all.length === 0);
});

it('answers what it does not know, and goes on', async () => {
  project = new TestProject();
  const editor = await start();
  await expect(editor.request('workspace/symbol', {})).rejects.toThrow(
    '-32601',
  );
  const { server } = editor;
  editor.write('{ no json');
  editor.notify('$/unknown', {});
  await editor.until(() =>
    editor.messages.some((m) => m.error?.code === -32700),
  );
  expect(server.exitCode).toBeNull();
});
