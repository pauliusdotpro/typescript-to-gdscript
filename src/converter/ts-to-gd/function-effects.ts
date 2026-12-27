/**
 * What the project's own functions change when they are called, read off their
 * syntax alone: a call is followed by its name, to every function of the
 * project with that name and to what the engine has under it. Good enough to
 * see that `new Enemy()` leaves `this.enemies` alone, so that
 * `this.enemies.append(new Enemy())` needs no variable, and cheap enough to be
 * done for every run: the output of a file depends on it, so the cache asks.
 *
 * The places are those of `places.ts`. When in doubt it is `*`.
 */
import * as ts from '../../typescript/index.ts';
import type { GodotClassRegistry } from '../../typings/godot-registry.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import { isOptionalMethod } from './optional-method.ts';
import { ANYTHING, ENGINE, FOREIGN, isStep, WORLD } from './place-names.ts';

/** `const` in Godot, and yet they run whatever they are given. */
export const RUNS_ITS_TARGET: ReadonlySet<string> = new Set([
  'call',
  'callv',
  'emit',
]);

/** They only note down what to do later, or whom to call. */
export const RUNS_NOTHING: ReadonlySet<string> = new Set([
  'add_to_group',
  'call_deferred',
  'connect',
  'disconnect',
  'queue_free',
  'set_deferred',
  'set_meta',
]);

/**
 * What they run is in the project, but nobody says which: the constructor of
 * whatever is in the scene, the getter of whatever has the name.
 */
export const RUNS_ONE_OF: ReadonlyMap<string, RegExp> = new Map([
  ['duplicate', /^new /],
  ['instantiate', /^new /],
  ['get', /^get |^_get$/],
  ['get_indexed', /^get |^_get$/],
]);

interface Summary {
  readonly writes: Set<string>;
  /** Keys of what it calls: `f`, `get x`, `set x`, `new C`, `engine f`. */
  readonly calls: Set<string>;
}

type Summaries = Map<string, Summary>;

function summaryOf(all: Summaries, key: string): Summary {
  let own = all.get(key);
  if (!own) all.set(key, (own = { writes: new Set(), calls: new Set() }));
  return own;
}

const isThis = (n: ts.Expression) => n.kind === ts.SyntaxKind.ThisKeyword;

const nameOf = (m: ts.ClassElement): string =>
  (m as { name?: ts.Node }).name?.getText() ?? '';

const members = new WeakMap<ts.Node, ReadonlyMap<string, ts.ClassElement>>();

/** The names a class declares, by what they are. */
function membersOf(
  node: ts.ClassLikeDeclaration,
): ReadonlyMap<string, ts.ClassElement> {
  let own = members.get(node);
  if (!own) {
    own = new Map(node.members.map((m) => [nameOf(m), m]));
    members.set(node, own);
  }
  return own;
}

