/**
 * Methods that JavaScript and Godot both have. The name means Godot's method, so
 * a use that only makes sense for JavaScript's is reported. What differs and
 * can't be told from the code is on the docs page `reference/javascript-names.md`.
 */

import * as ts from '../../../typescript/index.ts';
import { isAmbient } from '../../common/gd-names.ts';
import { effectiveNode } from '../effective-parent.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { declarationsOf } from '../value-type.ts';
import {
  builtInOf,
  isFunctionValue,
  isInlineFunction,
  isPackedArray,
  isUntyped,
  literalNumber,
  literalText,
  methodCall,
  sourceOf,
  typeOf,
  type MethodCall,
} from './values.ts';

/** Finds the use of JavaScript's method, and says what to write. */
type Check = (t: TransformerDelegate, made: MethodCall) => Finding | null;

interface Finding {
  severity: 'error' | 'warning';
  message: string;
  /** Where, when it is not the whole call. */
  at?: ts.Node;
}

const error = (message: string, at?: ts.Node): Finding => ({
  severity: 'error',
  message,
  at,
});
const warning = (message: string, at?: ts.Node): Finding => ({
  severity: 'warning',
  message,
  at,
});

const CHECKS: Record<string, Record<string, readonly Check[]>> = {
  Array: {
    find: [findWithCallback, indexAsCondition],
    rfind: [indexAsCondition],
    find_custom: [indexAsCondition, callbackWithIndex],
    rfind_custom: [indexAsCondition, callbackWithIndex],
    map: [callbackWithIndex, callbackThatChanges],
    filter: [callbackWithIndex, callbackThatChanges],
    any: [callbackWithIndex, callbackThatChanges],
    all: [callbackWithIndex, callbackThatChanges],
    sort_custom: [callbackThatChanges],
    reduce: [callbackWithIndex, reduceFromNull, callbackThatChanges],
    sort: [callbackOfSort, resultOfChange],
    reverse: [resultOfChange],
    fill: [resultOfChange],
  },
  String: {
    find: [indexAsCondition],
    findn: [indexAsCondition],
    rfind: [indexAsCondition],
    rfindn: [indexAsCondition],
    split: [splitLikeJavaScript],
    substr: [negativeStart],
    match: [regularExpression],
    matchn: [regularExpression],
    replace: [replacementPattern],
  },
};

export function checkSharedMethod(t: TransformerDelegate, node: ts.Node): void {
  const made = methodCall(node);
  if (!made) return;
  for (const [type, methods] of Object.entries(CHECKS)) {
    if (!Object.hasOwn(methods, made.method)) continue;
    if (!mayBe(t, made.owner, type)) continue;
    for (const check of methods[made.method]!) {
      const found: Finding | null = check(t, made);
      if (!found) continue;
      t.addDiagnostic(found.at ?? made.call, found.severity, found.message);
      return;
    }
  }
}

const mayBe = (
  t: TransformerDelegate,
  owner: ts.Expression,
  type: string,
): boolean => {
  if (isUntyped(typeOf(t, owner))) return true;
  const name = builtInOf(t, owner);
  return name === type || (type === 'Array' && isPackedArray(name));
};

function findWithCallback(
  t: TransformerDelegate,
  { owner, args }: MethodCall,
): Finding | null {
  const [what] = args;
  if (!what || !isFunctionValue(t, what)) return null;
  const message =
    '`find` looks for the value it is given and returns its index, so it ' +
    'looks for this function itself. Write ' +
    '`list.find_custom(callback)` for an index, or ' +
    '`list.filter(callback)` for the elements.';
  // A function written here can't be in the list.
  if (isInlineFunction(withoutOuterWrappers(what))) return error(message, what);
  const isListOfFunctions =
    !isUntyped(typeOf(t, owner)) && !elementsAreUntyped(t, owner);
  return isListOfFunctions ? null : warning(message, what);
}

function elementsAreUntyped(
  t: TransformerDelegate,
  list: ts.Expression,
): boolean {
  const type = t.ctx.checker.getNonNullableType(typeOf(t, list));
  const element = t.ctx.checker.getIndexInfoOfType(type, ts.IndexKind.Number);
  return !!element && isUntyped(element.valueType);
}

function indexAsCondition(
  _t: TransformerDelegate,
  { call, method }: MethodCall,
): Finding | null {
  if (!isCondition(call)) return null;
  return warning(
    `\`${method}\` gives an index, and -1 when it finds nothing, which counts ` +
      'as true, while 0 counts as false. Compare it: ' +
      `\`${method}(...) !== -1\`.`,
  );
}

/** An expression that is only asked whether it is true. */
function isCondition(node: ts.Expression): boolean {
  const at = effectiveNode(node);
  const { parent } = at;
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent)) {
    return parent.expression === at;
  }
  if (ts.isConditionalExpression(parent) || ts.isForStatement(parent)) {
    return parent.condition === at;
  }
  if (ts.isPrefixUnaryExpression(parent)) {
    return parent.operator === ts.SyntaxKind.ExclamationToken;
  }
  return (
    ts.isBinaryExpression(parent) &&
    (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      parent.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  );
}

