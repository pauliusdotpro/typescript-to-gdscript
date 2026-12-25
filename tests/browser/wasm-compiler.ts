import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { useWasmTypeScript } from '../../src/typescript/wasm.ts';

/** Makes the tests of this file run on the compiler the playground has. */
export async function startWasmCompiler(): Promise<void> {
  const path = fileURLToPath(
    import.meta.resolve('@typescript/typescript-wasip1-wasm/lib/tsc.wasm'),
  );
  useWasmTypeScript(await WebAssembly.compile(readFileSync(path)));
}
