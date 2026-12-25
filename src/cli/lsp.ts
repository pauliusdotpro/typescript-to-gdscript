import type { Command } from 'commander';
import { Writable } from 'stream';
import { LspServer } from '../lsp/server.ts';
import { isDebugEnabled } from './helpers.ts';

export function registerLspCommand(program: Command): void {
  program
    .command('lsp')
    .description(
      'Language server for editors, over standard input and output: converter and Godot errors while you type',
    )
    .option(
      '--typescript-errors',
      "Report TypeScript's own errors as well, for an editor without a TypeScript server",
    )
    .option('--godot', 'Report Godot errors even if disableGodotLint is set')
    .option('--no-godot', "Don't run Godot")
    // Editors add these by themselves.
    .option('--stdio', 'Use standard input and output (always the case)')
    .option('--clientProcessId <pid>', 'Ignored: the editor sends it as well')
    .action(async (opts) => {
      const server = new LspServer(process.stdin, takeStdout(), {
        typescriptErrors: opts.typescriptErrors,
        godot: opts.godot,
        debug: isDebugEnabled(),
      });
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
        process.on(signal, () => void server.close());
      }
      const code = await server.closed;
      process.exit(code);
    });
}

/**
 * Keep standard output for the protocol: anything else printed there, by
 * tstogd or a package it uses, would end the connection.
 */
function takeStdout(): Writable {
  const { stdout, stderr } = process;
  const write = stdout.write.bind(stdout);
  stdout.write = stderr.write.bind(stderr) as typeof stdout.write;
  stdout.on('error', () => {}); // the callback below gets it, too
  return new Writable({
    write: (chunk: Buffer, _encoding, done) => void write(chunk, done),
  });
}
