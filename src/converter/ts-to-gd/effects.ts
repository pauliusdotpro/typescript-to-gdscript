/**
 * What an expression reads and writes, as sets of places (`places.ts`). Two
 * expressions can change places when neither writes what the other reads or
 * writes.
 */
import * as ts from '../../typescript/index.ts';
import {
  gdClassSpelling,
  isAmbient,
  isRenamedAwayClassName,
  resolvedDeclarations,
} from '../common/gd-names.ts';
import {
  isAssignmentOperator,
  withoutOuterWrappers,
} from './operator-tokens.ts';
import {
  functionEffects,
  lastName,
  RUNS_ITS_TARGET,
  RUNS_NOTHING,
  RUNS_ONE_OF,
} from './function-effects.ts';
import { ANYTHING, ENGINE, FOREIGN, isStep, WORLD } from './place-names.ts';
import { placesOf, runsAccessor } from './places.ts';
import type { TransformerDelegate } from './transformer-types.ts';

export interface Effects {
  readonly reads: ReadonlySet<string>;
  readonly writes: ReadonlySet<string>;
}

const NO_PLACES: ReadonlySet<string> = new Set();
export const PURE: Effects = { reads: NO_PLACES, writes: NO_PLACES };

export const isPure = (e: Effects): boolean =>
  e.reads.size + e.writes.size === 0;

const isShared = (place: string) => !/^[lu]:/.test(place);
const isNeverAssigned = (place: string) => place.startsWith('u:');

function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  if (a.has('**') || b.has('**')) return true;
  if (a.has(ANYTHING) && [...b].some(isShared)) return true;
  if (b.has(ANYTHING) && [...a].some(isShared)) return true;
  if (a.has(FOREIGN) && [...b].some(isNeverAssigned)) return true;
  if (b.has(FOREIGN) && [...a].some(isNeverAssigned)) return true;
  return [...a].some((p) => b.has(p));
}

/** What reads fields and objects doesn't see a random number being drawn. */
const isSeen = (writes: ReadonlySet<string>, reads: ReadonlySet<string>) =>
  !(writes.size === 1 && writes.has(ENGINE) && !reads.has(ENGINE)) &&
  overlap(writes, reads);

export function conflict(a: Effects, b: Effects): boolean {
  return (
    overlap(a.writes, b.writes) ||
    isSeen(a.writes, b.reads) ||
    isSeen(b.writes, a.reads)
  );
}

export function writesPlace(e: Effects, place: string): boolean {
  if (place.endsWith('@')) {
    // `l:x@`, wherever it is declared.
    const name = place.slice(1);
    return [...e.writes].some((p) => p === '**' || p.startsWith(name, 1));
  }
  return overlap(new Set([place]), e.writes);
}

export function union(...all: readonly Effects[]): Effects {
  const some = all.filter((e) => !isPure(e));
  if (some.length === 0) return PURE;
  if (some.length === 1) return some[0]!;
  return {
    reads: new Set(some.flatMap((e) => [...e.reads])),
    writes: new Set(some.flatMap((e) => [...e.writes])),
  };
}

const reads = (...places: readonly string[]): Effects => ({
  reads: new Set(places),
  writes: NO_PLACES,
});
const writes = (...places: readonly string[]): Effects => ({
  reads: NO_PLACES,
  writes: new Set(places),
});
const RUNS_CODE: Effects = {
  reads: new Set([ANYTHING]),
  writes: new Set([ANYTHING]),
};
/** Code in GDScript, or whatever happens while something waits. */
const RUNS_FOREIGN_CODE: Effects = {
  reads: new Set([ANYTHING]),
  writes: new Set([ANYTHING, FOREIGN]),
};
const TOUCHES: Effects = {
  reads: new Set([ANYTHING]),
  writes: new Set([WORLD]),
};
const USES_ENGINE: Effects = {
  reads: new Set([ANYTHING, ENGINE]),
  writes: new Set([ENGINE]),
};

/** A function of the project: `f`, `get x`, `set x` or `new C`. */
function ownFunction(t: TransformerDelegate, key: string): Effects {
  const { program, registry } = t.ctx;
  const effects = functionEffects(program, registry);
  if (!effects.has(key) && !key.startsWith('engine ')) return RUNS_CODE;
  return { reads: RUNS_CODE.reads, writes: effects.writesOf(key) };
}

const known = new WeakMap<ts.Node, Effects>();

export function effectsOf(t: TransformerDelegate, node: ts.Node): Effects {
  let e = known.get(node);
  if (!e) known.set(node, (e = find(t, node)));
  return e;
}