/** What Godot passes to the callback; JavaScript adds the index and the array. */
const passedBy = (method: string): number => (method === 'reduce' ? 2 : 1);

/**
 * `map((x, i = 0) => …)`: a parameter that only JavaScript fills. A required one
 * is TypeScript's to report, as the typings don't pass it.
 */
function callbackWithIndex(
  t: TransformerDelegate,
  { method, args }: MethodCall,
): Finding | null {
  const [callback] = args;
  if (!callback) return null;
  const lambda = withoutOuterWrappers(callback);
  const passed = passedBy(method);
  if (!isInlineFunction(lambda)) return defaultForIndex(t, callback, method);
  const extra = lambda.parameters.find(
    (p, i) => i >= passed || (p.dotDotDotToken && i < passed),
  );
  if (!extra) return null;
  const given = passed === 1 ? 'the element' : 'the sum and the element';
  return error(
    `\`${method}\` passes only ${given} in Godot, not the index and the ` +
      'array. For the index, loop with `for (const i of range(list.size()))`.',
    extra,
  );
}

/** `list.map(this.scale)` with `scale(x: int, by: int = 2)`. */
function defaultForIndex(
  t: TransformerDelegate,
  callback: ts.Expression,
  method: string,
): Finding | null {
  const [signature] = ts.getCallSignatures(typeOf(t, callback));
  const extra = signature?.getParameters()[passedBy(method)];
  const d = ts.getValueDeclaration(extra);
  if (!d || !ts.isParameterDeclaration(d) || isAmbient(d)) return null;
  if (d.dotDotDotToken || (!d.initializer && !d.questionToken)) return null;
  return warning(
    `\`${extra!.name}\` keeps its default here: JavaScript's \`${method}\` ` +
      'passes the index for it, and Godot passes no index. Write ' +
      `\`${method}((x) => ${sourceOf(callback)}(x))\` if the default is meant.`,
    callback,
  );
}

/** `list.map((x) => { list.append(x); … })`: Godot walks the old memory. */
function callbackThatChanges(
  t: TransformerDelegate,
  { base, args, method }: MethodCall,
): Finding | null {
  const [callback] = args;
  const lambda = callback && withoutOuterWrappers(callback);
  if (!lambda || !isInlineFunction(lambda)) return null;
  const list = base.getText();
  let change: ts.Node | null = null;
  const visit = (node: ts.Node): void => {
    if (change || (ts.isFunctionLike(node) && !runsAtOnce(t, node))) return;
    const made = methodCall(node);
    if (
      made?.base.getText() === list &&
      t.ctx.registry?.isConstMethod('Array', made.method) === false
    ) {
      change = node;
    } else node.forEachChild(visit);
  };
  visit(lambda.body);
  if (!change) return null;
  return error(
    `This changes the list that \`${method}\` is going through, which can ` +
      'crash Godot. Change it afterwards, or go through `list.duplicate()`.',
    change,
  );
}

/** `other.any((y) => …)` and `(() => …)()`; any other function runs later. */
function runsAtOnce(t: TransformerDelegate, fn: ts.Node): boolean {
  const at = effectiveNode(fn);
  const { parent } = at;
  if (!ts.isCallExpression(parent)) return false;
  if (parent.expression === at) return true;
  const callee = parent.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    builtInOf(t, callee.expression) === 'Array' &&
    !!t.ctx.registry?.runsCallback(callee.name.text)
  );
}

function reduceFromNull(
  t: TransformerDelegate,
  { args }: MethodCall,
): Finding | null {
  const start = args[1];
  if (!start) return null;
  const isNull = withoutOuterWrappers(start).kind === ts.SyntaxKind.NullKeyword;
  const { flags } = typeOf(t, start);
  if (!isNull && !(flags & ts.TypeFlags.Null)) return null;
  return error(
    '`null` as the start of `reduce` counts as no start in Godot, which then ' +
      'begins with the first element. Loop with `for...of` instead.',
    start,
  );
}

/** TypeScript reports it, except on a value typed `any`. */
function callbackOfSort(
  _t: TransformerDelegate,
  { args }: MethodCall,
): Finding | null {
  if (args.length === 0) return null;
  return error(
    '`sort` takes no function in Godot. Write `sort_custom`, whose function ' +
      'says whether `a` comes before `b`: `list.sort_custom((a, b) => a < b)`.',
  );
}

/** `return list.sort()`: Godot's method changes the list and returns nothing. */
function resultOfChange(
  t: TransformerDelegate,
  { call, owner, method }: MethodCall,
): Finding | null {
  if (!isValueUsed(t, call)) return null;
  const message =
    `\`${method}\` changes the list and gives nothing back, so this is ` +
    `\`null\`. Call \`${method}\` on a line of its own, then use the list; ` +
    '`duplicate()` first keeps the old one.';
  // A class of your own may have a method with this name.
  return isUntyped(typeOf(t, owner)) ? warning(message) : error(message);
}

