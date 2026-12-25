/**
 * `tstogd lsp`: what the converter and Godot say about the scripts open in an
 * editor, as a language server. TypeScript's own errors, completions and the
 * rest stay with the editor's TypeScript server.
 */

import type { Readable, Writable } from 'stream';
import { killRunningGodot } from '../godot-validate/index.ts';
import { getPackageVersion } from '../utils/package-version.ts';
import { ErrorCode, JsonRpc, ResponseError } from './json-rpc.ts';
import type { LspOptions } from './project.ts';
import {
  MessageType,
  TYPESCRIPT_NOISE,
  type DiagnosticParams,
  type DiagnosticReport,
  type DidChangeParams,
  type DidChangeWatchedFilesParams,
  type DidOpenParams,
  type InitializeParams,
  type TextDocumentId,
} from './protocol.ts';
import { TextDocument, uriToPath } from './text-document.ts';
import { Workspace } from './workspace.ts';

/** Other programs write several files at once; one new check is enough. */
const DISK_DELAY_MS = 100;
/** Without file events: the time `tstogd watch` needs after a save. */
const SAVE_DELAY_MS = 1000;
/** Checks take at most half the time, so a large script stays editable. */
const MAX_PAUSE_MS = 500;
const PARENT_POLL_MS = 3000;
/** For Godot to end. Then this process does either way. */
const CLOSE_TIMEOUT_MS = 5000;

const WATCHED = ['**/*.ts', '**/*.gd', '**/*tsconfig*.json'].concat(
  '**/tstogd.json',
  '**/package.json',
);

export interface LspServerOptions extends LspOptions {
  debug?: boolean;
}

interface Pull {
  uri: string;
  answer: () => void;
}

export class LspServer {
  /** Settles once everything is cleaned up, with the exit code. */
  readonly closed: Promise<number>;
  private readonly rpc: JsonRpc;
  private readonly workspace: Workspace;
  private readonly documents = new Map<string, TextDocument>();
  private readonly options: LspServerOptions;
  private client: InitializeParams | undefined;
  private isShutDown = false;
  private isClosing = false;
  private setClosed!: (code: number) => void;
  /** Files whose diagnostics the client was sent. */
  private readonly published = new Set<string>();
  private pulls: Pull[] = [];
  private step: NodeJS.Timeout | undefined;
  private pausedUntil = 0;
  private changedPaths = new Set<string>();
  private diskTimer: NodeJS.Timeout | undefined;
  private refreshTimer: NodeJS.Timeout | undefined;
  private parentTimer: NodeJS.Timeout | undefined;

  constructor(input: Readable, output: Writable, options: LspServerOptions) {
    this.options = options;
    this.closed = new Promise((resolve) => (this.setClosed = resolve));
    this.workspace = new Workspace(options, {
      changed: (uri) => {
        if (this.pushes) this.publish(uri);
        else this.askForPulls();
      },
      log: (message) => this.log(message),
      broken: (message) => {
        this.log(message);
        const type = MessageType.Error;
        this.rpc.notify('window/showMessage', {
          type,
          message: `tstogd: ${message}`,
        });
      },
    });
    this.rpc = new JsonRpc(input, output, {
      request: (method, params, signal) => this.answer(method, params, signal),
      notification: (method, params) => this.handle(method, params),
      closed: (reason) => {
        if (!this.isShutDown) console.error(`tstogd lsp: ${reason}`);
        void this.close();
      },
      failed: (what, error) =>
        this.log(
          `${what} failed: ${error instanceof Error ? error.stack : String(error)}`,
        ),
    });
  }

  /** Stop everything this server started. */
  async close(): Promise<void> {
    if (this.isClosing) return;
    this.isClosing = true;
    clearTimeout(this.step);
    clearTimeout(this.diskTimer);
    clearTimeout(this.refreshTimer);
    clearInterval(this.parentTimer);
    const timeout = setTimeout(() => {
      killRunningGodot();
      this.setClosed(1);
    }, CLOSE_TIMEOUT_MS);
    await this.workspace.dispose();
    clearTimeout(timeout);
    this.setClosed(this.isShutDown ? 0 : 1);
  }