/** Adds what `root`, a body or an initializer, does to `own`. */
function addBody(own: Summary, root: ts.Node, around: ts.Node): void {
  const locals = new Set<string>();
  around.forEachChild(function find(n): void {
    if (ts.isVariableDeclaration(n) || ts.isParameterDeclaration(n)) {
      locals.add(n.name.getText());
    }
    n.forEachChild(find);
  });
  const owner = ts.findAncestor(root, ts.isClassLikeDeclaration);
  const members = owner ? membersOf(owner) : new Map<string, ts.ClassElement>();
  const isStart = ts.isConstructorDeclaration(around);

  /** `this.hp` with nothing behind it: accessors can't be overridden. */
  const isPlainField = (n: ts.PropertyAccessExpression): boolean => {
    const member = isThis(n.expression) && members.get(n.name.text);
    return (
      !!member &&
      ts.isPropertyDeclaration(member) &&
      !member.initializer?.getText().startsWith('gd.getset')
    );
  };

  const write = (expr: ts.Expression, isLast = true): void => {
    const n = withoutOuterWrappers(expr);
    if (ts.isIdentifier(n)) {
      if (!locals.has(n.text)) own.writes.add(`f:${n.text}`);
    } else if (ts.isPropertyAccessExpression(n)) {
      const name = n.name.text;
      const isField = isPlainField(n);
      // An object being made is nobody else's yet.
      if (isField && isStart && isLast) return;
      own.writes.add(`f:${name}`);
      own.calls.add(`set ${name}`);
      if (!isField) own.calls.add(`engine set ${name}`);
      if (isThis(n.expression)) return;
      own.writes.add(WORLD);
      // A value like `Vector2` is written back whole.
      write(n.expression, false);
    } else if (ts.isElementAccessExpression(n)) {
      own.writes.add(WORLD);
      write(n.expression, false);
    } else if (isLast && !ts.isCallExpression(n)) {
      own.writes.add(ANYTHING);
    }
  };

  const call = (node: ts.CallExpression): void => {
    const callee = withoutOuterWrappers(node.expression);
    if (ts.isIdentifier(callee)) {
      if (locals.has(callee.text)) own.writes.add(ANYTHING);
      else own.calls.add(callee.text).add(`global ${callee.text}`);
    } else if (ts.isPropertyAccessExpression(callee)) {
      const name = callee.name.text;
      if (/^gd\b/.test(callee.getText())) {
        if (name === 'eval') own.writes.add(ANYTHING).add(FOREIGN);
        return;
      }
      const member = isThis(callee.expression) ? members.get(name) : undefined;
      if (member && !ts.isMethodDeclaration(member)) own.writes.add(ANYTHING);
      own.calls.add(name);
      if (!member) own.calls.add(`engine ${name}`);
      // `list.map(this.f)`. What a lambda does is in this function already.
      for (const arg of node.arguments) {
        const value = withoutOuterWrappers(arg);
        if (!ts.isArrowFunction(value)) own.calls.add(`callback ${name}`);
      }
    } else if (callee.kind === ts.SyntaxKind.SuperKeyword) {
      const [base] = owner ? baseOf(owner) : [];
      if (base) own.calls.add(`new ${base}`);
    } else {
      own.writes.add(ANYTHING);
    }
  };

  const visit = (n: ts.Node): void => {
    if (ts.isTypeNode(n)) return;
    if (
      ts.isBinaryExpression(n) &&
      isAssignmentOperator(n.operatorToken.kind)
    ) {
      write(n.left);
    } else if (isStep(n)) {
      write(n.operand);
    } else if (ts.isCallExpression(n)) {
      call(n);
    } else if (ts.isNewExpression(n)) {
      own.calls.add(`new ${lastName(n.expression.getText())}`);
    } else if (ts.isDeleteExpression(n)) {
      own.writes.add(WORLD);
    } else if (ts.isPropertyAccessExpression(n) && !isPlainField(n)) {
      own.calls.add(`get ${n.name.text}`);
    }
    n.forEachChild(visit);
  };
  visit(root);
}

/** `Enemy` of `Units.Enemy` and `Enemy<T>`; the text of anything else. */
export const lastName = (text: string): string =>
  /^(?:\w+\.)*(\w+)(?:<.*)?$/s.exec(text)?.[1] ?? text;

/** The name behind `extends`. */
function baseOf(node: ts.ClassLikeDeclaration): string[] {
  const clause = node.heritageClauses?.find(
    (h) => h.token === ts.SyntaxKind.ExtendsKeyword,
  );
  return clause?.types.map((type) => lastName(type.getText())) ?? [];
}

