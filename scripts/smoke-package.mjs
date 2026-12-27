/**
 * Installs the packed npm package into an empty project, as a user would, and
 * runs it. The test suite runs on Bun and on the sources; this covers what it
 * can't: `dist/`, the published file list, the native parsers and TypeScript's
 * compiler process, on the Node that runs this script.
 *
 * Usage: node scripts/smoke-package.mjs [typescript version] [npm|bun|pnpm]
 *
 * The version is of the project's own TypeScript, which tstogd must not use.
 * None by default.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { name } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'));
const [typescript = 'none', installer = 'npm'] = process.argv.slice(2);

const dir = mkdtempSync(join(tmpdir(), 'tstogd-smoke-'));
// Not the user's own list of projects.
process.env.TSTOGD_CONFIG_DIR = join(dir, 'config');
const run = (command, args, cwd = dir) => {
  console.log(`> ${command} ${args.join(' ')}`);
  return execFileSync(command, args, { cwd, encoding: 'utf-8' });
};
/** The output of a command that has to exit with 1. */
const runFailing = (command, args, cwd) => {
  try {
    run(command, args, cwd);
  } catch (error) {
    if (error.status === 1) return `${error.stdout}${error.stderr}`;
    throw error;
  }
  throw new Error(`Expected this to fail: ${args.join(' ')}`);
};
const expectIncludes = (text, part) => {
  if (!text.includes(part)) {
    throw new Error(`Expected ${JSON.stringify(part)} in:\n${text}`);
  }
};
/** What `tstogd lsp` says about `text` in an editor that then shuts it down. */
const askLanguageServer = async (cli, file, text) => {
  console.log('> tstogd lsp');
  const server = spawn(process.execPath, [cli, 'lsp'], {
    cwd: dirname(file),
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const send = (message) => {
    const body = JSON.stringify({ jsonrpc: '2.0', ...message });
    const length = Buffer.byteLength(body);
    server.stdin.write(`Content-Length: ${length}\r\n\r\n${body}`);
  };
  let output = '';
  const until = async (part) => {
    const deadline = Date.now() + 30_000;
    while (!output.includes(part)) {
      if (Date.now() > deadline || server.exitCode !== null) {
        server.kill();
        throw new Error(`No ${part} in: ${output}`);
      }
      await new Promise((done) => setTimeout(done, 20));
    }
  };
  server.stdout.on('data', (chunk) => (output += chunk));
  const ended = new Promise((done) => server.on('close', done));
  send({ id: 1, method: 'initialize', params: { capabilities: {} } });
  await until('"id":1');
  send({ method: 'initialized', params: {} });
  const uri = pathToFileURL(file).href;
  send({
    method: 'textDocument/didOpen',
    params: { textDocument: { uri, version: 1, text } },
  });
  await until('publishDiagnostics');
  send({ id: 2, method: 'shutdown' });
  await until('"id":2');
  send({ method: 'exit' });
  const code = await ended;
  if (code !== 0) throw new Error(`tstogd lsp ended with ${code}`);
  return output;
};

try {
  run(
    'bun',
    ['pm', 'pack', '--ignore-scripts', '--filename', join(dir, 'package.tgz')],
    ROOT,
  );

  const project = join(dir, 'project');
  mkdirSync(join(project, 'src'), { recursive: true });
  const write = (file, content) => writeFileSync(join(project, file), content);
  write('package.json', '{ "private": true }');
  write('project.godot', 'config_version=5\n');
  const config = { tsDir: 'src', gdDir: 'scripts' };
  write('tstogd.json', JSON.stringify({ ...config, godotPath: './no-godot' }));
  write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        target: 'esnext',
        module: 'esnext',
        moduleResolution: 'bundler',
        noLib: true,
        strict: true,
        noEmit: true,
        types: [],
      },
      include: [
        `node_modules/${name}/typings`,
        'src/**/*.ts',
        'types/**/*.d.ts',
      ],
    }),
  );
  write(
    'src/player.ts',
    'export class Player extends Node2D {\n  speed: int = 5;\n}\n',
  );
  const packages = ['../package.tgz'];
  if (typescript !== 'none') packages.push(`typescript@${typescript}`);
  const add = {
    npm: 'npm install --no-audit --no-fund',
    bun: 'bun add',
    pnpm: 'pnpm add',
  }[installer];
  // `npm` is a .cmd file on Windows, which only a shell can start.
  execFileSync(`${add} ${packages.join(' ')}`, {
    cwd: project,
    shell: true,
    stdio: 'inherit',
  });

  const cli = join(project, 'node_modules', name, 'dist', 'cli', 'index.js');
  // Without Godot nothing has checked the scripts, so `convert` fails.
  expectIncludes(
    runFailing(process.execPath, [cli, 'convert'], project),
    '[GD:error]',
  );
  // The other steps don't need Godot, and CI doesn't install it for them.
  write('tstogd.json', JSON.stringify({ ...config, disableGodotLint: true }));
  run(process.execPath, [cli, 'convert'], project);
  const gd = readFileSync(join(project, 'scripts', 'player.gd'), 'utf-8');
  expectIncludes(gd, 'var speed: int = 5');
  expectIncludes(
    readFileSync(join(project, 'scripts', '.tstogd-manifest'), 'utf-8'),
    'player',
  );
  expectIncludes(
    run(
      process.execPath,
      [cli, 'map-trace', '--text', 'at: res://scripts/player.gd:4'],
      project,
    ),
    'src/player.ts:2',
  );

  expectIncludes(
    await askLanguageServer(
      cli,
      join(project, 'src', 'player.ts'),
      'export class Player extends Node2D {\n  speed = this.get_children() ? 1 : 2;\n}\n',
    ),
    'always true',
  );

  // Through the native GDScript parser and back.
  write(
    'scripts/enemy.gd',
    'class_name Enemy\nextends Node2D\n\nvar hp := 3\n',
  );
  run(
    process.execPath,
    [cli, 'initial-convert-gd-to-ts', 'scripts/enemy.gd'],
    project,
  );
  expectIncludes(
    readFileSync(join(project, 'src', 'enemy.ts'), 'utf-8'),
    'class Enemy extends Node2D',
  );
  // `convert` replaces a script it did not generate only when told to.
  expectIncludes(
    runFailing(process.execPath, [cli, 'convert'], project),
    '--take-ownership',
  );
  run(process.execPath, [cli, 'convert', '--take-ownership'], project);
  expectIncludes(
    readFileSync(join(project, 'scripts', 'enemy.gd'), 'utf-8'),
    'var hp: int = 3',
  );

  const requireFromCli = createRequire(realpathSync(cli));
  const { version } = requireFromCli('typescript');
  if (!version.startsWith('7.')) {
    throw new Error(`tstogd runs on TypeScript ${version}`);
  }

  // The native compiler is an optional dependency, which some installs lack.
  const native = `node_modules/@typescript/typescript-${process.platform}-${process.arch}`;
  let folder = dirname(requireFromCli.resolve('typescript/package.json'));
  for (; folder !== dirname(folder); folder = dirname(folder)) {
    const copy = join(folder, native);
    if (existsSync(copy)) renameSync(copy, `${copy}-gone`);
  }
  expectIncludes(
    runFailing(process.execPath, [cli, 'convert'], project),
    'npm install --include=optional',
  );
  console.log(
    `OK on Node ${process.version}, TypeScript ${version}; ` +
      `the project has ${typescript}, installed with ${installer}`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
