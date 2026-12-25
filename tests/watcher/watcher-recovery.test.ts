import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import * as ts from '../../src/typescript/index.ts';
import { compilerPid, killNow } from '../compiler-process.ts';
import { hashText, OUTPUT_MANIFEST } from '../../src/output/manifest.ts';
import { script, TestProject } from '../output/test-project.ts';
import { WatchSession } from './watch-session.ts';

const GODOT = process.env.GODOT_PATH || 'godot';

let project: TestProject;
let session: WatchSession | undefined;

afterEach(async () => {
  await session?.stop();
  session = undefined;
  project?.dispose();
});

const contains = (name: string, part: string) => () =>
  project.has(name) && project.read(name).includes(part);

describe('watch: an update that fails', () => {
  it('keeps what was saved until tsconfig.json is repaired', async () => {
    project = new TestProject();
    project.write('src/a.ts', script('A'));
    project.write('src/b.ts', script('B'));
    session = await WatchSession.start(project);
    const config = project.read('tsconfig.json');
    project.write('tsconfig.json', '{ "compilerOptions": ');
    await session.until(() => session!.has('tsconfig.json:1:'));
    project.write('src/a.ts', script('A', 'saved'));
    project.write('src/new.ts', script('New'));
    project.delete('src/b.ts');
    await Bun.sleep(1500);
    expect(project.has('scripts/new.gd')).toBe(false);
    // Tried again and again, said once.
    expect(session.count('Update failed')).toBe(1);

    project.write('tsconfig.json', config);
    await session.until(contains('scripts/a.gd', 'saved'));
    await session.until(contains('scripts/new.gd', 'class_name New'));
    await session.until(() => !project.has('scripts/b.gd'));
  });

  it('tries again by itself when no event comes for the repair', async () => {
    project = new TestProject();
    project.write('src/a.ts', script('A'));
    session = await WatchSession.start(project);
    const manifest = `scripts/${OUTPUT_MANIFEST}`;
    const good = project.read(manifest);
    project.write(manifest, good.replace('manifest 2', 'manifest 99'));
    project.write('src/a.ts', script('A', 'saved'));
    await session.until(() => session!.has('newer version of tstogd'));
    project.write(manifest, good);
    await session.until(contains('scripts/a.gd', 'saved'));
  });

  it('starts with a broken tsconfig.json and goes on from there', async () => {
    project = new TestProject();
    const config = project.read('tsconfig.json');
    project.write('tsconfig.json', '{');
    project.write('src/a.ts', script('A'));
    session = await WatchSession.start(project);
    expect(session.has('Update failed')).toBe(true);
    project.write('tsconfig.json', config);
    await session.until(contains('scripts/a.gd', 'class_name A'));
  });
});

describe('watch: the compiler process', () => {
  it('is replaced when it dies between two saves', async () => {
    project = new TestProject();
    project.write('src/a.ts', script('A'));
    project.write('src/b.ts', script('B'));
    session = await WatchSession.start(project);
    for (const value of ['one', 'two']) {
      killNow(compilerPid());
      project.write('src/a.ts', script('A', value));
      await session.until(contains('scripts/a.gd', value));
    }
    expect(session.has('error')).toBe(false);
    await session.stop();
    session = undefined;
  });

  it('is replaced when it dies during an update', async () => {
    project = new TestProject();
    for (let i = 0; i < 20; i++) {
      project.write(`src/a${i}.ts`, script(`A${i}`));
    }
    session = await WatchSession.start(project);
    // Right before the third question of the update.
    const { transport } = (
      ts.getTypeScript() as unknown as {
        client: { transport: { requestSync(...args: string[]): string } };
      }
    ).client;
    const request = transport.requestSync;
    let left = 3;
    const pid = compilerPid();
    transport.requestSync = (...args) => {
      if (--left === 0) killNow(pid);
      return request(...args);
    };
    for (let i = 0; i < 20; i++) {
      project.write(`src/a${i}.ts`, script(`A${i}`, 'saved'));
    }
    for (let i = 0; i < 20; i++) {
      await session.until(contains(`scripts/a${i}.gd`, 'saved'));
    }
    expect(left).toBeLessThanOrEqual(0);
    expect(session.has('crashed')).toBe(false);
  });
});