  // ── Messages ────────────────────────────────────────────────

  private answer(
    method: string,
    params: unknown,
    signal: AbortSignal,
  ): unknown {
    if (method === 'initialize') {
      return this.initialize(params as InitializeParams);
    }
    if (!this.client) {
      const code = ErrorCode.ServerNotInitialized;
      throw new ResponseError(code, 'Send "initialize" first');
    }
    if (this.isShutDown) {
      throw new ResponseError(ErrorCode.InvalidRequest, 'Already shut down');
    }
    switch (method) {
      case 'shutdown':
        this.isShutDown = true;
        return null;
      case 'textDocument/diagnostic':
        return this.pull(params as DiagnosticParams, signal);
      case TYPESCRIPT_NOISE:
        return this.workspace.noise(
          (params as TextDocumentId).textDocument.uri,
        );
      default:
        throw new ResponseError(ErrorCode.MethodNotFound, method);
    }
  }

  private handle(method: string, params: unknown): void {
    if (method === 'exit') {
      void this.close();
      return;
    }
    if (!this.client || this.isShutDown) return;
    switch (method) {
      case 'initialized':
        this.watchFiles();
        break;
      case 'textDocument/didOpen': {
        const { uri, version, text } = (params as DidOpenParams).textDocument;
        const document = new TextDocument(uri, version, text);
        this.documents.set(uri, document);
        this.workspace.open(document);
        if (!this.canWatch) this.diskChanged(SAVE_DELAY_MS);
        this.run();
        break;
      }
      case 'textDocument/didChange': {
        const { textDocument, contentChanges } = params as DidChangeParams;
        const { uri, version } = textDocument;
        this.documents.get(uri)?.update(version, contentChanges);
        this.workspace.edited(uri);
        this.run();
        break;
      }
      case 'textDocument/didSave':
        if (!this.canWatch) this.diskChanged(SAVE_DELAY_MS);
        break;
      case 'textDocument/didClose': {
        const { uri } = (params as TextDocumentId).textDocument;
        this.documents.delete(uri);
        this.workspace.close(uri);
        this.publish(uri);
        this.run();
        break;
      }
      case 'workspace/didChangeWatchedFiles':
        for (const { uri } of (params as DidChangeWatchedFilesParams).changes) {
          const path = uriToPath(uri);
          if (path !== undefined) this.changedPaths.add(path);
        }
        this.diskChanged(DISK_DELAY_MS);
        break;
    }
  }

  private initialize(params: InitializeParams): unknown {
    this.client = params;
    const { processId } = params;
    if (processId) {
      // An editor that crashed may leave the pipe open in another process.
      this.parentTimer = setInterval(() => {
        if (!isRunning(processId)) void this.close();
      }, PARENT_POLL_MS).unref();
    }
    return {
      serverInfo: { name: 'tstogd', version: getPackageVersion() },
      capabilities: {
        positionEncoding: 'utf-16',
        textDocumentSync: { openClose: true, change: 2, save: true },
        // For both, everything would be on screen twice.
        ...(this.pushes
          ? {}
          : {
              diagnosticProvider: {
                identifier: 'tstogd',
                interFileDependencies: true,
                workspaceDiagnostics: false,
              },
            }),
      },
    };
  }

  /**
   * Whether diagnostics are sent without being asked for. A client that asks
   * must also take the hint to ask again: Godot answers later.
   */
  private get pushes(): boolean {
    const { textDocument, workspace } = this.client?.capabilities ?? {};
    return !textDocument?.diagnostic || !workspace?.diagnostics?.refreshSupport;
  }

  private get canWatch(): boolean {
    const { workspace } = this.client?.capabilities ?? {};
    return workspace?.didChangeWatchedFiles?.dynamicRegistration === true;
  }

