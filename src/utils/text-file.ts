import { readFileSync } from 'fs';

/**
 * Read a text file the way people's editors write them: a byte order mark is
 * dropped, and one that says UTF-16 (PowerShell 5's `>` writes that) is obeyed,
 * as TypeScript does.
 */
export function readTextFile(path: string): string {
  const bytes = readFileSync(path);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return bytes.subarray(2).toString('utf16le');
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff && bytes.length % 2 === 0) {
    return bytes.subarray(2).swap16().toString('utf16le');
  }
  return bytes.toString('utf-8').replace(/^\uFEFF/, '');
}

/** `undefined` for a file that can't be read, such as one that is gone. */
export function tryReadTextFile(path: string): string | undefined {
  try {
    return readTextFile(path);
  } catch {
    return undefined;
  }
}

/** `JSON.parse` of a file, with the file named when it isn't valid JSON. */
export function readJsonFile<T>(path: string): T {
  const text = readTextFile(path);
  try {
    return JSON.parse(text) as T;
  } catch (cause) {
    throw new Error(
      `${path} is not valid JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
  }
}
