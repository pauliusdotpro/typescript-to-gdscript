import { describe, expect, it } from 'bun:test';
import { PassThrough } from 'stream';
import {
  ErrorCode,
  JsonRpc,
  ResponseError,
  type Handlers,
} from '../../src/lsp/json-rpc.ts';

const frame = (message: unknown, header = ''): string => {
  const body = typeof message === 'string' ? message : JSON.stringify(message);
  return `${header}Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`;
};

function connect(handlers: Partial<Handlers> = {}) {
  const input = new PassThrough();
  const output = new PassThrough();
  const seen: unknown[] = [];
  const rpc = new JsonRpc(input, output, {
    request: (method, params) => ({ method, params }),
    notification: (method, params) => void seen.push([method, params]),
    closed: (reason) => void seen.push(['closed', reason]),
    failed: (what) => void seen.push(['failed', what]),
    ...handlers,
  });
  const sent = (): any[] => {
    const chunks: Buffer[] = [];
    for (let chunk; (chunk = output.read());) chunks.push(chunk);
    return Buffer.concat(chunks)
      .toString()
      .split(/Content-Length: \d+\r\n\r\n/)
      .slice(1)
      .map((body) => JSON.parse(body));
  };
  return { input, rpc, seen, sent };
}

describe('JsonRpc', () => {
  it('reads messages however the bytes arrive', async () => {
    const messages = ['a', 'ü😀', 'c'].map((text) => ({
      method: 'say',
      params: { text },
    }));
    const bytes = Buffer.from(
      messages
        .map((m) => frame(m, 'Content-Type: application/vscode-jsonrpc\r\n'))
        .join(''),
    );
    for (const size of [1, 7, 50, bytes.length]) {
      const { input, seen } = connect();
      for (let at = 0; at < bytes.length; at += size) {
        input.write(bytes.subarray(at, at + size));
      }
      await Bun.sleep(1);
      expect([size, seen]).toEqual([
        size,
        messages.map((m) => ['say', m.params]),
      ]);
    }
  });

  it('answers requests, and tells what went wrong', async () => {
    const { input, seen, sent } = connect({
      request: (method) => {
        if (method === 'known') throw new ResponseError(-1, 'no');
        if (method === 'bug') throw new TypeError('oops');
        return method === 'nothing' ? undefined : 'yes';
      },
    });
    ['good', 'nothing', 'known', 'bug'].forEach((method, id) =>
      input.write(frame({ id, method })),
    );
    input.write(frame('{'));
    input.write(frame('3'));
    await Bun.sleep(5);
    const answers = sent().sort((a, b) => (a.id ?? 9) - (b.id ?? 9));
    expect(answers.map((a) => [a.id, a.result, a.error?.code])).toEqual([
      [0, 'yes', undefined],
      [1, null, undefined],
      [2, undefined, -1],
      [3, undefined, ErrorCode.InternalError],
      [null, undefined, ErrorCode.ParseError],
      [null, undefined, ErrorCode.InvalidRequest],
    ]);
    // Only what nobody expected goes to the log.
    expect(seen).toEqual([['failed', 'bug']]);
  });

  it('goes on after a notification that fails', async () => {
    const { input, seen } = connect({
      notification: (method) => {
        if (method === 'bad') throw new Error();
        seen.push(method);
      },
    });
    input.write(frame({ method: 'bad' }) + frame({ method: 'good' }));
    await Bun.sleep(1);
    expect(seen).toEqual([['failed', 'bad'], 'good']);
  });

  it('gets answers to its own requests', async () => {
    const { input, rpc, sent } = connect();
    const [good, bad] = [rpc.ask('one'), rpc.ask('two')];
    const [one, two] = sent();
    input.write(frame({ id: two.id, error: { code: -5, message: 'no' } }));
    input.write(frame({ id: one.id, result: 1 }));
    expect(await good).toBe(1);
    await expect(bad).rejects.toThrow('no');
  });

  it('ends once, with the connection or with what is no message', async () => {
    const ended = connect();
    ended.input.end();
    const broken = connect();
    broken.input.write('GET / HTTP/1.1\r\n\r\n' + frame({ method: 'late' }));
    broken.input.end();
    await Bun.sleep(5);
    expect(ended.seen).toEqual([['closed', expect.any(String)]]);
    expect(broken.seen).toEqual([
      ['closed', 'a message without Content-Length'],
    ]);
  });
});
