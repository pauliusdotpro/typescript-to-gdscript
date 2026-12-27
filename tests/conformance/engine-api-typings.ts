import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from '../../src/typescript/index.ts';

const TYPINGS = join(import.meta.dirname, '../../typings');

export interface Parameter {
  name: string;
  type: string;
  optional: boolean;
  rest: boolean;
}
export interface Declared {
  kind: 'function' | 'value';
  /** Of a function: what it returns. */
  type: string;
  parameters: Parameter[];
  readonly: boolean;
}
export interface DeclaredClass {
  extends?: string;
  instance: Map<string, Declared[]>;
  static: Map<string, Declared[]>;
  /** Called without `new`. */
  constructors: Declared[];
}

/** The declarations in REPO/typings, by name, as they are written. */
export interface Typings {
  classes: Map<string, DeclaredClass>;
  functions: Map<string, Declared[]>;
  variables: Map<string, string>;
  /** By full name: `Node.ProcessMode` (native ones) or `Key`. */
  enums: Map<string, Map<string, number>>;
  /** Names that a namespace of a class exports as types: `Node.ProcessMode`. */
  aliases: Map<string, string>;
}

const NATIVE = '_GDNativeEnums.';

export function readTypings(): Typings {
  const typings: Typings = {
    classes: new Map(),
    functions: new Map(),
    variables: new Map(),
    enums: new Map(),
    aliases: new Map(),
  };
  const dir = join(TYPINGS, 'classes');
  const files = readdirSync(dir).map((file) => join(dir, file));
  for (const file of [...files, join(TYPINGS, 'globals/gd-helpers.d.ts')]) {
    const source = ts.parseSourceFile(file, readFileSync(file, 'utf-8'));
    for (const statement of source.statements)
      readStatement(typings, statement, '');
  }
  return typings;
}

function classOf(typings: Typings, name: string): DeclaredClass {
  const known = typings.classes.get(name);
  if (known) return known;
  const made: DeclaredClass = {
    instance: new Map(),
    static: new Map(),
    constructors: [],
  };
  typings.classes.set(name, made);
  return made;
}

function readStatement(typings: Typings, node: ts.Node, scope: string): void {
  if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
    readClass(typings, node);
  } else if (ts.isFunctionDeclaration(node)) {
    const into = scope ? classOf(typings, scope).static : typings.functions;
    add(into, node.name!.text, functionOf(node));
  } else if (ts.isVariableStatement(node)) {
    for (const v of node.declarationList.declarations) {
      typings.variables.set(v.name.getText(), textOf(v.type));
    }
  } else if (ts.isTypeAliasDeclaration(node) && scope) {
    typings.aliases.set(`${scope}.${node.name.text}`, textOf(node.type));
  } else if (ts.isEnumDeclaration(node)) {
    const name = [scope, node.name.text]
      .filter(Boolean)
      .join('.')
      .replace(NATIVE, '');
    typings.enums.set(name, enumOf(node));
  } else if (ts.isModuleDeclaration(node)) {
    const name = [scope, node.name.getText()].filter(Boolean).join('.');
    const { body } = node;
    if (body && ts.isModuleBlock(body)) {
      for (const statement of body.statements)
        readStatement(typings, statement, name);
    } else if (body) {
      readStatement(typings, body, name);
    }
  }
}

function enumOf(node: ts.EnumDeclaration): Map<string, number> {
  return new Map(
    node.members.map((m) => [
      m.name.getText(),
      Number(m.initializer?.getText().replaceAll(/[()\s]/g, '')),
    ]),
  );
}

function readClass(
  typings: Typings,
  node: ts.ClassDeclaration | ts.InterfaceDeclaration,
): void {
  const declared = classOf(typings, node.name!.text);
  for (const clause of node.heritageClauses ?? []) {
    const base = clause.types[0]!.getText().replace(/<.*/s, '');
    if (!base.startsWith('_GD')) declared.extends ??= base;
  }
  for (const member of node.members) {
    if (ts.isCallSignatureDeclaration(member)) {
      declared.constructors.push(functionOf(member));
      continue;
    }
    if (!('name' in member) || !member.name) continue;
    const name = (member.name as ts.Node).getText().replaceAll(/["']/g, '');
    const has = (kind: ts.SyntaxKind) =>
      ((member as ts.PropertyDeclaration).modifiers ?? []).some(
        (m) => m.kind === kind,
      );
    if (has(ts.SyntaxKind.PrivateKeyword)) continue;
    const into = has(ts.SyntaxKind.StaticKeyword)
      ? declared.static
      : declared.instance;
    if (
      ts.isMethodDeclaration(member) ||
      ts.isMethodSignatureDeclaration(member)
    ) {
      add(into, name, functionOf(member));
    } else {
      const { type } = member as ts.PropertyDeclaration;
      add(into, name, {
        kind: 'value',
        type: textOf(type),
        parameters: [],
        readonly: has(ts.SyntaxKind.ReadonlyKeyword),
      });
    }
  }
}

function functionOf(node: ts.SignatureDeclaration): Declared {
  const parameters = node.parameters
    .filter((p) => p.name.getText() !== 'this')
    .map((p) => ({
      name: p.name.getText(),
      type: textOf(p.type),
      optional: p.questionToken !== undefined,
      rest: p.dotDotDotToken !== undefined,
    }));
  return {
    kind: 'function',
    type: textOf(node.type),
    parameters,
    readonly: false,
  };
}

const textOf = (type: ts.Node | undefined): string =>
  type?.getText().replaceAll(/\s+/g, ' ').trim() ?? '';

function add<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