function addClass(all: Summaries, node: ts.ClassLikeDeclaration): void {
  const start = summaryOf(all, `new ${node.name?.text ?? ''}`);
  const own = node.members.find(ts.isConstructorDeclaration);
  // GDScript runs the parent's only through `super()`; TypeScript wants one.
  for (const base of baseOf(node)) start.calls.add(`new ${base}`);
  if (own) addBody(start, own, own);
  for (const m of node.members) {
    const name = nameOf(m);
    if (ts.isPropertyDeclaration(m)) {
      if (!m.initializer) continue;
      if (m.initializer.getText().startsWith('gd.getset')) {
        for (const part of ['get', 'set']) {
          addBody(summaryOf(all, `${part} ${name}`), m.initializer, m);
        }
      } else if (
        !m.modifiers?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword)
      ) {
        addBody(start, m.initializer, m);
      }
    } else if (ts.isMethodDeclaration(m)) {
      // `hook?(): void` can hold any function.
      if (isOptionalMethod(m)) summaryOf(all, name).writes.add(ANYTHING);
      else addBody(summaryOf(all, name), m, m);
    } else if (ts.isGetAccessorDeclaration(m)) {
      addBody(summaryOf(all, `get ${name}`), m, m);
    } else if (ts.isSetAccessorDeclaration(m)) {
      addBody(summaryOf(all, `set ${name}`), m, m);
    }
  }
}

function summariesIn(file: ts.SourceFile): Summaries {
  const all: Summaries = new Map();
  const visit = (n: ts.Node): void => {
    if (ts.isClassLikeDeclaration(n)) addClass(all, n);
    else if (ts.isFunctionDeclaration(n) && n.name) {
      addBody(summaryOf(all, n.name.text), n, n);
    }
    n.forEachChild(visit);
  };
  try {
    file.forEachChild(visit);
  } catch {
    // Nested too deep for the stack; its conversion is what reports that.
  }
  return all;
}

const inFile = new WeakMap<ts.SourceFile, Summaries>();

// ---- The engine ----

const engineNames = new WeakMap<GodotClassRegistry, Map<string, string>>();

/** What an engine method or property of this name may do: nothing is ''. */
function engineEffect(
  registry: GodotClassRegistry,
  name: string,
): string | undefined {
  let names = engineNames.get(registry);
  if (!names) {
    engineNames.set(registry, (names = new Map()));
    const add = (key: string, effect: string) => {
      const before = names!.get(key);
      if (before === undefined || before === '' || effect === ANYTHING) {
        names!.set(key, effect);
      }
    };
    for (const [owner, info] of Object.entries(registry.getData().classes)) {
      // Nothing a script calls by accident of a name.
      if (/^Editor|Server/.test(owner)) continue;
      const isValue = registry.isConstructor(owner);
      for (const method of info.methods) {
        const reads =
          info.constMethods?.includes(method) ||
          info.quietMethods?.includes(method);
        // A change in an engine object can emit a signal.
        const runs =
          RUNS_ITS_TARGET.has(method) &&
          /^(Object|Callable|Signal|Node)$/.test(owner);
        const changesOnlyItself = isValue || RUNS_NOTHING.has(method);
        add(
          method,
          runs ? ANYTHING : reads ? '' : changesOnlyItself ? WORLD : ANYTHING,
        );
      }
      for (const property of info.properties) {
        add(`set ${property}`, isValue ? WORLD : ANYTHING);
      }
    }
  }
  return names.get(name);
}

// ---- Following the calls ----

export interface FunctionEffects {
  /** The places a function of the project may write: `f`, `get x`, `new C`. */
  writesOf(key: string): ReadonlySet<string>;
  /** The places a method may write that nothing but its name is known of. */
  writesOfUnknown(method: string): ReadonlySet<string>;
  has(key: string): boolean;
  /** Everything it knows, for the cache. */
  describe(): string;
}

const inProgram = new WeakMap<ts.Program, FunctionEffects>();

