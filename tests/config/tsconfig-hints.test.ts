import { afterEach, describe, expect, it } from 'bun:test';
import { TestProject } from '../output/test-project.ts';
import { WatchSession } from '../watcher/watch-session.ts';

let project: TestProject;
let session: WatchSession | undefined;
afterEach(async () => {
  await session?.stop();
  session = undefined;
  project?.dispose();
});

function setOptions(options: Record<string, unknown>): void {
  const config = JSON.parse(project.read('tsconfig.json'));
  Object.assign(config.compilerOptions, options);
  project.write('tsconfig.json', JSON.stringify(config));
}

/** The declared type is in the `.gd` only if the import was found. */
const user = (from: string) =>
  `import { B } from '${from}';\nexport class A extends Node {\n  b: B | null = null;\n}\n`;
const FOUND = 'var b: B = null';

describe('baseUrl in tsconfig.json', () => {
  const cases: [string, Record<string, unknown>, string, string][] = [
    ['alone', { baseUrl: './src' }, 'lib/b', '"paths": {"*": ["./src/*"]}'],
    [
      'with paths relative to it',
      { baseUrl: './src', paths: { '@/*': ['*'] } },
      '@/lib/b',
      '"paths": {"@/*": ["./src/*"], "*": ["./src/*"]}',
    ],
    [
      'with paths and a name for neither',
      { baseUrl: '.', paths: { '@/*': ['none/*'] } },
      'src/lib/b',
      '"paths": {"@/*": ["./none/*"], "*": ["./*"]}',
    ],
    [
      'with a rule for every name',
      { baseUrl: './src', paths: { '*': ['lib/*', '*'] } },
      'b',
      '"paths": {"*": ["./src/lib/*", "./src/*"]}',
    ],
  ];
  it.each(cases)('counts %s', async (_, options, from, replacement) => {
    project = new TestProject();
    project.write('src/lib/b.ts', 'export class B extends RefCounted {}');
    project.write('src/a.ts', user(from));
    setOptions(options);
    const { stdout, stderr, exitCode } = await project.cli('convert');
    expect(stdout + stderr).not.toContain('TS2307');
    expect(exitCode).toBe(0);
    const gd = project.read('scripts/a.gd');
    expect(gd).toContain(FOUND);
    expect(stderr).toContain(`The same without it: ${replacement}`);
    expect(stderr).not.toContain('TS5');

    // What it says is right.
    setOptions({ baseUrl: undefined, ...JSON.parse(`{${replacement}}`) });
    project.delete('scripts');
    const after = await project.cli('convert');
    expect(after.exitCode).toBe(0);
    expect(after.stderr).toBe('');
    expect(project.read('scripts/a.gd')).toBe(gd);
  });

  it('leaves a name of an entry in paths to that', async () => {
    project = new TestProject();
    project.write('src/@/b.ts', 'export class B extends RefCounted {}');
    project.write('src/a.ts', user('@/b'));
    setOptions({ baseUrl: './src', paths: { '@/*': ['none/*'] } });
    const { stderr } = await project.cli('convert');
    expect(stderr).toContain('TS2307');
  });
});

describe('options TypeScript 7 does not have', () => {
  it('are named by convert, also without the check, and by watch', async () => {
    project = new TestProject();
    project.write('src/a.ts', 'export class A extends Node {}');
    setOptions({ target: 'es5', moduleResolution: 'node' });
    for (const args of [['convert'], ['convert', '--no-check']]) {
      const { stderr, exitCode } = await project.cli(...args);
      expect(stderr).toContain('tsconfig.json: TS5108: Option');
      expect(stderr).toContain('target=ES5');
      expect(stderr).toMatch(
        /moduleResolution=node10.* Use "bundler" instead\./,
      );
      expect(exitCode).toBe(0);
    }

    session = await WatchSession.start(project);
    expect(session.count('TS5108')).toBe(2);
    project.write('src/a.ts', 'export class A extends Node2D {}');
    await session.until(() => project.read('scripts/a.gd').includes('Node2D'));
    expect(session.count('TS5108')).toBe(2);
    setOptions({ target: 'es2099', moduleResolution: 'bundler' });
    await session.until(() => session!.count('TS6046') === 1);
    expect(session.count('TS5108')).toBe(2);
  });
});
