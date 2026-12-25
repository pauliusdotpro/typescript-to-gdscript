import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { OutputManifest } from '../../src/output/manifest.ts';
import { TestProject } from '../output/test-project.ts';
import { WatchSession } from './watch-session.ts';

let project: TestProject;
let session: WatchSession | undefined;
afterEach(async () => {
  await session?.stop();
  session = undefined;
  project?.dispose();
});

const source = (name: string, value: string) =>
  `export class ${name} extends Node {\n  a: String = '${value}';\n}\n`;
const utf16 = (text: string) => Buffer.from(`\uFEFF${text}`, 'utf16le');
const split = (text: string, bytes: number[]) => {
  const [before, after] = text.split('?') as [string, string];
  return Buffer.concat([
    Buffer.from(before),
    Buffer.from(bytes),
    Buffer.from(after),
  ]);
};

describe('watch: sources in other encodings', () => {
  const readable: Record<string, (text: string) => Buffer> = {
    Utf8Bom: (text) => Buffer.from(`\uFEFF${text}`),
    Utf16: utf16,
    Utf16be: (text) => utf16(text).swap16(),
    // One replacement character for TypeScript, three for Node.
    Surrogate: (text) => split(text.replace("';", "?';"), [0xed, 0xa0, 0x80]),
    Latin1: (text) => Buffer.from(text.replace("';", "\xe9';"), 'latin1'),
  };
  const misread: Record<string, (text: string) => Buffer> = {
    TwoMarks: (text) => Buffer.from(`\uFEFF\uFEFF${text}`),
    CutOff: (text) => split(text.replace("';", "?';"), [0xf0, 0x9f, 0x98]),
  };

  it('are converted or refused, and then left alone', async () => {
    project = new TestProject();
    const write = (value: string): void => {
      for (const [name, encode] of Object.entries({
        ...readable,
        ...misread,
      })) {
        project.write(`src/${name}.ts`, encode(source(name, value)));
      }
    };
    write('first');
    session = await WatchSession.start(project);
    for (const value of ['first', 'second']) {
      write(value);
      for (const name of Object.keys(readable)) {
        await session.until(
          () =>
            project.has(`scripts/${name}.gd`) &&
            project.read(`scripts/${name}.gd`).includes(`String = "${value}`),
        );
        expect(project.read(`scripts/${name}.gd`)).toContain(
          `class_name ${name}\nextends Node\n`,
        );
      }
    }
    for (const name of Object.keys(misread)) {
      expect(
        session.has(`error src/${name}.ts: [error] TypeScript misreads`),
      ).toBe(true);
      expect(project.has(`scripts/${name}.gd`)).toBe(false);
    }

    await Bun.sleep(1500); // what is left of the last update
    const updates = spyOn(OutputManifest.prototype, 'refresh');
    await Bun.sleep(500);
    expect(updates).not.toHaveBeenCalled();
    updates.mockRestore();
  });
});
