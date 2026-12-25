import { spawn, type ChildProcess } from 'child_process';
import { join, relative } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { trustProject } from '../../src/config/trusted-projects.ts';
import type { Diagnostic, TextChange } from '../../src/lsp/protocol.ts';
import { CLI, TestProject } from '../output/test-project.ts';

interface Message {
  id?: number | string;
  method?: string;
  params?: any;
  result?: any;
  error?: { code: number; message: string };
}

interface EditorOptions {
  /** Arguments after `tstogd lsp`. */
  args?: string[];
  env?: Record<string, string | undefined>;
  /** Ask for diagnostics instead of being sent them. */
  pulls?: boolean;
  /** Tell the server about files that change on disk. */
  watches?: boolean;
  processId?: number;
  cwd?: string;
}

/** The URI VS Code sends: a lower case drive letter and an encoded colon. */
export function uriOf(path: string): string {
  return pathToFileURL(path).href.replace(
    /^file:\/\/\/([a-z]):/i,
    (_, drive: string) => `file:///${drive.toLowerCase()}%3A`,
  );
}

/**
 * An editor with `tstogd lsp` running under Node, as users have it. It does
 * its own framing, so a mistake in the server's doesn't cancel out.
 */
export class Editor {
  readonly server: ChildProcess;
  /** What the server wrote besides the protocol's messages. */
  stderr = '';
  readonly messages: Message[] = [];
  /** Every `publishDiagnostics`, by file name. */
  readonly published = new Map<string, Diagnostic[][]>();
  readonly exited: Promise<number | null>;
  private readonly project: TestProject;
  private readonly answers = new Map<number, (message: Message) => void>();
  private readonly versions = new Map<string, number>();
  private buffer = Buffer.alloc(0);
  private nextId = 1;
  private listeners = new Set<() => void>();

