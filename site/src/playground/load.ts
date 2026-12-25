import compilerUrl from '../generated/tsc.wasm.bin?url';
import bundleUrl from '../generated/typings-bundle.json?url';
import type { TypingsBundle } from '../../../src/browser/index.ts';

/**
 * The URLs carry a hash of the content, so what the browser has cached is
 * never out of date: `force-cache` skips the question to the server that
 * GitHub Pages' ten minutes of `max-age` would cause.
 */
async function load(url: string, what: string): Promise<Response> {
  const response = await fetch(url, { cache: 'force-cache' });
  if (!response.ok) {
    throw new Error(`Could not load ${what} (HTTP ${response.status}).`);
  }
  return response;
}

export async function loadTypings(): Promise<TypingsBundle> {
  const response = await load(bundleUrl, 'the Godot typings');
  return response.json() as Promise<TypingsBundle>;
}

/**
 * TypeScript's WebAssembly build, compiled while it downloads. It has the
 * lion's share of the playground's size, so `onProgress` gets the percentage
 * that has arrived.
 */
export async function loadCompiler(
  onProgress: (percent: number) => void,
): Promise<WebAssembly.Module> {
  const response = await load(compilerUrl, 'the TypeScript compiler');
  const size = Number(response.headers.get('Content-Length'));
  let loaded = 0;
  const count = new TransformStream<
    Uint8Array<ArrayBuffer>,
    Uint8Array<ArrayBuffer>
  >({
    transform(chunk, controller) {
      loaded += chunk.length;
      if (size) onProgress(Math.min(100, Math.floor((loaded / size) * 100)));
      controller.enqueue(chunk);
    },
  });
  const wasm = response
    .body!.pipeThrough(count)
    .pipeThrough(new DecompressionStream('gzip'));
  return WebAssembly.compileStreaming(
    new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } }),
  );
}
