import * as vscode from 'vscode';
import { Servers } from './servers.ts';
import { filterTypeScript } from './typescript.ts';

/** A package manager may still be writing the package. */
const INSTALL_MS = 3000;

let servers: Servers | undefined;

export async function activate(
  context: vscode.ExtensionContext,
): Promise<void> {
  const output = vscode.window.createOutputChannel('tstogd', { log: true });
  const running = new Servers(output);
  servers = running;

  let timer: NodeJS.Timeout | undefined;
  const restartSoon = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => void running.restart(), INSTALL_MS);
  };
  const projects = vscode.workspace.createFileSystemWatcher(
    '**/tstogd.json',
    false,
    true, // the server sees that itself
    false,
  );
  // tstogd was installed or updated: the server is a file of the package.
  const packages = vscode.workspace.createFileSystemWatcher(
    '**/{package-lock.json,bun.lock,pnpm-lock.yaml,yarn.lock}',
  );
  context.subscriptions.push(
    output,
    projects,
    projects.onDidCreate(restartSoon),
    projects.onDidDelete(restartSoon),
    packages,
    packages.onDidCreate(restartSoon),
    packages.onDidChange(restartSoon),
    { dispose: () => clearTimeout(timer) },
    vscode.commands.registerCommand('tstogd.restart', () => running.restart()),
    vscode.commands.registerCommand('tstogd.showLog', () => output.show()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => running.restart()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        ['godotErrors', 'path', 'node'].some((name) =>
          event.affectsConfiguration(`tstogd.${name}`),
        )
      ) {
        void running.restart();
      }
    }),
    // First, so TypeScript's first answer goes through it already.
    filterTypeScript((uri) => running.noise(uri), output),
  );
  await running.restart();
}

export async function deactivate(): Promise<void> {
  await servers?.dispose();
}
