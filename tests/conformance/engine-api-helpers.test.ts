import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from '../../src/typescript/index.ts';
import { readTypings } from './engine-api-typings.ts';
import type { Area } from './feature.ts';

const HELPERS = join(
  import.meta.dirname,
  '../../typings/globals/gd-helpers.d.ts',
);
const AREAS_DIR = join(import.meta.dirname, 'areas');

/** `signal`, `ops.add`, ...: what `gd-helpers.d.ts` puts in `gd`. */
function gdMembers(): string[] {
  const file = ts.parseSourceFile(
    'gd-helpers.d.ts',
    readFileSync(HELPERS, 'utf-8'),
  );
  const names = new Set<string>();
  const members = (type: ts.Node | undefined, prefix: string): void => {
    if (!type || !ts.isTypeLiteralNode(type)) return;
    for (const member of type.members) {
      const name = `${prefix}${(member as ts.PropertySignatureDeclaration).name.getText()}`;
      if (name === 'ops')
        members((member as ts.PropertySignatureDeclaration).type, 'ops.');
      else names.add(name);
    }
  };
  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (d.name.getText() === 'gd') members(d.type, '');
      }
    } else if (
      ts.isModuleDeclaration(statement) &&
      statement.name.getText() === 'gd'
    ) {
      for (const inner of (statement.body as ts.ModuleBlock).statements) {
        names.add((inner as ts.TypeAliasDeclaration).name.text);
      }
    }
  }
  return [...names];
}

async function sourcesOfCases(): Promise<string> {
  const files = readdirSync(AREAS_DIR).filter((f) => /^godot.*\.ts$/.test(f));
  const texts: string[] = [];
  for (const file of files) {
    const module = (await import(join(AREAS_DIR, file))) as Record<
      string,
      Area
    >;
    for (const area of Object.values(module)) {
      for (const feature of Object.values(area.features ?? {})) {
        for (const {
          run,
          file: whole,
          members,
          namespace,
          top,
        } of Object.values(feature.cases)) {
          texts.push([run, whole, members, namespace, top].join('\n'));
        }
      }
    }
  }
  return texts.join('\n');
}

describe('every helper has a case in the `godot` areas', () => {
  it('each member of `gd`', async () => {
    const members = gdMembers();
    expect(members).toContain('ops.add');
    expect(members).toContain('AnyArity');
    const sources = await sourcesOfCases();
    const used = (name: string) =>
      new RegExp(`\\bgd\\.${name}\\b`).test(sources);
    expect(members.filter((name) => !used(name))).toEqual([]);
  });

  it('each annotation', async () => {
    const annotations = [...readTypings().functions]
      .filter(([, all]) =>
        all.some(
          (d) =>
            d.type.startsWith('(target: any') ||
            d.parameters[0]?.name === 'target',
        ),
      )
      .map(([name]) => name);
    expect(annotations.length).toBeGreaterThan(30);
    const sources = await sourcesOfCases();
    const used = (name: string) => new RegExp(`@${name}\\b`).test(sources);
    // `@abstract` comes from `abstract class`, a feature of TypeScript.
    expect(annotations.filter((name) => !used(name))).toEqual(['abstract']);
  }, 60_000);
});
