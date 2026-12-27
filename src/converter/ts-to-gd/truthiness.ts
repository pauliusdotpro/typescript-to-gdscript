/**
 * What counts as true. An empty array or dictionary and a zero vector are
 * false in GDScript and true in JavaScript, where only `null` is false among
 * objects. So a value that is one of these or `null` is compared with `null`.
 * One that is never `null` makes a condition that is always true, which is
 * what nobody who writes it means: an error.
 */
import * as ts from '../../typescript/index.ts';
import { isNumberType } from '../common/number-type.ts';
import { isPlainObjectType } from './access-rewrite.ts';
import { isAssigned } from './number-variable.ts';
import { isArrayLikeType } from './diagnostics.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { emitChainCondition, openLink } from './optional-chain.ts';
import { atom, infix, Prec, prefix, type GdExpr } from './precedence.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitLogicalTest } from './value-operators.ts';

/** A test and its opposite. */
export interface Test {
  readonly yes: GdExpr;
  readonly no: GdExpr;
}

const NULL = atom('null');
const NULLISH = ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;
const UNKNOWN = ts.TypeFlags.Any | ts.TypeFlags.Unknown;
const PRIMITIVE = ts.TypeFlags.StringLike | ts.TypeFlags.BooleanLike;

export const isNotNull = (value: GdExpr): Test => ({
  yes: infix('!=', value, NULL),
  no: infix('==', value, NULL),
});

const isTrue = (value: GdExpr): Test => ({
  yes: value,
  no: prefix(Prec.Not, 'not ', value),
});

/** Values with the same `false` in both languages, and functions. */
const NOT_EMPTY = /^(String|Callable|Function|CallableFunction)/;

type Kind = 'array' | 'dictionary' | 'value';

/** What an empty one of is false in GDScript, though it is an object. */
function emptyKind(t: TransformerDelegate, type: ts.Type): Kind | null {
  const { checker, registry } = t.ctx;
  if (isArrayLikeType(type, checker)) return 'array';
  const name = type.getSymbol()?.name ?? '';
  if (type.getAliasSymbol()?.name === 'Dictionary') return 'dictionary';
  if (registry?.isConstructor(name) && !NOT_EMPTY.test(name)) {
    return /Array$/.test(name)
      ? 'array'
      : name === 'Dictionary'
        ? 'dictionary'
        : 'value';
  }
  return !NOT_EMPTY.test(name) && isPlainObjectType(type, checker, registry)
    ? 'dictionary'
    : null;
}

/** A read that gives nothing for a missing key, whatever its type says. */
function mayBeMissing(t: TransformerDelegate, expr: ts.Expression): boolean {
  const node = withoutOuterWrappers(expr);
  if (ts.isElementAccessExpression(node)) return true;
  if (ts.isPropertyAccessExpression(node)) {
    return !t.ctx.checker.getSymbolAtLocation(node.name);
  }
  if (!ts.isIdentifier(node)) return false;
  const d = ts.getValueDeclaration(t.ctx.checker.getSymbolAtLocation(node));
  return (
    !!d &&
    ts.isVariableDeclaration(d) &&
    !d.type &&
    !!d.initializer &&
    mayBeMissing(t, d.initializer)
  );
}

const ALWAYS_TRUE: Record<Kind, string> = {
  array:
    'An array is always true in JavaScript, and true when it is not empty in ' +
    'Godot. Write what you mean: `!list.is_empty()`.',
  dictionary:
    'An object is always true in JavaScript, while Godot takes its Dictionary ' +
    'for false when it is empty. Write what you mean: `!dict.is_empty()`, ' +
    'or give the type a `| null`.',
  value:
    'is always true in JavaScript, and false when it is ' +
    'zero in Godot. Write what you mean: ',
};

/** What a condition that is always true has to say, and what to write. */
function alwaysTrue(
  t: TransformerDelegate,
  expr: ts.Expression,
  kind: Kind,
  type: ts.Type,
): string {
  if (kind !== 'value') return ALWAYS_TRUE[kind];
  const node = withoutOuterWrappers(expr);
  const name = type.getSymbol()?.name ?? '';
  const text = node.getText().replace(/\s+/g, ' ');
  if (name === 'Signal') {
    const meant = propertyOfSignal(t, node);
    return (
      `\`${text}\` is a signal, which is always true. ` +
      (meant
        ? `Did you mean \`${meant}\`?`
        : 'Connect a function to it, or `await` it.')
    );
  }
  if (name === 'RID') {
    return (
      'An `RID` is always true in JavaScript, and false when it is empty in ' +
      `Godot. Write \`${text}.is_valid()\`.`
    );
  }
  const hasZero = t.ctx.registry?.getClass(name)?.constants?.includes('ZERO');
  const empty = hasZero ? `${name}.ZERO` : `${name}()`;
  return `A \`${name}\` ${ALWAYS_TRUE.value}\`${text} !== ${empty}\`.`;
}

