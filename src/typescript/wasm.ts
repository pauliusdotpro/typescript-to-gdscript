import {
  WasmTransport,
  instantiateWasmSync,
  type WebAssembly,
} from 'typescript/wasm';
import { setTypeScriptOptions } from './api.ts';

/**
 * Run the compiler inside this process or browser worker, from its compiled
 * WebAssembly build (`@typescript/typescript-wasip1-wasm`, which must have the
 * version of the `typescript` package). It is slower than the native one and
 * needs no files, threads or shared memory.
 */
export function useWasmTypeScript(module: WebAssembly.Module): void {
  setTypeScriptOptions(() => ({
    transport: new WasmTransport({ instance: instantiateWasmSync(module) }),
  }));
}