// ---- Writes ----

function targetEffects(t: TransformerDelegate, node: ts.Expression): Effects {
  const n = withoutOuterWrappers(node);
  if (ts.isIdentifier(n)) {
    const places = placesOf(t, n);
    return places.length > 0 ? writes(...places) : writes('**');
  }
  if (ts.isPropertyAccessExpression(n)) {
    const places = placesOf(t, n);
    // Setting a property of the engine can emit a signal.
    const own =
      places.length === 0
        ? writes(WORLD, `f:${n.name.text}`)
        : places.includes(ANYTHING)
          ? runsAccessor(t, n, 'set')
            ? ownFunction(t, `set ${n.name.text}`)
            : writes(...places)
          : isEngineProperty(t, n)
            ? RUNS_CODE
            : writes(...places);
    // `this.pos.x = 1` writes `pos` back.
    return union(effectsOf(t, n.expression), own, writeBack(t, n.expression));
  }
  if (ts.isElementAccessExpression(n)) {
    return union(
      effectsOf(t, n.expression),
      effectsOf(t, n.argumentExpression),
      writes(WORLD),
      writeBack(t, n.expression),
    );
  }
  return RUNS_CODE;
}

function writeBack(t: TransformerDelegate, base: ts.Expression): Effects {
  return isValueType(t, base) ? targetEffects(t, base) : PURE;
}

/**
 * Vector2 and the like: copied, and written back whole. What nobody typed may
 * be one.
 */
