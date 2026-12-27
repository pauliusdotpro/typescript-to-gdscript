/**
 * Runs `suite.cjs` in a real VS Code, together with Microsoft's TypeScript 7
 * extension. VS Code, its settings and its extensions are in a folder of their
 * own, so nothing of the user's is read or changed. Opens a window.
 *
 * Build both first: `bun run build` here and at the root of the repository.
 */
import {
  downloadAndUnzipVSCode,
  runTests,
  runVSCodeCommand,
} from '@vscode/test-electron';
import {
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const EXTENSION = resolve(import.meta.dirname, '../..');
const REPOSITORY = resolve(EXTENSION, '../..');
const cachePath =
  process.env.TSTOGD_VSCODE_DIR ?? join(tmpdir(), 'tstogd-vscode-test');

const profile = mkdtempSync(join(tmpdir(), 'tstogd-vsc-'));
const project = join(profile, 'project');
const link = join(project, 'node_modules', 'typescript-to-gdscript');
const isolated = [
  `--user-data-dir=${join(profile, 'user')}`,
  `--extensions-dir=${join(profile, 'extensions')}`,
];
const write = (file, content) => {
  mkdirSync(dirname(join(profile, file)), { recursive: true });
  writeFileSync(
    join(profile, file),
    typeof content === 'string' ? content : JSON.stringify(content),
  );
};

try {
  write('user/User/settings.json', {
    'js/ts.experimental.useTsgo': true,
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'extensions.autoUpdate': false,
    'workbench.startupEditor': 'none',
  });
  write('project/project.godot', 'config_version=5\n');
  write('project/tstogd.json', { tsDir: 'src', gdDir: 'scripts' });
  write('project/tsconfig.json', {
    compilerOptions: {
      target: 'esnext',
      module: 'esnext',
      moduleResolution: 'bundler',
      noLib: true,
      strict: true,
      noEmit: true,
      types: [],
    },
    include: ['node_modules/typescript-to-gdscript/typings', 'src', 'other'],
  });
  const script = [
    'export namespace Foo {',
    '  export enum State { IDLE }',
    '}',
    'export class Foo extends Node {',
    '  item: { id: String; size?: int } = { id: "a" };',
    '  wrong: int = "text";',
    '  other = this.get_children() ? 1 : 0;',
    '  constructor() { this.wrong = 1; }',
    '  run() { this.no_such_method(); }',
    '}',
    '',
  ].join('\n');
  write('project/src/foo.ts', script);
  write('project/other/foo.ts', script);
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(REPOSITORY, link, 'junction');
  // As after a `tstogd convert` in the project.
  const key = project.replace(/\\/g, '/');
  const isCaseless = ['win32', 'darwin'].includes(process.platform);
  write('settings/trusted-projects.json', {
    [isCaseless ? key.toLowerCase() : key]: { godotPath: 'godot' },
  });

  const vscodeExecutablePath = await downloadAndUnzipVSCode({ cachePath });
  await runVSCodeCommand(
    ['--install-extension', 'TypeScriptTeam.native-preview', ...isolated],
    { cachePath },
  );
  await runTests({
    vscodeExecutablePath,
    extensionDevelopmentPath: EXTENSION,
    extensionTestsPath: join(import.meta.dirname, 'suite.cjs'),
    extensionTestsEnv: { TSTOGD_CONFIG_DIR: join(profile, 'settings') },
    launchArgs: [
      project,
      // Open from the start, so TypeScript asks before the filter is there.
      join(project, 'src', 'foo.ts'),
      ...isolated,
      '--disable-workspace-trust',
      '--disable-gpu',
      '--skip-welcome',
      '--skip-release-notes',
    ],
  });
} catch (error) {
  const logs = join(profile, 'user', 'logs');
  for (const name of globSync('**/*tstogd*.log', { cwd: logs })) {
    console.error(`--- ${name}\n${readFileSync(join(logs, name), 'utf-8')}`);
  }
  throw error;
} finally {
  // First, so that nothing below follows it into the repository.
  unlinkSync(link);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10 });
}