function isValueUsed(t: TransformerDelegate, call: ts.Expression): boolean {
  const at = effectiveNode(call);
  const { parent } = at;
  if (ts.isExpressionStatement(parent) || ts.isVoidExpression(parent)) {
    return false;
  }
  if (ts.isForStatement(parent)) return false;
  const isResult =
    ts.isReturnStatement(parent) ||
    (ts.isArrowFunction(parent) && parent.body === at);
  if (!isResult) return true;
  const fn = ts.isArrowFunction(parent)
    ? parent
    : ts.findAncestor(parent, ts.isFunctionLike);
  if (!fn) return true;
  const { checker } = t.ctx;
  const written = ts.getReturnTypeNode(fn);
  if (written) {
    return !(checker.getTypeFromTypeNode(written).flags & ts.TypeFlags.Void);
  }
  // What the caller of a lambda does with its result.
  const expected = isInlineFunction(fn)
    ? checker.getContextualType(fn)
    : undefined;
  const signature = expected && ts.getCallSignatures(expected)[0];
  if (!signature) return !ts.isArrowFunction(fn);
  return !(
    checker.getReturnTypeOfSignature(signature).flags & ts.TypeFlags.Void
  );
}

function splitLikeJavaScript(
  _t: TransformerDelegate,
  { args }: MethodCall,
): Finding | null {
  if (args.length === 0) {
    return error(
      '`split()` without a separator gives the single characters in Godot, ' +
        "not the whole text. Write `split('')` for the characters.",
    );
  }
  if (literalNumber(args[1]) === null) return null;
  return error(
    'The second argument of `split` says whether empty parts are kept. Write ' +
      '`split(separator).slice(0, n)` for the first `n` parts.',
    args[1],
  );
}

function negativeStart(
  _t: TransformerDelegate,
  { owner, args }: MethodCall,
): Finding | null {
  const start = literalNumber(args[0]);
  if (start === null || !(start < 0)) return null;
  const text = sourceOf(owner);
  return error(
    '`substr` does not count from the end in Godot, and gives an empty text. ' +
      (args.length === 1
        ? `Write \`${text}.right(${-start})\`.`
        : `Write \`${text}.substr(${text}.length() - ${-start}, ...)\`.`),
    args[0],
  );
}

/** `match` compares the whole text with a pattern of `*` and `?`. */
function regularExpression(
  t: TransformerDelegate,
  { owner, args, method }: MethodCall,
): Finding | null {
  const pattern = literalText(args[0]);
  if (pattern === null) return null;
  const isWildcard = /[*?]/.test(pattern);
  if (isWildcard && !/[\\^$|()+[\]{}]/.test(pattern)) return null;
  // Your own class may have such a method.
  if (isUntyped(typeOf(t, owner)) && !isWildcard) return null;
  return warning(
    `\`${method}\` compares the whole text with a pattern that knows only ` +
      '`*` and `?`, no regular expression. Write ' +
      "`text.contains('...')` to look for a part, or use Godot's `RegEx`.",
    args[0],
  );
}

function replacementPattern(
  _t: TransformerDelegate,
  { args }: MethodCall,
): Finding | null {
  const pattern = /\$[$&`']/.exec(literalText(args[1]) ?? '')?.[0];
  if (!pattern) return null;
  return warning(
    `\`${pattern}\` has no special meaning in Godot's \`replace\` and stays in ` +
      'the text as it is.',
    args[1],
  );
}

// ─── Function and JSON ───────────────────────────────────────

/** `f.call(null, x)`: Godot's `call` has no place for `this`. */
export function checkThisArgument(t: TransformerDelegate, node: ts.Node): void {
  const made = methodCall(node);
  if (!made || (made.method !== 'call' && made.method !== 'bind')) return;
  const [first] = made.args;
  if (
    !first ||
    withoutOuterWrappers(first).kind !== ts.SyntaxKind.NullKeyword
  ) {
    return;
  }
  const isMethod = declarationsOf(t, made.base).some(ts.isMethodDeclaration);
  // `callback.call(null)` may pass a `null` that the callback wants.
  if (made.args.length < 2 && !isMethod) return;
  if (!isFunctionValue(t, made.owner) && builtInOf(t, made.owner) === null) {
    const type = typeOf(t, made.owner);
    if (type.getSymbol()?.name !== 'Function') return;
  }
  t.addDiagnostic(
    first,
    'warning',
    `Godot's \`${made.method}\` has no argument for \`this\`: ` +
      (made.method === 'call'
        ? 'this `null` is the first argument of the function. Leave it out.'
        : 'this `null` and what follows are added after the other arguments. ' +
          'Leave it out, or write a lambda.'),
  );
}