export function isValueType(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  const type = t.ctx.checker.getTypeAtLocation(node);
  return (type.isUnionType() ? type.getTypes() : [type]).some((m) => {
    if (m.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return true;
    const name = m.getSymbol()?.name;
    return (
      !!name &&
      !!t.ctx.registry?.isConstructor(name) &&
      !/^(Array|Dictionary|Packed)/.test(name)
    );
  });
}

/** A property of an engine object, not of a value like `Vector2`. */
function isEngineProperty(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression,
): boolean {
  const owner = ownerOf(t, resolvedDeclarations(t.ctx.checker, node.name)[0]);
  return owner !== null && !t.ctx.registry?.isConstructor(owner);
}

// ---- Calls ----

/** The Godot class a member of the typings belongs to. */
function ownerOf(
  t: TransformerDelegate,
  d: ts.Declaration | undefined,
): string | null {
  const parent = d?.parent;
  if (!d || !parent || !isAmbient(d)) return null;
  if (!ts.isInterfaceDeclaration(parent) && !ts.isClassDeclaration(parent)) {
    return null;
  }
  const name = parent.name?.text;
  if (!name) return null;
  // TypeScript's `Object` is a dictionary.
  if (isRenamedAwayClassName(name)) return 'Dictionary';
  const spelled = gdClassSpelling(name, [parent]);
  return t.ctx.registry?.hasClass(spelled) ? spelled : null;
}

/** `Color.from_hsv(…)`, which the typings have on `ColorConstructor`. */
function makesValue(t: TransformerDelegate, d: ts.Declaration): boolean {
  const { parent } = d;
  const name = ts.isInterfaceDeclaration(parent) ? parent.name.text : '';
  const [, type] = /^(\w+)Constructor$/.exec(name) ?? [];
  return !!type && !!t.ctx.registry?.isConstructor(type);
}

function methodEffects(
  t: TransformerDelegate,
  node: ts.CallExpression,
  callee: ts.PropertyAccessExpression,
): Effects {
  const { registry, checker } = t.ctx;
  const method = callee.name.text;
  const decls = resolvedDeclarations(checker, callee.name);
  if (decls.length === 0) {
    const effects = functionEffects(t.ctx.program, registry);
    return {
      reads: RUNS_CODE.reads,
      writes: registry?.runsCallback(method)
        ? RUNS_CODE.writes
        : effects.writesOfUnknown(method),
    };
  }
  if (!decls.every(isAmbient)) {
    return decls.every(ts.isMethodDeclaration)
      ? ownFunction(t, method)
      : RUNS_CODE;
  }
  if (makesValue(t, decls[0]!)) return PURE;
  let owner = ownerOf(t, decls[0]);
  // The typings of a scene spell `get_node` once more, for its own nodes.
  if (owner === null && registry?.onlyReads('Node', method)) owner = 'Node';
  if (owner === null || !registry) {
    // The method of an array, a string or a `Record`, in TypeScript's words.
    const parent = decls[0]!.parent;
    const name = ts.isInterfaceDeclaration(parent) ? parent.name.text : '';
    const [kind] = /String|Dictionary|Callable|Function|Array/.exec(name) ?? [];
    if (!kind) return RUNS_FOREIGN_CODE;
    owner = kind === 'Function' ? 'Callable' : kind;
  }
  const isValue = !!registry?.isConstructor(owner);
  if (
    RUNS_ITS_TARGET.has(method) &&
    !/^(Array|Dictionary|String)/.test(owner)
  ) {
    return RUNS_CODE;
  }
  // What it changes in an engine object may emit a signal.
  const isConst = !!registry?.onlyReads(owner, method);
  if (RUNS_ONE_OF.has(method) && !isValue)
    return ownFunction(t, `engine ${method}`);
  if (!isConst && !isValue)
    return RUNS_NOTHING.has(method) ? TOUCHES : RUNS_CODE;
  if (owner === 'Array' && registry?.runsCallback(method)) return RUNS_CODE;
  return isConst ? reads(ANYTHING) : TOUCHES;
}

function callEffects(
  t: TransformerDelegate,
  node: ts.CallExpression | ts.NewExpression,
): Effects {
  const callee = withoutOuterWrappers(node.expression);
  const { registry, checker } = t.ctx;
  const text = callee.getText();
  if (text.startsWith('gd.')) {
    // GDScript has no assignment in an expression, so it can't change a local.
    return text === 'gd.eval'
      ? { reads: new Set(['**']), writes: RUNS_FOREIGN_CODE.writes }
      : PURE;
  }
  if (ts.isNewExpression(node)) {
    const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
    const decls = resolvedDeclarations(checker, name);
    if (decls.length > 0 && decls.every(isAmbient)) {
      const engine = gdClassSpelling(name.getText(), decls);
      return registry && !registry.hasClass(engine) ? RUNS_FOREIGN_CODE : PURE;
    }
    const own = decls.find(ts.isClassDeclaration)?.name?.text;
    return ownFunction(t, `new ${own ?? lastName(callee.getText())}`);
  }
  if (ts.isIdentifier(callee)) {
    const decls = resolvedDeclarations(checker, callee);
    const [own] = decls;
    if (own && ts.isFunctionDeclaration(own) && own.name && !isAmbient(own)) {
      return ownFunction(t, own.name.text);
    }
    if (decls.length === 0 || !decls.every(isAmbient)) return RUNS_CODE;
    if (registry?.isConstructor(callee.text)) return PURE;
    return registry && !registry.isGlobalFunction(callee.text)
      ? RUNS_FOREIGN_CODE
      : USES_ENGINE;
  }
  return ts.isPropertyAccessExpression(callee) && ts.isCallExpression(node)
    ? methodEffects(t, node, callee)
    : RUNS_CODE;
}

// ---- Expressions ----

function find(t: TransformerDelegate, node: ts.Node): Effects {
  if (ts.isTypeNode(node) || ts.isFunctionLike(node)) return PURE;
  if (ts.isIdentifier(node)) return reads(...placesOf(t, node));
  if (ts.isPropertyAccessExpression(node)) {
    const places = placesOf(t, node);
    const own =
      places.includes(ANYTHING) && runsAccessor(t, node, 'get')
        ? ownFunction(t, `get ${node.name.text}`)
        : reads(...places);
    return union(effectsOf(t, node.expression), own);
  }
  if (
    ts.isBinaryExpression(node) &&
    isAssignmentOperator(node.operatorToken.kind)
  ) {
    const read =
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken
        ? PURE
        : effectsOf(t, node.left);
    return union(targetEffects(t, node.left), read, effectsOf(t, node.right));
  }
  if (isStep(node)) {
    return union(targetEffects(t, node.operand), effectsOf(t, node.operand));
  }
  const parts: Effects[] = [];
  if (ts.isAwaitExpression(node)) parts.push(RUNS_FOREIGN_CODE);
  if (ts.isDeleteExpression(node)) parts.push(writes(WORLD));
  if (ts.isElementAccessExpression(node)) parts.push(reads(WORLD));
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
    parts.push(callEffects(t, node));
  }
  node.forEachChild((child) => {
    // `{ name: value }` names nothing that is read.
    const isKey = ts.isPropertyAssignment(node) && child === node.name;
    if (!isKey || ts.isComputedPropertyName(child)) {
      parts.push(effectsOf(t, child));
    }
  });
  return union(...parts);
}
