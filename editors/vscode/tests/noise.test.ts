import { describe, expect, it } from 'bun:test';
import {
  within,
  withoutNoise,
  type Noise,
  type TsDiagnostic,
} from '../src/noise.ts';

const at = (
  code: number,
  line: number,
  message = `TS${code}`,
): TsDiagnostic => ({
  code,
  message,
  range: { start: { line, character: 2 } },
});
const noise = (code: number, line: number): Noise => ({
  code,
  line,
  character: 2,
});
const full = (...items: TsDiagnostic[]) => ({
  kind: 'full',
  resultId: '7',
  items,
});
const never = (): Promise<never> => Promise.reject(new Error('asked'));

describe('withoutNoise', () => {
  it('asks nothing when no error can be noise', async () => {
    for (const report of [
      full(),
      full(at(2304, 1), at(2322, 1, 'int is not String'), at(7029, 2)),
      { kind: 'unchanged', resultId: '7' },
    ]) {
      expect(await withoutNoise(report, never)).toBe(report);
    }
  });

  it('takes out what the server names, and nothing else', async () => {
    const member = "'(this: T & _NotGodotObject) => int' is not 'int'";
    const kept = [at(2304, 1), at(2449, 9), at(2322, 5, member), at(2322, 4)];
    const report = full(
      kept[0]!,
      at(2434, 0),
      at(17009, 3),
      at(2322, 4, member),
      ...kept.slice(1),
    );
    const found = [2434, 17009, 2322, 2304].map((code, i) =>
      noise(code, [0, 3, 4, 1][i]!),
    );
    expect(await withoutNoise(report, () => Promise.resolve(found))).toEqual({
      ...report,
      items: kept,
    });
    // A file out of the scope of tstogd has no noise.
    const other = full(at(2434, 0));
    expect(await withoutNoise(other, () => Promise.resolve([]))).toEqual(other);
  });

  it('leaves it to the caller what to do without an answer', async () => {
    const report = full(at(2434, 0));
    await expect(withoutNoise(report, never)).rejects.toThrow('asked');
  });
});

it('waits only so long', async () => {
  expect(await within(Promise.resolve(1), 1000)).toBe(1);
  await expect(within(new Promise(() => {}), 5)).rejects.toThrow('5 ms');
});
