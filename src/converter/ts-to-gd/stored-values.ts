/**
 * Everything the project puts into a variable, a field or a parameter; for the
 * variable of a `for...of`, what it goes over.
 */

import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { parametersOf } from './declared-type.ts';
import { storesRight, withoutOuterWrappers } from './operator-tokens.ts';
import type { JsonContext } from './json-source.ts';

export interface Assignment {
  target: ts.Identifier | ts.StringLiteral;
  value: ts.Expression;
}

interface Index {
  /** `x = value`, `a.x = value` and `a['x'] = value`, by the name `x`. */
  assignments: Map<string, Assignment[]>;
  /** Calls and `new`, by the name of what they run. */
  calls: Map<string, (ts.CallExpression | ts.NewExpression)[]>;
}

/** An edit makes one file new, the others keep theirs. */
const indexes = new WeakMap<ts.SourceFile, Index>();

function indexOf(file: ts.SourceFile): Index {
  const known = indexes.get(file);
  if (known) return known;
  const index: Index = { assignments: new Map(), calls: new Map() };
  const add = <T>(map: Map<string, T[]>, key: string, value: T) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && storesRight(node.operatorToken.kind)) {
      const left = withoutOuterWrappers(node.left);
      const target = ts.isPropertyAccessExpression(left)
        ? left.name
        : ts.isElementAccessExpression(left)
          ? left.argumentExpression
          : left;
      if (ts.isIdentifier(target) || ts.isStringLiteral(target)) {
        add(index.assignments, target.text, { target, value: node.right });
      }
    } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const callee = withoutOuterWrappers(node.expression);
      const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
      if (ts.isIdentifier(name)) add(index.calls, name.text, node);
    }
    node.forEachChild(visit);
  };
  visit(file);
  indexes.set(file, index);
  return index;
}

const ownFiles = (program: ts.Program): readonly ts.SourceFile[] =>
  ts.getCodeFiles(program).filter((file) => !file.isDeclarationFile);

/**
 * Every assignment to something with the name of `d`. No other file can assign
 * a variable or a parameter.
 */
export function assignmentsTo(
  program: ts.Program,
  d: ts.Node,
  name: string,
): readonly Assignment[] {
  const isLocal = ts.isVariableDeclaration(d) || ts.isParameterDeclaration(d);
  return (isLocal ? [d.getSourceFile()] : ownFiles(program)).flatMap(
    (file) => indexOf(file).assignments.get(name) ?? [],
  );
}

type Stored =
  ts.VariableDeclaration | ts.PropertyDeclaration | ts.ParameterDeclaration;

export function isStoredValue(d: ts.Declaration): d is Stored {
  return (
    ts.isVariableDeclaration(d) ||
    ts.isPropertyDeclaration(d) ||
    ts.isParameterDeclaration(d)
  );
}

export function storedValues(
  t: JsonContext,
  d: ts.Declaration,
  isWanted: (value: ts.Expression) => boolean = () => true,
): readonly ts.Expression[] {
  if (!isStoredValue(d) || !ts.isIdentifier(d.name)) return [];
  const { checker, program } = t.ctx;
  const values: ts.Expression[] = [];
  if (d.initializer) values.push(d.initializer);
  const loop = d.parent.parent;
  if (ts.isVariableDeclaration(d) && ts.isForOfStatement(loop)) {
    values.push(loop.expression);
  }
  const assigned = assignmentsTo(program, d, d.name.text).filter(({ value }) =>
    isWanted(value),
  );
  checker.prefetchSymbols(assigned.map(({ target }) => target));
  for (const { target, value } of assigned) {
    if (
      ts.isIdentifier(target) &&
      resolvedDeclarations(checker, target).includes(d)
    ) {
      values.push(value);
    }
  }
  if (!ts.isParameterDeclaration(d)) return values;
  const fn = d.parent as ts.SignatureDeclaration;
  const index = parametersOf(fn).indexOf(d);
  const calls = ownFiles(program)
    .flatMap((file) => indexOf(file).calls.get(nameOf(fn)) ?? [])
    .filter(({ arguments: args }) => args?.[index] && isWanted(args[index]!));
  checker.prefetchSymbols(calls.map(calleeName));
  const callable = ts.isConstructorDeclaration(fn) ? fn.parent : fn;
  for (const call of calls) {
    const argument = call.arguments?.[index];
    if (!argument) continue;
    // Its name is cheaper to ask for than its signature.
    const named = resolvedDeclarations(checker, calleeName(call));
    if (named.length > 0 && !named.some((n) => mayRun(n, callable))) continue;
    const signature = checker.getResolvedSignature(call);
    if (ts.getSignatureDeclaration(signature) === fn) {
      values.push(argument);
    }
  }
  return values;
}

function calleeName(call: ts.CallExpression | ts.NewExpression): ts.Node {
  const callee = withoutOuterWrappers(call.expression);
  return ts.isPropertyAccessExpression(callee) ? callee.name : callee;
}

/** False when `named` is certainly another function than `fn`. */
function mayRun(named: ts.Declaration, fn: ts.Node): boolean {
  if (named === fn) return true;
  // A variable or a field may hold it, a class may inherit its constructor.
  return !ts.isMethodDeclaration(named) && !ts.isFunctionDeclaration(named);
}

/** What a call of the function says: a constructor goes by its class. */
function nameOf(fn: ts.Node): string {
  const named = ts.isConstructorDeclaration(fn) ? fn.parent : fn;
  const own = ts.getNameOfDeclaration(named as ts.Declaration);
  if (own) return own.getText();
  const { parent } = fn;
  return parent &&
    (ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent))
    ? parent.name.getText()
    : '';
}
