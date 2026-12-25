import { describe, it, expect } from 'bun:test';
import { spawn } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { withAgentInstructions } from '../../src/cli/init.js';
import { resolveConfig } from '../../src/config/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Runs `tstogd init` in `cwd`, giving the next answer at each prompt. */
function runInit(
  cwd: string,
  answers: string[],
  onOutput?: (text: string) => void,
): Promise<number | null> {
  const child = spawn('node', [join(ROOT, 'src', 'cli', 'index.ts'), 'init'], {
    cwd,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const left = [...answers];
  let shown = '';
  child.stdout.on('data', (chunk: Buffer) => {
    shown += chunk.toString();
    onOutput?.(chunk.toString());
    if (!/(\)|\]): $/.test(shown)) return;
    shown = '';
    child.stdin.write(`${left.shift() ?? ''}\n`);
  });
  return new Promise((done) => child.on('close', done));
}

describe('tstogd init: tstogd.json', () => {
  // A missing `gdDir` means `scripts`, not "the same as tsDir".
  it.each(['src', 'scripts'])(
    'keeps %s for both TypeScript and GDScript',
    async (folder) => {
      const dir = mkdtempSync(join(tmpdir(), 'tstogd-init-'));
      try {
        // Steps whose file is already there ask nothing.
        writeFileSync(join(dir, 'tsconfig.json'), '{}');
        writeFileSync(join(dir, '.gitignore'), 'node_modules/\n');
        writeFileSync(join(dir, 'AGENTS.md'), withAgentInstructions('')!);
        expect(await runInit(dir, [folder, folder, 'types'])).toBe(0);

        const config = resolveConfig({ configDir: dir });
        expect(config.tsDir).toBe(join(dir, folder));
        expect(config.gdDir).toBe(join(dir, folder));
        expect(config.typingsDir).toBe(join(dir, 'types'));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    30000,
  );
});

describe('tstogd init: an output folder with scripts in it', () => {
  it.each([
    ['the default', '', 'scripts already has 2 .gd file(s)'],
    ['another one', 'game', 'game already has 1 .gd file(s)'],
  ])('says so for %s', async (_, answer, expected) => {
    const dir = mkdtempSync(join(tmpdir(), 'tstogd-init-'));
    try {
      writeFileSync(join(dir, 'tsconfig.json'), '{}');
      writeFileSync(join(dir, '.gitignore'), 'node_modules/\n');
      writeFileSync(join(dir, 'AGENTS.md'), withAgentInstructions('')!);
      for (const name of ['scripts/a.gd', 'scripts/sub/b.gd', 'game/c.gd']) {
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), 'extends Node\n');
      }
      let output = '';
      const answers = ['src', answer, 'types'];
      expect(await runInit(dir, answers, (text) => (output += text))).toBe(0);
      // Before the question for the default, since Enter accepts it.
      expect(output.indexOf('scripts already has')).toBeLessThan(
        output.indexOf('GDScript output directory'),
      );
      expect(output).toContain(expected);
      expect(existsSync(join(dir, 'scripts/a.gd'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('tstogd init: AGENTS.md', () => {
  it('creates the section when there is no file', () => {
    const content = withAgentInstructions('');
    expect(content).toMatch(/^## tstogd/);
    expect(content).toMatch(/[^\n]\n$/);
  });

  it('appends the section and keeps what is there', () => {
    const content = withAgentInstructions('# My game\n\nUse tabs.\n\n');
    expect(content).toMatch(/^# My game\n\nUse tabs\.\n\n## tstogd/);
  });

  it('leaves a file that already points to SYNTAX.md alone', () => {
    const content = withAgentInstructions('# My game\n');
    expect(withAgentInstructions(content!)).toBeNull();
  });

  // Layouts differ, and tstogd.json can change after init.
  it('names no project folder', () => {
    expect(withAgentInstructions('')).not.toMatch(/src\/|scripts\/|_typings/);
  });

  it('points to a file the package ships', () => {
    const path = /node_modules\/typescript-to-gdscript\/([\w.]+)/.exec(
      withAgentInstructions('')!,
    )![1];
    expect(existsSync(join(ROOT, path))).toBe(true);
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'));
    expect(pkg.files).toContain(path);
  });
});
