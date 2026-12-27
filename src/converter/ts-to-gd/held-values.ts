/**
 * What the output of one file takes from assignments in the functions of others,
 * and the words for it that the cache compares (`program-facts.ts`).
 */
import * as ts from '../../typescript/index.ts';
import { resolvedDeclarations } from '../common/gd-names.ts';
import { isNumberEnum } from '../common/number-type.ts';
import type { Program } from './class-chain.ts';
import { isArrayLikeType } from './diagnostics.ts';
import { isDictionaryType } from './dictionary-keys.ts';
import { storesRight, withoutOuterWrappers } from './operator-tokens.ts';
import { storedValues } from './stored-values.ts';

/** `state = State.IDLE` without a written type. */
function startsAsEnum(
  { checker }: Pick<Program, 'checker'>,
  d: ts.Declaration,
): d is ts.PropertyDeclaration | ts.VariableDeclaration {
  return (
    (ts.isPropertyDeclaration(d) || ts.isVariableDeclaration(d)) &&
    !d.type &&
    !!d.initializer &&
    isNumberEnum(checker.getTypeAtLocation(d))
  );
}

/** Answers per checker, true for one that is being worked out. */
const answers = new WeakMap<ts.TypeChecker, Map<ts.Node, boolean>>();

/** True when nothing but members of the enum goes into it, anywhere. */
export function staysEnum(at: Program, d: ts.Declaration): boolean {
  if (!startsAsEnum(at, d)) return false;
  let known = answers.get(at.checker);
  if (!known) answers.set(at.checker, (known = new Map()));
  const answer = known.get(d);
  if (answer !== undefined) return answer;
  known.set(d, true);
  const result = storedValues({ ctx: at }, d).every((v) => isMember(at, v));
  known.set(d, result);
  return result;
}

/** A cast says nothing: `raw as State` may be a float. */
function isMember(at: Program, value: ts.Expression): boolean {
  const node = withoutOuterWrappers(value);
  if (!isNumberEnum(at.checker.getTypeAtLocation(node))) return false;
  if (ts.isConditionalExpression(node)) {
    return isMember(at, node.whenTrue) && isMember(at, node.whenFalse);
  }
  if (ts.isBinaryExpression(node)) {
    return isMember(at, node.left) && isMember(at, node.right);
  }
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) {
    return true;
  }
  const name = ts.isIdentifier(node) ? node : node.name;
  return resolvedDeclarations(at.checker, name).every(
    (d) => !startsAsEnum(at, d) || staysEnum(at, d),
  );
}

/** The fields that start as an enum and get something else somewhere. */
function changedEnums(at: Program, files: readonly ts.SourceFile[]): string[] {
  const found: string[] = [];
  for (const file of files) {
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionLike(node)) return;
      if (startsAsEnum(at, node as ts.Declaration)) {
        if (!staysEnum(at, node as ts.Declaration)) {
          found.push(`enum ${file.fileName}\0${node.getText()}`);
        }
      }
      node.forEachChild(visit);
    };
    visit(file);
  }
  return found;
}

/**
 * The functions that put an array or a dictionary into a field without a hint:
 * `runtime-type.ts` looks at what it is made of.
 */
function collectionWriters(
  { checker }: Program,
  files: readonly ts.SourceFile[],
): string[] {
  const found = new Set<string>();
  for (const file of files) {
    const visit = (node: ts.Node): void => {
      if (ts.isBinaryExpression(node) && storesRight(node.operatorToken.kind)) {
        const left = withoutOuterWrappers(node.left);
        const target = ts.isPropertyAccessExpression(left) ? left.name : null;
        if (target && isUntypedCollection(checker, target)) {
          const fn = ts.findAncestor(
            node,
            (n) =>
              ts.isFunctionLike(n) &&
              !ts.findAncestor(n.parent, ts.isFunctionLike),
          );
          found.add(`${file.fileName}\0${(fn ?? node).getText()}`);
        }
      }
      node.forEachChild(visit);
    };
    visit(file);
  }
  return [...found];
}

function isUntypedCollection(
  checker: ts.TypeChecker,
  name: ts.MemberName,
): boolean {
  const [d] = resolvedDeclarations(checker, name);
  if (
    d &&
    ts.isPropertyDeclaration(d) &&
    d.type &&
    ts.isArrayTypeNode(d.type)
  ) {
    return false;
  }
  const type = checker.getNonNullableType(checker.getTypeAtLocation(name));
  return (
    isArrayLikeType(type, checker) ||
    isDictionaryType({ ctx: { checker } }, type)
  );
}

export function heldValueFacts(at: Program): string[] {
  const files = ts
    .getCodeFiles(at.program)
    .filter((file) => !file.isDeclarationFile);
  return [...changedEnums(at, files), ...collectionWriters(at, files)];
}
