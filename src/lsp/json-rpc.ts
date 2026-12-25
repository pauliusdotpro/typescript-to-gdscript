/**
 * JSON-RPC with the framing of the Language Server Protocol. Written out
 * rather than taken from `vscode-languageserver`: that one and the three
 * packages it needs would add over a megabyte to every project, for a dozen
 * messages. The VS Code extension checks it against Microsoft's client.
 */

import type { Readable, Writable } from 'stream';

export const ErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InternalError: -32603,
  ServerNotInitialized: -32002,
  RequestCancelled: -32800,
} as const;

export class ResponseError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

type Id = string | number;

interface Message {
  id?: Id | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface Handlers {
  /** `signal` aborts when the client cancels the request. */
  request(method: string, params: unknown, signal: AbortSignal): unknown;
  notification(method: string, params: unknown): void;
  /** The other side is gone, or sends something that is no JSON-RPC. */
  closed(reason: string): void;
  /** An error nobody is waiting for. */
  failed(what: string, error: unknown): void;
}

export class JsonRpc {
  private readonly output: Writable;
  private readonly handlers: Handlers;
  private readonly running = new Map<Id, AbortController>();
  private readonly waiting = new Map<Id, (message: Message) => void>();
  private chunks: Buffer[] = [];
  private size = 0;
  /** Bytes the next message needs, header included. 0: not known yet. */
  private needed = 0;
  private bodyStart = 0;
  private nextId = 1;
  private isClosed = false;

  constructor(input: Readable, output: Writable, handlers: Handlers) {
    this.output = output;
    this.handlers = handlers;
    input.on('data', (chunk: Buffer) => this.receive(chunk));
    input.on('end', () => this.close('the client closed the connection'));
    input.on('error', (error) => this.close(error.message));
    output.on('error', (error) => this.close(error.message));
  }

  notify(method: string, params: unknown): void {
    this.send({ method, params });
  }

  /** Rejects when the client answers with an error. */
  ask(method: string, params?: unknown): Promise<unknown> {
    const id = `tstogd-${this.nextId++}`;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, ({ error, result }) => {
        if (error) reject(new ResponseError(error.code, error.message));
        else resolve(result);
      });
      this.send({ id, method, params });
    });
  }

  private close(reason: string): void {
    if (this.isClosed) return;
    this.isClosed = true;
    for (const request of this.running.values()) request.abort();
    this.handlers.closed(reason);
  }

  private send(message: Message): void {
    if (this.isClosed) return;
    const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...message }));
    const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`);
    this.output.write(Buffer.concat([header, body]));
  }

  private receive(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.size += chunk.length;
    while (!this.isClosed && this.size >= this.needed) {
      const all = this.chunks.length === 1 ? this.chunks[0]! : this.join();
      if (this.needed === 0) {
        const end = all.indexOf('\r\n\r\n');
        if (end < 0) return;
        const header = all.toString('latin1', 0, end);
        const length = /^content-length: *(\d+) *$/im.exec(header)?.[1];
        if (length === undefined) {
          this.close('a message without Content-Length');
          return;
        }
        this.bodyStart = end + 4;
        this.needed = this.bodyStart + Number(length);
        continue;
      }
      const body = all.toString('utf-8', this.bodyStart, this.needed);
      const rest = all.subarray(this.needed);
      this.chunks = rest.length > 0 ? [rest] : [];
      this.size = rest.length;
      this.needed = 0;
      this.handleText(body);
      if (rest.length === 0) return;
    }
  }

  private join(): Buffer {
    const all = Buffer.concat(this.chunks);
    this.chunks = [all];
    return all;
  }

  private handleText(text: string): void {
    let message: Message | null;
    try {
      message = JSON.parse(text) as Message | null;
    } catch {
      this.fail(null, new ResponseError(ErrorCode.ParseError, 'No JSON'));
      return;
    }
    if (typeof message !== 'object' || message === null) {
      this.fail(null, new ResponseError(ErrorCode.InvalidRequest, 'No object'));
      return;
    }
    const { id, method, params } = message;
    if (method === undefined) {
      if (id === undefined || id === null) return;
      this.waiting.get(id)?.(message);
      this.waiting.delete(id);
    } else if (id !== undefined && id !== null) {
      void this.handleRequest(id, method, params);
    } else if (method === '$/cancelRequest') {
      this.running.get((params as { id: Id }).id)?.abort();
    } else {
      try {
        this.handlers.notification(method, params);
      } catch (error) {
        this.handlers.failed(method, error);
      }
    }
  }

  private async handleRequest(
    id: Id,
    method: string,
    params: unknown,
  ): Promise<void> {
    const controller = new AbortController();
    this.running.set(id, controller);
    try {
      const result = await this.handlers.request(
        method,
        params,
        controller.signal,
      );
      this.send({ id, result: result ?? null });
    } catch (error) {
      if (!(error instanceof ResponseError))
        this.handlers.failed(method, error);
      this.fail(id, error);
    } finally {
      this.running.delete(id);
    }
  }

  private fail(id: Id | null, error: unknown): void {
    this.send({
      id,
      error: {
        code:
          error instanceof ResponseError ? error.code : ErrorCode.InternalError,
        message: error instanceof Error ? error.message : String(error),
      },
    });
  }
}