describe('watch: changed settings', () => {
  it('converts everything again after a change of tsconfig.json or its base', async () => {
    project = new TestProject();
    const config = JSON.parse(project.read('tsconfig.json'));
    project.write(
      'config/base.json',
      JSON.stringify({ compilerOptions: { strict: true } }),
    );
    delete config.compilerOptions.strict;
    config.extends = './config/base.json';
    project.write('tsconfig.json', JSON.stringify(config));
    // Without strict null checks the type is `Node`, which GDScript can say.
    project.write(
      'src/a.ts',
      'export class A extends Node {\n  get_it() { return this as Node | null; }\n}\n',
    );
    session = await WatchSession.start(project);
    const strict = project.read('scripts/a.gd');

    const now = async (): Promise<string> => {
      const clean = new TestProject();
      try {
        for (const name of ['src/a.ts', 'tsconfig.json', 'config/base.json']) {
          clean.write(name, project.read(name));
        }
        await clean.cli('convert', '--no-check');
        return clean.read('scripts/a.gd');
      } finally {
        clean.dispose();
      }
    };
    project.write(
      'config/base.json',
      JSON.stringify({ compilerOptions: { strict: false } }),
    );
    await session.until(() => session!.has('base.json changed'));
    const loose = await now();
    await session.until(() => project.read('scripts/a.gd') === loose);

    config.compilerOptions.strict = true;
    project.write('tsconfig.json', JSON.stringify(config));
    await session.until(() => session!.has('tsconfig.json changed'));
    await session.until(() => project.read('scripts/a.gd') === strict);
  });

  it('says that tstogd.json needs a restart', async () => {
    project = new TestProject();
    project.write('src/a.ts', script('A'));
    session = await WatchSession.start(project);
    const config = project.read('tstogd.json');
    project.write('tstogd.json', config); // saved, not changed
    await Bun.sleep(300);
    expect(session.has('tstogd.json')).toBe(false);
    project.write('tstogd.json', config.replace('"scripts"', '"out"'));
    await session.until(() =>
      session!.has('warning tstogd.json: tstogd.json changed. Stop watch'),
    );
  });
});

describe('watch: stopping', () => {
  it('does not wait for a Godot that hangs', async () => {
    project = new TestProject();
    project.write(
      'scripts/h.gd',
      'extends Node\nstatic var q = loop()\nstatic func loop():\n\twhile true:\n\t\tOS.delay_msec(20)\n\treturn 1\n',
    );
    project.write('src/a.ts', script('A'));
    // The generated script loads it, which runs the initialiser.
    const code = 'extends Node\nvar h = preload("res://scripts/h.gd")\n';
    project.write('scripts/a.gd', code);
    project.write(
      `scripts/${OUTPUT_MANIFEST}`,
      `${JSON.stringify({ file: 'a.gd', source: '../src/a.ts', ts: '', gd: hashText(code) })}\n`,
    );
    project.write(
      'src/a.ts',
      '// @ts-nocheck\nexport class A extends Node {\n  h = preload("res://scripts/h.gd");\n}\n',
    );
    const log = spyOn(console, 'log').mockImplementation(() => {});
    try {
      session = await WatchSession.start(project, {
        noCheck: false,
        godotPath: GODOT,
      });
      await Bun.sleep(3500);
      const start = performance.now();
      await session.stop();
      session = undefined;
      expect(performance.now() - start).toBeLessThan(5000);
      const lines = log.mock.calls.flat().join('\n');
      expect(lines).not.toContain('No issues found');
    } finally {
      log.mockRestore();
    }
  });
});