  private constructor(project: TestProject, options: EditorOptions) {
    this.project = project;
    this.server = spawn(
      'node',
      [CLI, 'lsp', '--stdio', ...(options.args ?? [])],
      {
        cwd: options.cwd ?? project.dir,
        env: { ...process.env, ...options.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    this.server.stderr!.on('data', (chunk) => (this.stderr += chunk));
    this.server.stdin!.on('error', () => {}); // killed on purpose
    this.server.stdout!.on('data', (chunk: Buffer) => this.receive(chunk));
    this.exited = new Promise((done) =>
      this.server.once('close', (code) => done(code)),
    );
  }

  static async start(
    project: TestProject,
    options: EditorOptions = {},
  ): Promise<Editor> {
    const editor = new Editor(project, options);
    await editor.request('initialize', {
      processId: options.processId ?? process.pid,
      rootUri: uriOf(project.dir),
      capabilities: {
        textDocument: options.pulls ? { diagnostic: {} } : {},
        workspace: {
          diagnostics: { refreshSupport: options.pulls === true },
          didChangeWatchedFiles: {
            dynamicRegistration: options.watches !== false,
          },
        },
      },
    });
    editor.notify('initialized', {});
    return editor;
  }

  // ── Protocol ────────────────────────────────────────────────

  send(message: Message): void {
    this.write(JSON.stringify({ jsonrpc: '2.0', ...message }));
  }

  write(body: string): void {
    const length = Buffer.byteLength(body);
    this.server.stdin!.write(`Content-Length: ${length}\r\n\r\n${body}`);
  }

  notify(method: string, params?: unknown): void {
    this.send({ method, params });
  }

  async request(method: string, params?: unknown): Promise<any> {
    const { answer } = this.startRequest(method, params);
    const { result, error } = await answer;
    if (error) throw new Error(`${error.code} ${error.message}`);
    return result;
  }

  startRequest(
    method: string,
    params?: unknown,
  ): { id: number; answer: Promise<Message> } {
    const id = this.nextId++;
    const answer = new Promise<Message>((done) => this.answers.set(id, done));
    this.send({ id, method, params });
    return { id, answer };
  }

  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const match = /^Content-Length: (\d+)\r\n\r\n/.exec(
        this.buffer.toString('latin1', 0, 60),
      );
      if (!match) {
        if (this.buffer.length < 60) return;
        throw new Error(`Not the protocol: ${this.buffer.toString()}`);
      }
      const end = match[0].length + Number(match[1]);
      if (this.buffer.length < end) return;
      const body = this.buffer.toString('utf-8', match[0].length, end);
      this.buffer = this.buffer.subarray(end);
      this.handle(JSON.parse(body));
    }
  }

  private handle(message: Message): void {
    this.messages.push(message);
    const { id, method, params } = message;
    if (method === undefined) {
      this.answers.get(id as number)?.(message);
    } else if (id !== undefined) {
      this.send({ id, result: null });
    } else if (method === 'textDocument/publishDiagnostics') {
      const path = fileURLToPath(params.uri).replace(/^[a-z]:/, (drive) =>
        drive.toUpperCase(),
      );
      const name = relative(this.project.dir, path).replace(/\\/g, '/');
      const all = this.published.get(name) ?? [];
      this.published.set(name, [...all, params.diagnostics]);
    }
    for (const listener of this.listeners) listener();
  }

  /** Until `get` has a value. It is asked again after each message. */
  async until<T>(
    get: () => T | undefined | false,
    timeoutMs = 20_000,
  ): Promise<T> {
    const known = get();
    if (known !== undefined && known !== false) return known;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        this.listeners.delete(listener);
        const seen = JSON.stringify(this.messages.slice(-10), null, 1);
        fail(new Error(`Not within ${timeoutMs} ms.\n${this.stderr}\n${seen}`));
      }, timeoutMs);
      const listener = (): void => {
        const value = get();
        if (value === undefined || value === false) return;
        clearTimeout(timer);
        this.listeners.delete(listener);
        done(value);
      };
      this.listeners.add(listener);
    });
  }

  // ── Editing ─────────────────────────────────────────────────

  uri(name: string): string {
    return uriOf(this.project.path(name));
  }

  open(name: string, text = this.project.read(name)): void {
    this.versions.set(name, 1);
    this.notify('textDocument/didOpen', {
      textDocument: {
        uri: this.uri(name),
        languageId: 'typescript',
        version: 1,
        text,
      },
    });
  }

  /** Replace the whole text, or the parts `changes` has. */
  change(name: string, changes: string | TextChange[]): void {
    const version = this.versions.get(name)! + 1;
    this.versions.set(name, version);
    this.notify('textDocument/didChange', {
      textDocument: { uri: this.uri(name), version },
      contentChanges:
        typeof changes === 'string' ? [{ text: changes }] : changes,
    });
  }

  save(name: string, text: string): void {
    this.project.write(name, text);
    this.notify('textDocument/didSave', {
      textDocument: { uri: this.uri(name) },
    });
  }

  close(name: string): void {
    this.notify('textDocument/didClose', {
      textDocument: { uri: this.uri(name) },
    });
  }

  filesChanged(...names: string[]): void {
    this.notify('workspace/didChangeWatchedFiles', {
      changes: names.map((name) => ({ uri: this.uri(name), type: 2 })),
    });
  }

  async pull(name: string): Promise<Diagnostic[]> {
    const report = await this.request('textDocument/diagnostic', {
      textDocument: { uri: this.uri(name) },
    });
    return report.items;
  }

  /** The next diagnostics sent for the file, after what `action` does. */
  async after(name: string, action: () => void): Promise<Diagnostic[]> {
    const count = this.published.get(name)?.length ?? 0;
    action();
    return this.until(() => this.published.get(name)?.[count]);
  }

  /** Until the last diagnostics sent for the file are as `matches` wants. */
  shown(
    name: string,
    matches: (diagnostics: Diagnostic[]) => boolean,
  ): Promise<Diagnostic[]> {
    return this.until(() => {
      const last = this.published.get(name)?.at(-1);
      return last && matches(last) ? last : undefined;
    });
  }

  /** What the server told the user or its log. */
  logs(method: 'logMessage' | 'showMessage' = 'logMessage'): string {
    return this.messages
      .filter((m) => m.method === `window/${method}`)
      .map((m) => m.params.message)
      .join('\n');
  }

  /** Shut down as an editor does. */
  async quit(): Promise<number | null> {
    if (this.server.exitCode === null && this.server.signalCode === null) {
      await this.request('shutdown');
      this.notify('exit');
    }
    return this.exited;
  }
}

/** Settings of the user, with the project on their list if they ran the CLI. */
export function userSettings(
  project: TestProject,
  { trusted }: { trusted: boolean },
): Record<string, string> {
  const dir = join(project.dir, '.user-settings');
  const before = process.env.TSTOGD_CONFIG_DIR;
  process.env.TSTOGD_CONFIG_DIR = dir;
  try {
    const godotPath = process.env.GODOT_PATH ?? 'godot';
    if (trusted) trustProject({ rootDir: project.dir }, godotPath);
  } finally {
    if (before === undefined) delete process.env.TSTOGD_CONFIG_DIR;
    else process.env.TSTOGD_CONFIG_DIR = before;
  }
  return { TSTOGD_CONFIG_DIR: dir };
}
