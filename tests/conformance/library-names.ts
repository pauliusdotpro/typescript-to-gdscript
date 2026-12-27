import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join } from 'path';
import * as ts from '../../src/typescript/index.ts';
import type { Feature, FeatureCase } from './feature.ts';

/**
 * The names of the JavaScript standard library, read from TypeScript's own
 * `lib.es*.d.ts` files, also what is newer than the last edition, and a feature
 * for each. A name that no table has, as
 * after an update of TypeScript, becomes a feature without cases, and the test
 * fails at it. So does a name in a table that TypeScript doesn't know.
 */
type Kind = 'globals' | 'constructors' | 'statics' | 'members';

interface Name {
  kind: Kind;
  /** `find`, or `Symbol.iterator`. */
  name: string;
  isFunction: boolean;
}

/** Many classes with one prototype: `%TypedArray%` in the specification. */
const TYPED_ARRAY = /^(Big)?(Int|Uint|Float)\d+(Clamped)?Array$/;

/** Classes no global variable has. */
const WITHOUT_VARIABLE = ['Generator', 'AsyncGenerator'];

/** The prototype, where the interface of the same name is something else. */
const PROTOTYPES: Record<string, string> = { Iterator: 'IteratorObject' };

/** Two names of one thing, on one page in MDN. */
const SAME_AS: Record<string, string> = {
  'String.trimLeft': 'trimStart',
  'String.trimRight': 'trimEnd',
  ...Object.fromEntries(
    [2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`RegExp.$${n}`, '$1']),
  ),
  'RegExp.$_': 'input',
  'RegExp.$&': 'lastMatch',
  'RegExp.$+': 'lastParen',
  'RegExp.$`': 'leftContext',
  "RegExp.$'": 'rightContext',
};

/** Namespaces whose classes are one feature each, with all their members. */
const WHOLE_CLASSES = ['Intl', 'Temporal'];

/** What almost every class has. The feature of the symbol stands for all. */
const ON_ALL_CLASSES = ['Symbol.toStringTag', 'Symbol.species'];

/** Interfaces that only describe a shape: nothing at runtime has the name. */
const TYPES_ONLY = [
  /^Class\w+Decorator(Context|Target|Result)$/,
  /^ClassDecoratorContext$/,
  /^(Typed)?PropertyDescriptor(Map)?$/,
  /^(Callable|Newable)Function$/,
  /^(IArguments|TemplateStringsArray|ThisType|WeakKeyTypes|ProxyHandler)$/,
  /^Import(Meta|CallOptions|Assertions|Attributes)$/,
  /^RegExp(Match|Exec|Indices)Array$/,
  /^(Readonly|Concat)Array$/,
  /^Readonly(Map|Set|SetLike)$/,
  /^(ArrayLike|ArrayBufferTypes|ArrayBufferView)$/,
  /^Promise(Like|FulfilledResult|RejectedResult|WithResolvers)$/,
  /^Iterator(YieldResult|ReturnResult)?$/,
  /^(Async)?Itera(ble|bleIterator|tor|torObject)$/,
  /^(Array|Map|Set|String|RegExpString)Iterator$/,
  /^(Async)?GeneratorFunction(Constructor)?$/,
  /^(ErrorOptions|BigIntToLocaleStringOptions|RawJSON)$/,
  /^(Async)?Disposable$/,
  /^AbstractModuleSource$/,
  /^(Intl|Temporal)\./,
];

const LIB = findLib();
const NAMES = readNames();

/** Beside the compiler, which is a package for each system. */
function findLib(): string {
  const typescript = createRequire(import.meta.url).resolve(
    'typescript/package.json',
  );
  const compiler = createRequire(typescript).resolve(
    `@typescript/typescript-${process.platform}-${process.arch}/package.json`,
  );
  return join(dirname(compiler), 'lib');
}

interface Declared {
  /** The type of each global variable, by name. */
  variables: Map<string, string>;
  functions: Set<string>;
  /** The members of each, and whether they are methods. */
  interfaces: Map<string, Map<string, boolean>>;
}

