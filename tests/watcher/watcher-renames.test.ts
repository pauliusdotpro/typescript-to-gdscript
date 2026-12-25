import { afterEach, describe, expect, it } from 'bun:test';
import { renameSync } from 'fs';
import { FOLDS_CASE } from '../../src/utils/path-key.ts';
import { script, TestProject } from '../output/test-project.ts';
import { WatchSession } from './watch-session.ts';

let project: TestProject;
let session: WatchSession | undefined;

afterEach(async () => {
  await session?.stop();
  session = undefined;
  project?.dispose();
});

const scene =
  '[gd_scene format=3]\n[ext_resource type="Script" uid="uid://a" path="res://scripts/a.gd" id="1"]\n' +
  '[ext_resource type="Script" uid="uid://b" path="res://scripts/b.gd" id="2"]\n';

/** `a` and `b` in a running `watch`, both with a UID and used by a scene. */
async function watchTwo(): Promise<void> {
  project = new TestProject();
  project.write('src/a.ts', script('A'));
  project.write('src/b.ts', script('B'));
  project.write('main.tscn', scene);
  session = await WatchSession.start(project);
  project.write('scripts/a.gd.uid', 'uid://a\n');
  project.write('scripts/b.gd.uid', 'uid://b\n');
}

const rename = (from: string, to: string): void =>
  renameSync(project.path(from), project.path(to));
const paths = (): string[] =>
  [...project.read('main.tscn').matchAll(/scripts\/(.*)\.gd/g)].map(
    (m) => m[1],
  );

describe('watch: renamed scripts', () => {
  it('reports no missing file on the way', async () => {
    await watchTwo();
    rename('src/a.ts', 'src/c.ts');
    await session!.until(() => project.has('scripts/c.gd'));
    project.delete('src/b.ts');
    await session!.until(() => !project.has('scripts/b.gd'));
    expect(session!.messages.filter((m) => m.startsWith('error'))).toEqual([
      // The scene still has it.
      expect.stringMatching(/main\.tscn: Still refers to the removed .*b\.gd/),
    ]);
    expect(session!.has('main.tscn now refers to res://scripts/c.gd')).toBe(
      true,
    );
  });

  it('follows two that swap', async () => {
    await watchTwo();
    rename('src/a.ts', 'src/t');
    rename('src/b.ts', 'src/a.ts');
    rename('src/t', 'src/b.ts');
    await session!.until(() => paths()[0] === 'b');
    expect(paths()).toEqual(['b', 'a']);
    await session!.until(() =>
      project.read('scripts/b.gd').includes('_name A'),
    );
    expect(project.read('scripts/a.gd')).toContain('class_name B');
    expect(project.read('scripts/b.gd.uid')).toBe('uid://a\n');
  });

  // Long enough apart that each step is an update of its own.
  it('follows two that swap in slow steps', async () => {
    await watchTwo();
    const steps = [
      ['src/a.ts', 'src/t'],
      ['src/b.ts', 'src/a.ts'],
      ['src/t', 'src/b.ts'],
    ];
    for (const [from, to] of steps) {
      rename(from, to);
      await Bun.sleep(200);
    }
    await session!.until(() => paths()[0] === 'b');
    expect(paths()).toEqual(['b', 'a']);
    expect(project.read('scripts/a.gd.uid')).toBe('uid://b\n');
    expect(project.read('scripts/b.gd.uid')).toBe('uid://a\n');
    expect(session!.has('Still refers')).toBe(false);
  });

  it('waits for the other half of a swap', async () => {
    await watchTwo();
    const [a, b] = ['a', 'b'].map((name) => project.read(`src/${name}.ts`));
    project.write('src/a.ts', b);
    await Bun.sleep(400);
    expect(project.read('scripts/a.gd')).toContain('class_name A');
    project.write('src/b.ts', a);
    await session!.until(() => paths()[0] === 'b');
    expect(paths()).toEqual(['b', 'a']);
    expect(project.read('scripts/a.gd.uid')).toBe('uid://b\n');
  });

  it('converts a file that only is a copy after all', async () => {
    await watchTwo();
    project.write('src/a.ts', project.read('src/b.ts'));
    await session!.until(() =>
      project.read('scripts/a.gd').includes('class_name B'),
    );
    expect(paths()).toEqual(['a', 'b']);
  });

  it('holds back what would replace a script that has to stay', async () => {
    await watchTwo();
    const generated = project.read('scripts/a.gd');
    project.write('scripts/a.gd', `${generated}# mine\n`);
    rename('src/a.ts', 'src/t');
    rename('src/b.ts', 'src/a.ts');
    rename('src/t', 'src/b.ts');
    await session!.until(() => session!.has('src/a.ts: [error] Not converted'));
    // Neither the refresh of dependents nor a later save goes around it.
    project.write('src/other.ts', script('Other'));
    await session!.until(() => project.has('scripts/other.gd'));
    await Bun.sleep(300);
    expect(project.read('scripts/a.gd')).toBe(`${generated}# mine\n`);
    expect(project.read('scripts/b.gd')).toContain('class_name B');
    expect(session!.count('src/a.ts: [error] Not converted')).toBe(1);

    project.write('scripts/a.gd', generated);
    project.write('src/other.ts', script('Other', 2));
    await session!.until(() => paths()[0] === 'b');
    await session!.until(() =>
      project.read('scripts/a.gd').includes('class_name B'),
    );
  });

  it.if(FOLDS_CASE)(
    'follows a change of case, of folders as well',
    async () => {
      project = new TestProject();
      project.write('src/ui/Player.ts', script('Player'));
      project.write(
        'main.tscn',
        scene.replace('scripts/a.gd', 'scripts/ui/Player.gd'),
      );
      session = await WatchSession.start(project);
      rename('src/ui/Player.ts', 'src/ui/player.ts');
      await session.until(() => paths()[0] === 'ui/player');
      expect(project.files('scripts')).toContain('ui/player.gd');
      rename('src/ui', 'src/UI');
      await session.until(() => paths()[0] === 'UI/player');
      expect(project.files('scripts')).toContain('UI/player.gd');

      // chokidar doesn't report a name the file had before.
      rename('src/UI', 'src/ui');
      await session.until(() => paths()[0] === 'ui/player');
      rename('src/ui', 'src/UI');
      await session.until(() => paths()[0] === 'UI/player');

      project.write('src/UI/player.ts', script('Player', 'edited'));
      await session.until(() =>
        project.read('scripts/UI/player.gd').includes('edited'),
      );
      expect(project.files('src')).toEqual(['UI/player.ts']);
      project.delete('src/UI/player.ts');
      await session.until(() => !project.has('scripts/UI/player.gd'));
    },
  );
});
