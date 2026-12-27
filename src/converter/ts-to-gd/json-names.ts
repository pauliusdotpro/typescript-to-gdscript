/**
 * The names in a project that parsed JSON can be under, as far as the text says.
 * Following a value for certain takes the type checker (`json-source.ts`), a
 * question for every use of a name in the project. This leaves out, without
 * asking, all that has no such name in it.
 */
import * as ts from '../../typescript/index.ts';
import { parametersOf } from './declared-type.ts';
import { storesRight, withoutOuterWrappers } from './operator-tokens.ts';

/** `to` may get what is under one of the names `from`. */
interface Edge {
  to: string;
  from: readonly string[];
}

/** What gives parsed JSON: see `isJsonMember`. */
const SOURCES = ['parse_string', 'data', 'get_data'];

function namesIn(value: ts.Node): string[] {
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node)) names.add(node.text);
    // What a function in it returns goes by the name of the function.
    if (!ts.isFunctionLike(node)) node.forEachChild(visit);
  };
  visit(value);
  return [...names];
}

function nameOf(node: ts.Node): string {
  const target = withoutOuterWrappers(node as ts.Expression);
  const name = ts.isPropertyAccessExpression(target) ? target.name : target;
  return ts.isIdentifier(name) ? name.text : '';
}

const argument = (fn: string, index: number) => `${fn}(${index})`;

/** What a call of a function says: its own name, or that of its variable. */
function functionName(fn: ts.Node): string {
  if (ts.isConstructorDeclaration(fn)) return nameOfDeclaration(fn.parent);
  let node = fn;
  while (node.parent && ts.isParenthesizedExpression(node.parent)) {
    node = node.parent;
  }
  return (
    nameOfDeclaration(fn) || (node.parent ? nameOfDeclaration(node.parent) : '')
  );
}

const nameOfDeclaration = (node: ts.Node): string =>
  ts.getNameOfDeclaration(node as ts.Declaration)?.getText() ?? '';

const edges = new WeakMap<ts.SourceFile, readonly Edge[]>();

function edgesOf(file: ts.SourceFile): readonly Edge[] {
  const known = edges.get(file);
  if (known) return known;
  const found: Edge[] = [];
  const add = (to: string, value: ts.Node | undefined) => {
    if (to && value) found.push({ to, from: namesIn(value) });
  };
  const visit = (node: ts.Node, fn: string): void => {
    let around = fn;
    if (ts.isBinaryExpression(node) && storesRight(node.operatorToken.kind)) {
      add(nameOf(node.left), node.right);
    } else if (
      ts.isVariableDeclaration(node) ||
      ts.isPropertyDeclaration(node) ||
      ts.isParameterDeclaration(node)
    ) {
      add(node.name.getText(), node.initializer);
    } else if (ts.isForOfStatement(node)) {
      if (ts.isVariableDeclarationList(node.initializer)) {
        for (const d of node.initializer.declarations) {
          add(d.name.getText(), node.expression);
        }
      }
    } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = nameOf(node.expression);
      node.arguments?.forEach((a, i) => add(argument(name, i), a));
    } else if (ts.isReturnStatement(node)) {
      add(fn, node.expression);
    }
    if (ts.isFunctionLike(node)) {
      around = functionName(node);
      parametersOf(node as ts.SignatureDeclaration).forEach((p, i) =>
        found.push({ to: p.name.getText(), from: [argument(around, i)] }),
      );
      if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
        add(around, node.body);
      }
    }
    node.forEachChild((child) => visit(child, around));
  };
  visit(file, '');
  edges.set(file, found);
  return found;
}

const programs = new WeakMap<ts.Program, ReadonlySet<string>>();

function jsonNames(program: ts.Program): ReadonlySet<string> {
  const known = programs.get(program);
  if (known) return known;
  const targets = new Map<string, string[]>();
  for (const file of ts.getCodeFiles(program)) {
    if (file.isDeclarationFile) continue;
    for (const { to, from } of edgesOf(file)) {
      for (const name of from) {
        const list = targets.get(name);
        if (list) list.push(to);
        else targets.set(name, [to]);
      }
    }
  }
  const names = new Set(SOURCES);
  for (const name of names) {
    for (const to of targets.get(name) ?? []) names.add(to);
  }
  programs.set(program, names);
  return names;
}

/** False when nothing in `value` can be parsed JSON. */
export function mayNameJson(program: ts.Program, value: ts.Node): boolean {
  const names = jsonNames(program);
  return namesIn(value).some((name) => names.has(name));
}
