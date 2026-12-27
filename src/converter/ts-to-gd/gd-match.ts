/**
 * `gd.match(...)` -> GDScript `match`, and the TS-side pattern
 * language it shares with `switch` -> `match`.
 *
 * Split from `gd-helpers.ts` to keep that file under the 500-line cap;
 * this is the one `gd.*` helper that carries a whole statement form
 * rather than rewriting a single expression.
 */
import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { emitGivenBoxes } from './capture-boxes.ts';
import { emitPropertyKey } from './dictionary-keys.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { getEnclosingClass, isShadowedByLocal } from './own-class-ref.ts';
import { infix } from './precedence.ts';
import {
  guardOf,
  mayMeetNumber,
  numberPatterns,
  subjectOf,
  type Subject,
} from './switch.ts';
import { emitClosed } from './prelude.ts';
import { emitCondition } from './truthiness.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { valueKinds } from './value-kind.ts';
import { isLocalRenamed, localName } from './accessor-field.ts';

// ---- gd.match() -> match ----

export function isGdMatchCall(node: ts.Expression): boolean {
  if (!ts.isCallExpression(node)) return false;
  if (!ts.isPropertyAccessExpression(node.expression)) return false;
  const obj = node.expression.expression;
  return (
    ts.isIdentifier(obj) &&
    obj.text === 'gd' &&
    node.expression.name.text === 'match'
  );
}

const CASES_ERROR =
  '`gd.match` takes an inline array of cases: objects, or arrow functions returning one';
const CASE_MEMBER_ERROR =
  'A `gd.match` case holds only `match`, `matchMany`, `when` and `do`, written out as `key: value`';
const CASE_PATTERN_ERROR =
  'A `gd.match` case needs either `match: pattern` or `matchMany: [patterns]`';
const CASE_DO_ERROR =
  '`do` must be an inline arrow function or method. Wrap a callback: `do: () => handler()`';

export function visitGdMatchStatement(
  t: TransformerDelegate,
  node: ts.CallExpression,
): void {
  const [valueExpr, casesExpr] = node.arguments;
  if (!valueExpr || !casesExpr || !ts.isArrayLiteralExpression(casesExpr)) {
    t.addDiagnostic(node, 'error', CASES_ERROR);
    return;
  }

  const pos = t.getLineAndCol(node);
  t.emitter.writeLine(
    `match ${t.emitExpression(valueExpr)}:`,
    pos.line,
    pos.col,
  );
  t.emitter.indent();
  const subject = subjectOf(t, valueExpr);
  for (const element of casesExpr.elements) {
    emitGdMatchCase(t, element, subject);
  }
  t.emitter.dedent();
}

/** What a case object says, whichever form it was written in. */
interface GdMatchCase {
  match?: ts.Expression;
  matchMany?: ts.Expression;
  when?: ts.Expression;
  doMember?: ts.Node;
  body?: ts.ConciseBody;
}

/**
 * Emit one branch: `{ match, do }`, or `(bindings) => ({ match, when, do })`
 * for pattern bindings. A case either goes out whole or is reported: a
 * branch that vanishes, or keeps only part of itself, matches differently
 * and Godot accepts the result.
 */
function emitGdMatchCase(
  t: TransformerDelegate,
  element: ts.Expression,
  subject: Subject,
): void {
  const inner = withoutOuterWrappers(element);
  const arrow = ts.isArrowFunction(inner) ? inner : undefined;
  const source = arrow ? arrow.body : inner;
  const obj = ts.isBlock(source) ? source : withoutOuterWrappers(source);
  if (!ts.isObjectLiteralExpression(obj)) {
    t.addDiagnostic(element, 'error', CASES_ERROR);
    return;
  }

  const parts = readGdMatchCase(t, obj);
  const bindings =
    arrow && new Set(arrow.parameters.map((p) => p.name.getText()));
  const written = casePatterns(parts);
  if (written === null) {
    t.addDiagnostic(obj, 'error', CASE_PATTERN_ERROR);
    return;
  }

  const pos = t.getLineAndCol(element);
  const head = emitCaseHead(t, subject, written, parts.when, bindings);
  t.emitter.writeLine(`${head}:`, pos.line, pos.col);
  t.emitter.indent();
  if (arrow) {
    emitGivenBoxes(
      t,
      arrow.parameters.map((p) => p.name),
    );
  }
  emitCaseBody(t, parts, obj, pos);
  t.emitter.dedent();
}

