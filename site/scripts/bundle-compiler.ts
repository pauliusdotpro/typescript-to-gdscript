// site/scripts/bundle-compiler.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/**
 * Compresses TypeScript's WebAssembly build for the playground. The page
 * unpacks it itself, so its size over the network doesn't depend on whether
 * the web server compresses a file this large. Not named `.gz`: some servers
 * would then declare it as a compressed response, and the browser would unpack
 * it first.
 */
const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(SITE, 'src', 'generated');
const MODULES = join(SITE, '..', 'node_modules');
const WASM_PACKAGE = join(MODULES, '@typescript', 'typescript-wasip1-wasm');

const versionOf = (dir: string): string =>
  JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')).version;
const api = versionOf(join(MODULES, 'typescript'));
const compiler = versionOf(WASM_PACKAGE);
if (api !== compiler) {
  throw new Error(
    `typescript is ${api}, but its WebAssembly build is ${compiler}. ` +
      'They only work together in the same version: update both in the root package.json.',
  );
}

const wasm = readFileSync(join(WASM_PACKAGE, 'lib', 'tsc.wasm'));
const packed = gzipSync(wasm, { level: 9 });
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'tsc.wasm.bin'), packed);

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(2);
console.log(
  `bundle-compiler: TypeScript ${compiler}, ` +
    `${mb(wasm.length)} MB raw, ${mb(packed.length)} MB gzipped`,
);
