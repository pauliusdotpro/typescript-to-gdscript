import { dirname } from 'node:path';
import * as vscode from 'vscode';
import {
  LanguageClient,
  RevealOutputChannelOn,
  type Executable,
} from 'vscode-languageclient/node';
import {
  findInstallation,
  globFor,
  readInstallation,
  type Installation,
} from './installation.ts';
import type { Noise } from './noise.ts';

interface Server {
  client: LanguageClient;
  selector: { scheme: string; language: string; pattern: string }[];
  started: Promise<void>;
}

/** One language server for each tstogd that a project in here has installed. */
export class Servers {
  private servers: Server[] = [];
  private readonly output: vscode.LogOutputChannel;
  /** Starts and stops run one after the other. */
  private queue: Promise<void> = Promise.resolve();

  constructor(output: vscode.LogOutputChannel) {
    this.output = output;
  }

  restart(): Promise<void> {
    return this.enqueue(async () => {
      await this.stopAll();
      const projects = await vscode.workspace.findFiles(
        '**/tstogd.json',
        '**/node_modules/**',
      );
      const folders = new Map<string, string[]>();
      const installations = new Map<string, Installation>();
      for (const { fsPath } of projects) {
        const dir = dirname(fsPath);
        const installation = this.installationFor(dir);
        if (!installation) continue;
        const { packageDir } = installation;
        installations.set(packageDir, installation);
        folders.set(packageDir, [...(folders.get(packageDir) ?? []), dir]);
      }
      for (const [packageDir, dirs] of folders) {
        this.start(installations.get(packageDir)!, dirs);
      }
      await Promise.all(this.servers.map((server) => server.started));
    });
  }

  dispose(): Promise<void> {
    return this.enqueue(() => this.stopAll());
  }

  /** Which errors of TypeScript in a file mean nothing. */
  async noise(uri: string): Promise<readonly Noise[]> {
    await this.queue;
    const document = vscode.workspace.textDocuments.find(
      (d) => d.uri.toString() === uri,
    );
    const server =
      document &&
      this.servers.find((s) => vscode.languages.match(s.selector, document));
    if (!server?.client.isRunning()) return [];
    return server.client.sendRequest('tstogd/typescriptNoise', {
      textDocument: { uri },
    });
  }

  private installationFor(dir: string): Installation | undefined {
    const config = vscode.workspace.getConfiguration('tstogd');
    const path = config.get<string>('path');
    const found = path ? readInstallation(path) : findInstallation(dir);
    if (!found) {
      this.output.warn(
        `No typescript-to-gdscript for ${dir}. Install it: npm install --save-dev typescript-to-gdscript`,
      );
    } else if (!found.cli) {
      void vscode.window.showWarningMessage(
        `typescript-to-gdscript ${found.version} in ${dir} has no language server. Update it to see its errors here.`,
      );
      return undefined;
    }
    return found;
  }

  private start({ cli, version }: Installation, dirs: string[]): void {
    this.output.info(`Starting ${cli} (${version}) for ${dirs.join(', ')}`);
    const config = vscode.workspace.getConfiguration('tstogd');
    const godot = { project: [], on: ['--godot'], off: ['--no-godot'] }[
      config.get<'project' | 'on' | 'off'>('godotErrors', 'project')
    ];
    const node = config.get<string>('node');
    const executable: Executable = {
      command: node || process.execPath,
      args: [cli!, 'lsp', ...(godot ?? [])],
      options: {
        cwd: dirs[0],
        // VS Code's own executable is Node.js with this.
        env: node ? process.env : { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      },
    };
    const selector = dirs.map((dir) => ({
      scheme: 'file',
      language: 'typescript',
      pattern: globFor(dir),
    }));
    const client = new LanguageClient('tstogd', 'tstogd', executable, {
      documentSelector: selector,
      outputChannel: this.output,
      revealOutputChannelOn: RevealOutputChannelOn.Never,
      diagnosticCollectionName: 'tstogd',
    });
    const started = client.start().catch((error: unknown) => {
      this.output.error(`${cli} did not start: ${String(error)}`);
    });
    this.servers.push({ client, selector, started });
  }

  private async stopAll(): Promise<void> {
    const servers = this.servers;
    this.servers = [];
    await Promise.all(
      servers.map(async ({ client, started }) => {
        await started;
        await client.dispose().catch(() => {}); // it never ran, or crashed
      }),
    );
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task);
    this.queue = run.catch((error: unknown) => {
      this.output.error(String(error));
    });
    return this.queue;
  }
}