function readGdMatchCase(
  t: TransformerDelegate,
  obj: ts.ObjectLiteralExpression,
): GdMatchCase {
  const parts: GdMatchCase = {};
  for (const prop of obj.properties) {
    const name = ts.getNameOfDeclaration(prop)?.getText();
    if (ts.isMethodDeclaration(prop) && name === 'do') {
      parts.doMember = prop;
      parts.body = prop.body;
    } else if (!ts.isPropertyAssignment(prop)) {
      t.addDiagnostic(prop, 'error', CASE_MEMBER_ERROR);
    } else if (name === 'do') {
      parts.doMember = prop;
      const fn = withoutOuterWrappers(prop.initializer);
      if (ts.isArrowFunction(fn)) parts.body = fn.body;
    } else if (name === 'match') {
      parts.match = prop.initializer;
    } else if (name === 'matchMany') {
      parts.matchMany = prop.initializer;
    } else if (name === 'when') {
      parts.when = prop.initializer;
    } else {
      t.addDiagnostic(prop, 'error', CASE_MEMBER_ERROR);
    }
  }
  return parts;
}

/** The patterns a case names, or null when it names none. */
function casePatterns(parts: GdMatchCase): readonly ts.Expression[] | null {
  if (parts.match && parts.matchMany) return null;
  if (parts.match) return [parts.match];
  const many = parts.matchMany && withoutOuterWrappers(parts.matchMany);
  return many && ts.isArrayLiteralExpression(many) ? [...many.elements] : null;
}

/**
 * The patterns and the guard of a branch. A number is found whichever kind it
 * is, as in a `switch`.
 */
function emitCaseHead(
  t: TransformerDelegate,
  subject: Subject,
  written: readonly ts.Expression[],
  when: ts.Expression | undefined,
  bindings: Set<string> | undefined,
): string {
  const isNumber = (e: ts.Expression) =>
    !(ts.isIdentifier(e) && bindings?.has(e.text)) &&
    mayMeetNumber(t, subject, e);
  const patterns = written.map((e) =>
    isNumber(e)
      ? numberPatterns(t, subject, e)
      : nestedPatterns(t, subject, e, bindings),
  );
  if (patterns.every((p) => p !== null)) {
    const guard = when
      ? ` when ${emitClosed(t, when, () => emitCondition(t, when))}`
      : '';
    return `${[...new Set(patterns.flat())].join(', ')}${guard}`;
  }
  // `var value when value == limit`, next to other patterns that can't be one.
  if (!written.every(isNumber)) {
    return written.map((e) => emitMatchPatternExpr(t, e, bindings)).join(', ');
  }
  const guard = emitClosed(t, when ?? written[0]!, () => {
    const test = guardOf(t, subject, written);
    return when ? infix('and', test, emitCondition(t, when)) : test;
  });
  return `var ${subject.name} when ${guard}`;
}

/**
 * `{"kind": 1}, {"kind": 1.0}` where nothing tells which one it is. Several
 * numbers would take too many patterns, and names can't go into two.
 */
function nestedPatterns(
  t: TransformerDelegate,
  subject: Subject,
  node: ts.Expression,
  bindings: Set<string> | undefined,
): string[] {
  const type = t.ctx.checker.getTypeAtLocation(subject.node);
  const numbers =
    valueKinds(t, type).has('unknown') && !bindings?.size
      ? nestedNumbers(node)
      : [];
  const [number, ...others] = numbers;
  if (!number || others.length > 0) {
    return [emitMatchPatternExpr(t, node, bindings)];
  }
  return numberPatterns(t, subject, number)!.map((text) =>
    emitMatchPatternExpr(t, node, bindings, true, new Map([[number, text]])),
  );
}

/** The number literals inside an array or a dictionary pattern. */
function nestedNumbers(node: ts.Expression): ts.Expression[] {
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.flatMap(nestedNumbers);
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.flatMap((p) =>
      ts.isPropertyAssignment(p) ? nestedNumbers(p.initializer) : [],
    );
  }
  const digits = ts.isPrefixUnaryExpression(node) ? node.operand : node;
  return ts.isNumericLiteral(digits) ? [node] : [];
}

/**
 * An expression body becomes the branch's statement: `gd.match` discards
 * what `do` returns, so `do: () => f()` is `f()` and takes no `return`.
 * A `do` that is not written inline has no body to put here.
 */
function emitCaseBody(
  t: TransformerDelegate,
  parts: GdMatchCase,
  obj: ts.ObjectLiteralExpression,
  pos: { line: number; col: number },
): void {
  const mark = t.emitter.mark();
  if (!parts.body) {
    t.addDiagnostic(parts.doMember ?? obj, 'error', CASE_DO_ERROR);
  } else if (ts.isBlock(parts.body)) {
    t.visitBlock(parts.body);
  } else {
    t.emitExpressionAsStatement(parts.body);
  }
  if (!t.emitter.hasCodeSince(mark)) {
    t.emitter.writeLine('pass', pos.line, pos.col);
  }
}

/**
 * Convert a TS expression to a GDScript match pattern.
 * @param bindings - Set of variable names that should be emitted as `var name` pattern bindings
 * @param wildcardUndefined - Whether a bare `undefined` spells the `_`
 *   wildcard. True for `gd.match`, whose TS-side pattern language says
 *   it that way (it is what the GD→TS direction emits for `_`). False
 *   for a `switch` case, whose label is an ordinary TS expression:
 *   there `undefined` is restricted like anywhere else, and reading it
 *   as `_` would turn one branch into a catch-all and every branch
 *   below it into dead code, silently.
 * @param known - Parts that are spelled already
 */