  private watchFiles(): void {
    if (!this.canWatch) return;
    const method = 'workspace/didChangeWatchedFiles';
    const watchers = WATCHED.map((globPattern) => ({ globPattern }));
    const registration = {
      id: 'tstogd-files',
      method,
      registerOptions: { watchers },
    };
    this.rpc
      .ask('client/registerCapability', { registrations: [registration] })
      .catch((error: unknown) => this.log(`No file events: ${String(error)}`));
  }

  private diskChanged(delay: number): void {
    clearTimeout(this.diskTimer);
    this.diskTimer = setTimeout(() => {
      const paths = [...this.changedPaths];
      this.changedPaths.clear();
      if (paths.length === 0) this.workspace.reloadAll();
      else if (!this.workspace.filesChanged(paths)) return;
      if (!this.pushes) this.askForPulls();
      this.run();
    }, delay);
  }

  private log(message: string): void {
    if (this.options.debug) console.error(message);
    const type = MessageType.Info;
    this.rpc.notify('window/logMessage', { type, message });
  }

  // ── Checks ──────────────────────────────────────────────────

  private async pull(
    { textDocument: { uri }, previousResultId }: DiagnosticParams,
    signal: AbortSignal,
  ): Promise<DiagnosticReport> {
    await new Promise<void>((resolve, reject) => {
      if (this.workspace.nextFor(uri) === undefined) {
        resolve();
        return;
      }
      const pull = { uri, answer: resolve };
      this.pulls.push(pull);
      signal.addEventListener('abort', () => {
        this.pulls = this.pulls.filter((other) => other !== pull);
        reject(new ResponseError(ErrorCode.RequestCancelled, 'Cancelled'));
      });
      this.run();
    });
    const { items, revision } = this.workspace.diagnostics(uri);
    const resultId = String(revision);
    return resultId === previousResultId
      ? { kind: 'unchanged', resultId }
      : { kind: 'full', resultId, items };
  }

  /**
   * Do the next check, once the messages that are here already have been read:
   * among them may be a newer edit, or the end of a request.
   */
  private run(): void {
    if (this.step || this.isClosing) return;
    const pause = this.pausedUntil - performance.now();
    this.step = setTimeout(
      () => {
        this.step = undefined;
        const uri = this.next();
        if (uri === undefined) return;
        const start = performance.now();
        this.workspace.check(uri);
        const end = performance.now();
        this.pausedUntil = end + Math.min(end - start, MAX_PAUSE_MS);
        this.debug(`checked ${uri} in ${(end - start).toFixed(1)} ms`);
        if (this.pushes) this.publish(uri);
        this.run();
      },
      Math.max(0, pause),
    );
  }

  /** The file to check next. Answers the requests that need no check. */
  private next(): string | undefined {
    let found: string | undefined;
    this.pulls = this.pulls.filter((pull) => {
      const next = this.workspace.nextFor(pull.uri);
      found ??= next;
      if (next === undefined) pull.answer();
      return next !== undefined;
    });
    return found ?? (this.pushes ? this.workspace.outdated()[0] : undefined);
  }

  private publish(uri: string): void {
    if (!this.pushes) return;
    const { items, isInScope } = this.workspace.diagnostics(uri);
    if (!isInScope && !this.published.has(uri)) return;
    if (isInScope) this.published.add(uri);
    else this.published.delete(uri);
    this.rpc.notify('textDocument/publishDiagnostics', {
      uri,
      version: this.documents.get(uri)?.version,
      diagnostics: items,
    });
  }

  private askForPulls(): void {
    this.refreshTimer ??= setTimeout(() => {
      this.refreshTimer = undefined;
      this.rpc
        .ask('workspace/diagnostic/refresh')
        .catch((error: unknown) => this.log(`refresh: ${String(error)}`));
    }, 50);
  }

  private debug(message: string): void {
    if (this.options.debug) this.log(message);
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
