import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { generateGodotDocsTypings } from '../../src/typings/godot-docs.ts';
import { loadOverrides } from '../../src/typings/override-system.ts';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tstogd-typings-gen-'));
  for (const d of ['docs', 'overrides', 'out']) mkdirSync(join(dir, d));
  writeFileSync(
    join(dir, 'docs/Thing.xml'),
    `<class name="Thing" inherits="Object">
<methods>
<method name="set_icon"><return type="void" /><param index="0" name="slot" type="int" /><param index="1" name="icon" type="Thing" /><description></description></method>
<method name="add_child"><return type="void" /><param index="0" name="child" type="Thing" /><description></description></method>
<method name="set_owner"><return type="void" /><param index="0" name="owner" type="Thing" /><description></description></method>
<method name="spawn"><return type="Thing" /><param index="0" name="parent" type="Thing" default="null" /><description></description></method>
<method name="get_state"><return type="Thing" /><description></description></method>
</methods></class>`,
  );
  writeFileSync(join(dir, 'docs/Object.xml'), '<class name="Object"></class>');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const generate = (): string => {
  generateGodotDocsTypings({
    classDocsDir: join(dir, 'docs'),
    outputDir: join(dir, 'out'),
    overrideDirs: [join(dir, 'overrides')],
  });
  return readFileSync(join(dir, 'out/classes/Thing.d.ts'), 'utf-8');
};

describe('output directory', () => {
  it('removes generated files that are out of date, and only those', () => {
    const classes = join(dir, 'out/classes');
    mkdirSync(join(classes, 'mine'), { recursive: true });
    const write = (name: string, text: string) => writeFileSync(join(classes, name), text);
    write('Gone.d.ts', '// AUTO-GENERATED from Godot class documentation.\ndeclare class Gone {}\n');
    write('my-types.d.ts', 'type Mine = int;\n');
    write('notes.txt', 'x');
    write('mine/deep.d.ts', 'type Deep = int;\n');

    generate();

    expect(existsSync(join(classes, 'Gone.d.ts'))).toBe(false);
    for (const kept of ['my-types.d.ts', 'notes.txt', 'mine/deep.d.ts', 'Thing.d.ts'])
      expect(existsSync(join(classes, kept)), kept).toBe(true);
  });
});

describe('extension API facts', () => {
  const api = {
    classes: [
      {
        name: 'Thing',
        is_instantiable: false,
        methods: [
          { name: 'add_child', arguments: [{ name: 'child', meta: 'required' }] },
          { name: 'set_owner', arguments: [{ name: 'owner', meta: 'required' }] },
          { name: 'get_state', return_value: { type: 'Thing', meta: 'required' } },
        ],
        properties: [
          { name: 'preset', type: 'int', setter: '_set_preset', getter: '_get_preset' },
          { name: 'parts', type: 'typedarray::24/17:Thing', getter: 'get_parts' },
        ],
      },
    ],
  };

  it('decide which objects may be null', () => {
    writeFileSync(join(dir, 'overrides/extension-api.json'), JSON.stringify(api));
    const thing = generate();
    expect(thing).toContain('set_icon(slot: int, icon: Thing | null): void;');
    expect(thing).toContain('spawn(parent?: Thing | null): Thing | null;');
    expect(thing).toContain('add_child(child: Thing): void;');
    expect(thing).toContain('set_owner(owner: Thing): void;');
    expect(thing).toContain('get_state(): Thing;');
  });

  it('add undocumented properties and abstract classes', () => {
    writeFileSync(join(dir, 'overrides/extension-api.json'), JSON.stringify(api));
    const thing = generate();
    expect(thing).toContain('declare abstract class Thing extends GodotObject {');
    expect(thing).toContain('  preset: int;');
    expect(thing).toContain('  readonly parts: Array<Thing>;');
    expect(thing).not.toContain('_set_preset');
  });

  it('are optional', () => {
    const thing = generate();
    expect(thing).toContain('declare class Thing extends GodotObject {');
    expect(thing).toContain('get_state(): Thing | null;');
  });
});

describe('override files', () => {
  it('do not mix one declaration or member into the next', () => {
    writeFileSync(
      join(dir, 'overrides/thing.d.ts'),
      `declare class Thing {
  constructor(size: int);
  first(): int;
  get second(): int;
  [key: string]: unknown;
}
declare enum Unrelated { A }
declare function other(): void;
`,
    );
    const thing = loadOverrides([join(dir, 'overrides')]).get('Thing')!;
    expect([...thing.members]).toEqual([
      ['first', '  first(): int;'],
      ['second', '  get second(): int;'],
    ]);
    expect(thing.extras).toEqual(['  constructor(size: int);', '  [key: string]: unknown;']);
  });
});