export function emitMatchPatternExpr(
  t: TransformerDelegate,
  node: ts.Expression,
  bindings?: Set<string>,
  wildcardUndefined = true,
  known?: ReadonlyMap<ts.Node, string>,
): string {
  const spelled = known?.get(node);
  if (spelled !== undefined) return spelled;

  // undefined -> _ (wildcard)
  if (wildcardUndefined && ts.isIdentifier(node) && node.text === 'undefined') {
    return '_';
  }

  // Binding variable: becomes `var name`
  if (bindings && ts.isIdentifier(node) && bindings.has(node.text)) {
    return `var ${localName(t, node)}`;
  }

  // Array literal -> array pattern
  if (ts.isArrayLiteralExpression(node)) {
    const elements: string[] = [];
    for (const el of node.elements) {
      // ...[] -> .. (open ending)
      if (ts.isSpreadElement(el)) {
        elements.push('..');
        continue;
      }
      elements.push(
        emitMatchPatternExpr(t, el, bindings, wildcardUndefined, known),
      );
    }
    return `[${elements.join(', ')}]`;
  }

  // Object literal -> dictionary pattern
  if (ts.isObjectLiteralExpression(node)) {
    const entries: string[] = [];
    let hasSpread = false;
    for (const prop of node.properties) {
      if (ts.isSpreadAssignment(prop)) {
        // ...{} -> ..
        hasSpread = true;
        continue;
      }
      if (ts.isPropertyAssignment(prop)) {
        const key = emitPropertyKey(t, prop.name, node);
        const val = emitMatchPatternExpr(
          t,
          prop.initializer,
          bindings,
          wildcardUndefined,
          known,
        );
        if (val === '_') {
          // { name: undefined } -> just "name" as a key-only check
          entries.push(key);
        } else {
          entries.push(`${key}: ${val}`);
        }
      } else {
        // Dropping a member would widen what the pattern matches.
        t.addDiagnostic(
          prop,
          'error',
          'Only `key: pattern` and `...` can go in a dictionary pattern',
        );
      }
    }
    if (hasSpread) {
      return `{${entries.join(', ')}, ..}`;
    }
    return `{${entries.join(', ')}}`;
  }

  const field = emitOwnFieldPattern(t, node);
  if (field !== null) return field;

  // Everything else: regular expression
  return t.emitExpression(node);
}

/**
 * An own field in pattern position, or something reached through one. Godot
 * takes a name there, or an attribute of a name (`cfg.limit`), but `self.x`
 * and `MyClass.x` only when they are constants. So a field loses its prefix,
 * while enum members and consts keep theirs. Without it a local, a parameter
 * or a loop variable of the same name would be compared instead, and Godot
 * accepts that too. Null for any other expression.
 */
function emitOwnFieldPattern(
  t: TransformerDelegate,
  node: ts.Expression,
): string | null {
  const names = ownFieldNames(t, node);
  if (!names) return null;
  if (isShadowedField(t, node)) {
    t.addDiagnostic(
      node,
      'error',
      `\`${names[0]}\` is a field, and also a local or a parameter in scope here. ` +
        'A `match` pattern can only name a field without `self`, which would ' +
        'be the local. Rename the local, or compare with `if`.',
    );
    return 'null';
  }
  return names.join('.');
}

/** True for a field that a pattern can't name, as a local has its name. */
export function isShadowedField(
  t: TransformerDelegate,
  node: ts.Expression,
): boolean {
  const field = ownFieldNames(t, node)?.[0];
  return (
    field !== undefined &&
    isShadowedByLocal(node, field) &&
    !isLocalRenamed(t, node, field)
  );
}

/** `['cfg', 'limit']` for `this.cfg.limit`, null for anything but a field. */
function ownFieldNames(
  t: TransformerDelegate,
  node: ts.Expression,
): string[] | null {
  const names: string[] = [];
  let access = withoutOuterWrappers(node);
  while (ts.isPropertyAccessExpression(access)) {
    const root = withoutOuterWrappers(access.expression);
    names.unshift(access.name.text);
    if (isOwnClassRoot(t, root)) break;
    access = root;
  }
  if (!ts.isPropertyAccessExpression(access)) return null;
  const isVariable = resolvedDeclarations(t.ctx.checker, access).some(
    (d) => ts.isPropertyDeclaration(d) || ts.isAccessorDeclaration(d),
  );
  return isVariable ? names : null;
}

/** `this`, or the name of the class the expression is in. */
function isOwnClassRoot(t: TransformerDelegate, root: ts.Expression): boolean {
  if (root.kind === ts.SyntaxKind.ThisKeyword) return true;
  return (
    ts.isIdentifier(root) &&
    root.text === t.currentClassName &&
    getEnclosingClass(root)?.name?.text === root.text
  );
}