export function functionEffects(
  program: ts.Program,
  registry: GodotClassRegistry | undefined,
): FunctionEffects {
  const known = inProgram.get(program);
  if (known) return known;
  const files: Summaries[] = [];
  for (const file of ts.getCodeFiles(program)) {
    if (file.isDeclarationFile) continue;
    let own = inFile.get(file);
    if (!own) inFile.set(file, (own = summariesIn(file)));
    files.push(own);
  }
  const all: Summaries = new Map();
  for (const own of files) {
    for (const [key, summary] of own) {
      const merged = summaryOf(all, key);
      for (const place of summary.writes) merged.writes.add(place);
      for (const callee of summary.calls) merged.calls.add(callee);
    }
  }
  /** What is called under a key that no function of the project has. */
  const outside = (key: string): string => {
    const [, kind, name] =
      /^(?:(engine set|engine|global|callback|get|set|new) )?(.*)$/s.exec(key)!;
    if (kind === 'get' || kind === 'set') return '';
    if (kind === 'callback')
      return registry?.runsCallback(name!) ? ANYTHING : '';
    if (kind === 'engine set') {
      return registry
        ? (engineEffect(registry, `set ${name}`) ?? '')
        : ANYTHING;
    }
    if (kind === 'engine') {
      const effect = registry && engineEffect(registry, name!);
      return effect ?? (all.has(name!) ? '' : FOREIGN);
    }
    if (kind === 'global') {
      if (all.has(name!) || registry?.isConstructor(name!)) return '';
      return registry?.isGlobalFunction(name!) ? ENGINE : FOREIGN;
    }
    if (kind === 'new') return registry?.hasClass(name!) ? '' : FOREIGN;
    return ''; // a plain name: `engine` or `global` says it
  };
  const oneOf = new Map<string, string[]>();
  for (const [method, names] of RUNS_ONE_OF) {
    oneOf.set(
      `engine ${method}`,
      [...all.keys()].filter((key) => names.test(key)),
    );
  }
  const callsOf = (key: string): Iterable<string> =>
    oneOf.get(key) ?? all.get(key)?.calls ?? [];

  // First what may run anything, from the end of the calls to their start.
  const callers = new Map<string, string[]>();
  const open = new Set<string>();
  const foreign = new Set<string>();
  const reached = new Set(all.keys());
  for (const key of reached) {
    const own = all.get(key)?.writes;
    const places = own ?? new Set([outside(key)]);
    if (places.has(FOREIGN)) foreign.add(key);
    if (places.has(FOREIGN) || places.has(ANYTHING)) open.add(key);
    for (const callee of callsOf(key)) {
      reached.add(callee);
      const list = callers.get(callee);
      if (list) list.push(key);
      else callers.set(callee, [key]);
    }
  }
  for (const set of [open, foreign]) {
    for (const key of set) for (const by of callers.get(key) ?? []) set.add(by);
  }

  const results = new Map<string, ReadonlySet<string>>();
  const writesOf = (key: string): ReadonlySet<string> => {
    let writes = results.get(key);
    if (writes) return writes;
    const found = new Set<string>();
    if (open.has(key)) {
      found.add(ANYTHING);
      if (foreign.has(key)) found.add(FOREIGN);
    } else {
      const seen = new Set([key]);
      for (const next of seen) {
        const done = results.get(next);
        for (const place of done ?? all.get(next)?.writes ?? [outside(next)]) {
          if (place) found.add(place);
        }
        if (!done) for (const callee of callsOf(next)) seen.add(callee);
      }
      // A name that comes up here for the first time, by itself.
      if (found.has(FOREIGN)) writes = new Set([ANYTHING, FOREIGN]);
      else if (found.has(ANYTHING)) writes = new Set([ANYTHING]);
    }
    writes ??= found;
    results.set(key, writes);
    return writes;
  };
  const effects: FunctionEffects = {
    writesOf,
    writesOfUnknown: (method) =>
      new Set([...writesOf(method), ...writesOf(`engine ${method}`)]),
    has: (key) => all.has(key),
    describe: () =>
      [...all.keys()]
        .sort()
        .map((key) => `${key}: ${[...writesOf(key)].sort().join(' ')}`)
        .join('\n'),
  };
  inProgram.set(program, effects);
  return effects;
}