/** `button.button_pressed` for the signal `button.pressed`. */
function propertyOfSignal(
  t: TransformerDelegate,
  node: ts.Expression,
): string | null {
  if (!ts.isPropertyAccessExpression(node)) return null;
  const { checker } = t.ctx;
  const signal = node.name.text;
  const found = checker
    .getTypeAtLocation(node.expression)
    .getProperties()
    .filter(
      ({ name }) => name.endsWith(`_${signal}`) || name === `is_${signal}`,
    )
    .find((p) => {
      const type = checker.getTypeOfSymbolAtLocation(p, node);
      const [call] = ts.getCallSignatures(type);
      const value = call ? call.getReturnType() : type;
      return !!(value.flags & ts.TypeFlags.BooleanLike);
    });
  if (!found) return null;
  const isMethod =
    ts.getCallSignatures(checker.getTypeOfSymbolAtLocation(found, node))
      .length > 0;
  return `${node.expression.getText()}.${found.name}${isMethod ? '()' : ''}`;
}

const MIXED =
  'Whether this is true differs between JavaScript and Godot for one part of ' +
  'its type: an empty array or dictionary and a zero vector are false in ' +
  'Godot only. Compare it with what you mean.';

/**
 * The type of an expression. A local typed `any` or `object` still is what it was
 * made from, until it gets something else.
 */
export function knownType(
  checker: ts.TypeChecker,
  expr: ts.Expression,
): ts.Type {
  const type = checker.getTypeAtLocation(expr);
  const isOpen =
    type.flags &
    (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.NonPrimitive);
  const node = withoutOuterWrappers(expr);
  if (!isOpen || !ts.isIdentifier(node)) return type;
  const d = ts.getValueDeclaration(checker.getSymbolAtLocation(node));
  return d &&
    ts.isVariableDeclaration(d) &&
    d.initializer &&
    d.type &&
    !!ts.findAncestor(d, ts.isFunctionLike) &&
    (ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const || !isAssigned(d))
    ? checker.getTypeAtLocation(withoutOuterWrappers(d.initializer))
    : type;
}

const membersOf = (type: ts.Type): readonly ts.Type[] =>
  type.isUnionType() ? type.getTypes() : [type];

/** The type a variable or field was declared with; none for anything else. */
export function declaredMembers(
  checker: ts.TypeChecker,
  expr: ts.Expression,
): readonly ts.Type[] {
  const node = withoutOuterWrappers(expr);
  const name = ts.isPropertyAccessExpression(node) ? node.name : node;
  if (!ts.isIdentifier(name)) return [];
  const symbol = checker.getSymbolAtLocation(name);
  return symbol ? membersOf(checker.getTypeOfSymbol(symbol)) : [];
}

/** The test for a value that `node` gave. */
export function testOf(
  t: TransformerDelegate,
  node: ts.Expression,
  value: GdExpr,
): Test {
  const isThere = (m: ts.Type) => !(m.flags & NULLISH);
  const declared = declaredMembers(t.ctx.checker, node);
  let some = membersOf(knownType(t.ctx.checker, node));
  // What TypeScript has narrowed a field to, a call may have changed since.
  const canBeNull = !some.every(isThere) || !declared.every(isThere);
  some = some.filter(isThere);
  if (some.length === 0) some = declared.filter(isThere);
  if (some.some((m) => m.flags & UNKNOWN)) return isTrue(value);
  const kinds = some.map((m) => emptyKind(t, m));
  const kind = kinds.find((k) => k !== null);
  if (!kind) return isTrue(value);
  if (some.some((m) => m.flags & PRIMITIVE || isNumberType(m))) {
    t.addDiagnostic(node, 'error', MIXED);
    return isTrue(value);
  }
  const isAlwaysTrue =
    !canBeNull &&
    !kinds.includes(null) &&
    isStrict(t) &&
    !mayBeMissing(t, node);
  if (isAlwaysTrue) {
    const type = some[kinds.indexOf(kind)]!;
    t.addDiagnostic(node, 'error', alwaysTrue(t, node, kind, type));
  }
  return isNotNull(value);
}

/** Whether types say where a `null` can be. */
function isStrict(t: TransformerDelegate): boolean {
  const { strict, strictNullChecks } = t.ctx.program.getCompilerOptions();
  return strictNullChecks ?? strict ?? false;
}

/** An expression of which only counts whether it is true. */
export const emitCondition = (
  t: TransformerDelegate,
  node: ts.Expression,
): GdExpr => emitTest(t, node).yes;

export function emitTest(t: TransformerDelegate, node: ts.Expression): Test {
  if (ts.isParenthesizedExpression(node)) {
    const { yes } = emitTest(t, node.expression);
    return isTrue(yes.isKept ? yes : atom(`(${yes.text})`));
  }
  const inner = withoutOuterWrappers(node);
  if (inner !== node) return emitTest(t, inner);
  if (
    ts.isBinaryExpression(node) &&
    (node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
  ) {
    return isTrue(emitLogicalTest(t, node));
  }
  const link = openLink(t, node);
  if (link) {
    const test = (rest: GdExpr) => testOf(t, node, rest).yes;
    return isTrue(emitChainCondition(t, node, link, test));
  }
  return testOf(t, node, t.emitGdExpr(node));
}