function readDeclarations(): Declared {
  const all: Declared = {
    variables: new Map(),
    functions: new Set(),
    interfaces: new Map(),
  };
  const readNodes = (
    nodes: Iterable<ts.Node>,
    file: ts.SourceFile,
    prefix: string,
  ) => {
    const textOf = (node: ts.Node) => node.getText(file);
    for (const node of nodes) {
      if (ts.isVariableStatement(node)) {
        for (const { name, type } of node.declarationList.declarations) {
          all.variables.set(prefix + textOf(name), type ? textOf(type) : '');
        }
      } else if (ts.isFunctionDeclaration(node)) {
        all.functions.add(prefix + textOf(node.name!));
      } else if (ts.isInterfaceDeclaration(node)) {
        const name = prefix + textOf(node.name);
        const members = all.interfaces.get(name) ?? new Map<string, boolean>();
        all.interfaces.set(name, members);
        for (const member of node.members) {
          const { name: key } = member as { name?: ts.Node };
          const label =
            key &&
            textOf(key).replace(/^\[(.*)\]$|^"(.*)"$/, (_, a, b) => a ?? b);
          if (!label || label === 'prototype' || /^\d+$/.test(label)) continue;
          members.set(
            label,
            members.get(label) || member.kind === ts.SyntaxKind.MethodSignature,
          );
        }
      } else if (ts.isModuleDeclaration(node)) {
        const inner = textOf(node.name);
        const { statements } = node.body as ts.ModuleBlock;
        readNodes(
          statements,
          file,
          inner === 'global' ? prefix : `${prefix}${inner}.`,
        );
      }
    }
  };
  const seen = new Set<string>();
  const readLib = (lib: string) => {
    if (seen.has(lib)) return;
    seen.add(lib);
    const text = readFileSync(join(LIB, `lib.${lib}.d.ts`), 'utf-8');
    for (const [, other] of text.matchAll(/^\/\/\/ <reference lib="(.+)"/gm)) {
      readLib(other!);
    }
    const file = ts.parseSourceFile(`lib.${lib}.d.ts`, text);
    readNodes(file.statements, file, '');
  };
  readLib('esnext');
  return all;
}

/** By class; the globals are under ''. */
function readNames(): Map<string, Name[]> {
  const { variables, functions, interfaces } = readDeclarations();
  const names = new Map<string, Name[]>();
  const add = (
    owner: string,
    kind: Kind,
    from: Iterable<[string, boolean]>,
  ) => {
    const list = names.get(owner) ?? [];
    names.set(owner, list);
    for (const [name, isFunction] of from) {
      const isKnown = list.some((n) => n.kind === kind && n.name === name);
      if (isKnown || SAME_AS[`${owner}.${name}`]) continue;
      if (ON_ALL_CLASSES.includes(name)) continue;
      list.push({ kind, name, isFunction });
    }
  };
  const used = new Set<string>();
  const membersOf = (name: string) => {
    used.add(name);
    return interfaces.get(name) ?? new Map<string, boolean>();
  };

  for (const [name, type] of variables) {
    const [namespace, inner] = name.split('.') as [string, string?];
    if (inner) {
      add(namespace, 'constructors', [[inner, false]]);
    } else if (!interfaces.has(type)) {
      add('', 'globals', [[name, false]]);
    } else if (type === name) {
      add(name, 'statics', membersOf(name));
    } else if (TYPED_ARRAY.test(name)) {
      add('TypedArray', 'constructors', [[name, true]]);
      // What only some have, like `toBase64`, stays with its class.
      const addShared = (kind: Kind, of: string, sample: string) => {
        for (const member of membersOf(of)) {
          const isShared = interfaces.get(sample)!.has(member[0]);
          add(isShared ? 'TypedArray' : name, kind, [member]);
        }
      };
      addShared('statics', type, 'Int8ArrayConstructor');
      addShared('members', name, 'Int8Array');
    } else {
      add(name, 'constructors', [[name, true]]);
      add(name, 'statics', membersOf(type));
      add(name, 'members', membersOf(PROTOTYPES[name] ?? name));
    }
  }
  for (const name of WITHOUT_VARIABLE) add(name, 'members', membersOf(name));
  for (const name of functions) {
    const [owner, member, inner] = name.split('.') as [
      string,
      string?,
      string?,
    ];
    // A namespace in a namespace, `Temporal.Now`, counts as a class.
    if (inner) add(owner, 'constructors', [[member!, false]]);
    else if (member) add(owner, 'statics', [[member, true]]);
    else add('', 'globals', [[name, true]]);
  }
  // A shape nobody has looked at may be the prototype of something new.
  for (const name of interfaces.keys()) {
    if (used.has(name) || TYPES_ONLY.some((p) => p.test(name))) continue;
    add(name, 'globals', [[name, false]]);
  }
  return names;
}

/** A valid use of something tstogd refuses. */
export interface Refused extends FeatureCase {
  /** The statements of `run()`, or one expression to return. */
  use: string;
  name?: string;
  note?: string;
  test262?: readonly string[];
}
export type Entry =
  string | Refused | (Omit<Feature, 'name'> & { name?: string });

/**
 * `toString: { … }` in one needs `satisfies Entry`: TypeScript takes the type
 * of that key from `Object`.
 */
