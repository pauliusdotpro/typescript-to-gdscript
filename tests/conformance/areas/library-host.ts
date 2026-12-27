import type { Area, Feature } from '../feature.ts';
import { refused, type Refused } from '../library-names.ts';

/** Not of the language: a browser or Node adds them, so JavaScript can't run them here. */
function host(
  name: string,
  use: string,
  note?: string,
  more: Partial<Refused> = {},
): Feature {
  const root = /^(new )?(\w+)/.exec(name)![2]!;
  return {
    name: `\`${name}\``,
    ...refused(use, `Cannot find name '${root}'`, {
      js: false,
      ...(note && { note }),
      ...more,
    }),
  };
}
const log = (method: string, use: string, note?: string) =>
  host(`console.${method}()`, `console.${use}; return 1;`, note);

/** Several that say the same, with a case for each. */
const hosts = (
  name: string,
  uses: Record<string, string>,
  note?: string,
): Feature => ({
  name,
  ...(note && { note }),
  cases: Object.fromEntries(
    Object.entries(uses).map(([key, use]) => [
      key,
      host(/\w+/.exec(use.replace(/^return (new )?/, ''))![0], use).cases[
        'refused'
      ]!,
    ]),
  ),
});

export const libraryHost: Area = {
  title: 'Browser and Node',
  section: 'library',
  features: {
    li_console_log: log(
      'log',
      "log('a', 1)",
      'Use `prints(a, b)`, which puts spaces between the values; `print()` doesn’t.',
    ),
    li_console_error: log(
      'error',
      "error('a')",
      'Use `push_error()`, or `printerr()` for text without a stack trace.',
    ),
    li_console_warn: log('warn', "warn('a')", 'Use `push_warning()`.'),
    li_console_info: log('info', "info('a')", 'Use `print()`.'),
    li_console_debug: log(
      'debug',
      "debug('a')",
      'Use `print_debug()` or `print_verbose()`.',
    ),
    li_console_trace: log('trace', "trace('a')", 'Use `print_stack()`.'),
    li_console_assert: log(
      'assert',
      "assert(true, 'a')",
      'Use `assert(ok, text)`, which stops the game in a debug build and does nothing in a release.',
    ),
    li_console_dir: hosts(
      '`console.dir()`, `dirxml()` and `table()`',
      {
        dir: 'console.dir({ a: 1 }); return 1;',
        dirxml: 'console.dirxml({ a: 1 }); return 1;',
        table: 'console.table([1, 2]); return 1;',
      },
      "Use `print(JSON.stringify(x, '  '))`, which works for arrays and dictionaries.",
    ),
    li_console_group: hosts(
      '`console.group()`, `groupCollapsed()` and `groupEnd()`',
      {
        group: "console.group('a'); return 1;",
        group_collapsed: "console.groupCollapsed('a'); return 1;",
        group_end: 'console.groupEnd(); return 1;',
      },
    ),
    li_console_count: hosts('`console.count()` and `countReset()`', {
      count: "console.count('a'); return 1;",
      count_reset: "console.countReset('a'); return 1;",
    }),
    li_console_time: hosts(
      '`console.time()`, `timeLog()` and `timeEnd()`',
      {
        time: "console.time('a'); return 1;",
        time_log: "console.timeLog('a'); return 1;",
        time_end: "console.timeEnd('a'); return 1;",
      },
      'Subtract two values of `Time.get_ticks_usec()`.',
    ),
    li_console_clear: log('clear', 'clear()'),
    li_set_timeout: host(
      'setTimeout()',
      'setTimeout(() => { print(1); }, 100); return 1;',
      'Use `await this.get_tree().create_timer(0.1).timeout`, in seconds, in a node.',
    ),
    li_set_interval: host(
      'setInterval()',
      'setInterval(() => { print(1); }, 100); return 1;',
      'Use a `Timer` node, whose `wait_time` is in seconds.',
    ),
    li_clear_timeout: hosts(
      '`clearTimeout()` and `clearInterval()`',
      {
        timeout: 'clearTimeout(1); return 1;',
        interval: 'clearInterval(1); return 1;',
      },
      'Use a `Timer` node and its `stop()`.',
    ),
    li_queue_microtask: host(
      'queueMicrotask()',
      'queueMicrotask(() => { print(1); }); return 1;',
      'Use `f.call_deferred()`.',
    ),
    li_request_animation_frame: hosts(
      '`requestAnimationFrame()` and `cancelAnimationFrame()`',
      {
        request:
          'requestAnimationFrame((_time: float) => { print(1); }); return 1;',
        cancel: 'cancelAnimationFrame(1); return 1;',
      },
      'Write a `_process(delta)`, and switch it off with `set_process(false)`.',
    ),
    li_structured_clone: {
      name: '`structuredClone()`',
      note: 'Use `x.duplicate(true)` of an array or dictionary.',
      cases: {
        refused: {
          run: 'return structuredClone([1]);',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Cannot find name 'structuredClone'.",
        },
      },
    },
    li_performance_now: host(
      'performance.now()',
      'return performance.now() > 0;',
      'Use `Time.get_ticks_usec()`.',
    ),
    li_crypto_random_uuid: host(
      'crypto.randomUUID()',
      'return crypto.randomUUID();',
      'Use `new Crypto().generate_random_bytes(16).hex_encode()` for a random name.',
    ),
    li_crypto_get_random_values: host(
      'crypto.getRandomValues()',
      'return crypto.getRandomValues(new Uint8Array(4)).length;',
      'Use `new Crypto().generate_random_bytes(n)`.',
    ),
    li_crypto_subtle: host(
      'crypto.subtle',
      'return crypto.subtle != null;',
      'Use `text.sha256_text()`, `HashingContext`, `AESContext` or `Crypto`.',
    ),
    li_atob: hosts(
      '`atob()` and `btoa()`',
      { atob: "return atob('YQ==');", btoa: "return btoa('a');" },
      'Use `Marshalls.base64_to_utf8(text)` and `Marshalls.utf8_to_base64(text)`, which also take other letters than Latin ones.',
    ),
    li_text_encoder: host(
      'new TextEncoder()',
      "return new TextEncoder().encode('a').length;",
      'Use `to_utf8_buffer()`.',
    ),
    li_text_decoder: host(
      'new TextDecoder()',
      'return new TextDecoder().encoding;',
      'Use `get_string_from_utf8()` of a `PackedByteArray`.',
    ),
    li_url: host(
      'new URL()',
      "return new URL('https://example.com/a').pathname;",
    ),
    li_url_search_params: host(
      'new URLSearchParams()',
      "return new URLSearchParams('a=1').get('a');",
      'Use `query_string_from_dict()` of an `HTTPClient` to write one.',
    ),
    li_fetch: host(
      'fetch()',
      "return (await fetch('https://example.com')).ok;",
      'Use an `HTTPRequest` node.',
      { async: true },
    ),
    li_request: hosts(
      '`Request`, `Response` and `Headers`',
      {
        request: "return new Request('https://example.com').method;",
        response: "return new Response('a').status;",
        headers: "return new Headers().has('a');",
      },
      'An `HTTPRequest` node takes the headers as strings, and its signal `request_completed` has the answer.',
    ),
    li_form_data: host('new FormData()', "return new FormData().has('a');"),
    li_blob: host(
      'new Blob()',
      'return new Blob([]).size;',
      'Use `PackedByteArray`.',
    ),
    li_web_socket: host(
      'new WebSocket()',
      "return new WebSocket('wss://example.com').readyState;",
      'Use `WebSocketPeer`.',
    ),
    li_worker: host(
      'new Worker()',
      "return new Worker('a.js') != null;",
      'Use `Thread` or `WorkerThreadPool`.',
    ),
    li_event_target: hosts(
      '`EventTarget` and `Event`',
      {
        target: 'return new EventTarget() != null;',
        event: "return new Event('a').type;",
      },
      'Use a signal: `died = gd.signal()`.',
    ),
    li_abort_controller: host(
      'new AbortController()',
      'return new AbortController().signal.aborted;',
    ),
    li_local_storage: host(
      'localStorage',
      "return localStorage.getItem('a');",
      'Use `ConfigFile` or `FileAccess` with a `user://` path.',
    ),
    li_process: host(
      'process',
      "return process.env['HOME'];",
      'Use `OS.get_environment(name)` and `OS.get_cmdline_user_args()`.',
    ),
    li_buffer: host(
      'Buffer',
      "return Buffer.from('a').length;",
      'Use `PackedByteArray`.',
    ),
    li_require: host(
      'require()',
      "return require('fs') != null;",
      'Use `import`, and `FileAccess` for files.',
    ),
  },
};