export interface Table extends Partial<Record<Kind, Record<string, Entry>>> {
  /** The message for all of them. Default: the property doesn't exist. */
  says?: string;
  /**
   * Members that say nothing new apart, like a getter for each type of number:
   * together one feature, with a case for each. By id.
   */
  rows?: Record<string, Row>;
}

interface Row {
  name: string;
  note?: string;
  of: RegExp;
}

const claimed = new Set<string>();

/** The features of a class, from the names in TypeScript and a table of uses. */
export function featuresOf(
  owner: string,
  table: Table,
): Record<string, Feature> {
  claimed.add(owner);
  const features: Record<string, Feature> = {};
  const names = NAMES.get(owner) ?? [];
  for (const { kind, name, isFunction } of names) {
    const entry = Object.hasOwn(table[kind] ?? {}, name)
      ? table[kind]![name]
      : undefined;
    const label = `\`${labelOf(owner, kind, name)}${isFunction ? '()' : ''}\``;
    const says = table.says ?? `Property '${propertyOf(name)}' does not exist`;
    const feature: Feature = {
      name: label,
      ...(entry === undefined ? { cases: {} } : toFeature(entry, says)),
    };
    const row = Object.entries(table.rows ?? {}).find(([, { of }]) =>
      of.test(name),
    );
    if (!row || kind === 'constructors' || entry === undefined) {
      features[idOf(owner, kind, name)] = feature;
      continue;
    }
    const [id, { of: _, ...shown }] = row;
    const known = features[id];
    const test262 = [...(known?.test262 ?? []), ...(feature.test262 ?? [])];
    features[id] = {
      ...shown,
      ...(test262.length > 0 && { test262: [...new Set(test262)] }),
      cases: { ...known?.cases, ...renamed(feature.cases, snakeCase(name)) },
    };
  }
  for (const kind of [
    'globals',
    'constructors',
    'statics',
    'members',
  ] as const) {
    for (const name of Object.keys(table[kind] ?? {})) {
      if (names.some((n) => n.kind === kind && n.name === name)) continue;
      features[`${idOf(owner, kind, name)}_not_in_typescript`] = {
        name,
        cases: {},
      };
    }
  }
  return features;
}

/** `refused` becomes `get_int8`; one of several gets it in front. */
function renamed(cases: Feature['cases'], name: string): Feature['cases'] {
  const entries = Object.entries(cases);
  if (entries.length === 1) return { [name]: entries[0]![1] };
  return Object.fromEntries(entries.map(([key, c]) => [`${name}_${key}`, c]));
}

/** The classes no table is about. Call it when all of them are loaded. */
export function unclaimedFeatures(): Record<string, Feature> {
  const owners = [...NAMES.keys()].filter((owner) => !claimed.has(owner));
  return Object.assign({}, ...owners.map((owner) => featuresOf(owner, {})));
}

/** A feature that isn't there at all, so one refused use says it all. */
export function refused(
  use: string,
  says: string,
  rest: Omit<Refused, 'use'> = {},
): Omit<Feature, 'name'> {
  return toFeature({ use, says, ...rest }, says);
}

function toFeature(entry: Entry, says: string): Omit<Feature, 'name'> {
  if (typeof entry !== 'string' && 'cases' in entry) return entry;
  const { use, name, note, test262, ...rest } =
    typeof entry === 'string' ? ({ use: entry } as Refused) : entry;
  const run = /\breturn\b/.test(use) ? use : `return ${use};`;
  return {
    ...(name && { name }),
    ...(note && { note }),
    ...(test262 && { test262 }),
    cases: {
      refused: { run, status: 'refused', by: 'typescript', says, ...rest },
    },
  };
}

function labelOf(owner: string, kind: Kind, name: string): string {
  if (kind === 'constructors')
    return `${WHOLE_CLASSES.includes(owner) ? `${owner}.` : 'new '}${name}`;
  if (kind === 'globals') return name;
  const of = kind === 'members' ? `${owner}.prototype` : owner;
  return name.startsWith('Symbol.') ? `${of}[${name}]` : `${of}.${name}`;
}

/** Of a symbol, the first thing missing is `Symbol.match` itself. */
const propertyOf = (name: string) => name.replace('Symbol.', '');

function idOf(owner: string, kind: Kind, name: string): string {
  const parts =
    kind === 'constructors'
      ? [WHOLE_CLASSES.includes(owner) ? owner : 'new', name]
      : kind === 'statics'
        ? [owner, 'static', name]
        : [owner, name];
  return ['li', ...parts.filter(Boolean)].map(snakeCase).join('_');
}

const snakeCase = (name: string) =>
  name
    .replace('NaN', 'Nan')
    .replace('RegExp', 'Regexp')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .replace(/\W+/g, '_')
    .replace(/^_+/, '')
    .toLowerCase();
