import * as ts from '../../../src/typescript/index.ts';
import type { CaseSource } from '../../runtime/case.ts';
import { compare, type Comparison } from './compare.ts';
import { renamed } from './proof.ts';

interface Edit {
  start: number;
  end: number;
  text: string;
}

/** How many smaller programs Godot runs in one go. */
const AT_ONCE = 150;

/**
 * The smallest program found that still goes wrong in the same way. Each round
 * tries every single cut, in few runs of Godot, and keeps as many as still
 * show the difference together.
 */
export async function shrink(
  id: string,
  source: CaseSource,
  found: Comparison,
  rounds = 40,
): Promise<{ source: CaseSource; result: Comparison }> {
  const files: Record<string, string> = { '': source.file!, ...source.files };
  let result = found;
  const build = (name: string, text: string): CaseSource => {
    const { '': file, ...others } = { ...files, [name]: text };
    return { file, ...(source.files && { files: others }) };
  };
  const wanted = sameness(id, found);
  let run = 0;
  // Whole statements first: a long program is slow to try.
  let isCoarse = true;
  for (let round = 0; round < rounds; round++) {
    let isSmaller = false;
    for (const name of Object.keys(files)) {
      const edits = editsOf(files[name]!, isCoarse);
      const working: Edit[] = [];
      const attempt = async (sets: Edit[][]): Promise<Edit[][]> => {
        run++;
        const programs = sets.map((set, i) => {
          const own = `${id}x${run}x${i}`;
          return {
            id: own,
            source: renamed(
              { id, source: build(name, apply(files[name]!, set)), traps: [] },
              own,
            ),
          };
        });
        const results = await compare(programs);
        return sets.filter((_, i) => {
          const one = results.get(programs[i]!.id)!;
          if (sameness(programs[i]!.id, one) !== wanted) return false;
          return true;
        });
      };
      for (let i = 0; i < edits.length; i += AT_ONCE) {
        const some = edits.slice(i, i + AT_ONCE).map((edit) => [edit]);
        working.push(...(await attempt(some)).flat());
      }
      if (working.length === 0) continue;
      const chosen = independent(working);
      // All of them at once rarely works: the longest start of the list that does.
      const starts = [
        ...new Set(
          [1, 0.75, 0.5, 0.35, 0.2, 0.1, 0.05].map((share) =>
            Math.ceil(chosen.length * share),
          ),
        ),
      ];
      const best =
        (await attempt(starts.map((n) => chosen.slice(0, n))))[0] ??
        chosen.slice(0, 1);
      files[name] = apply(files[name]!, best);
      isSmaller = true;
    }
    if (!isSmaller && !isCoarse) break;
    if (!isSmaller) isCoarse = false;
  }
  const smallest = build('', files['']!);
  const last = await compare([{ id, source: smallest }]);
  result = last.get(id) ?? result;
  return { source: smallest, result };
}

/** Programs with the same text go wrong for the same reason, most likely. */
export function sameness(id: string, { kind, detail }: Comparison): string {
  if (kind !== 'refused' && kind !== 'invalid') return kind;
  const first = detail
    .replaceAll(id, '$C')
    .replace(/\(res:.*?\)/g, '')
    .replace(/["'`].*?["'`]/g, '…')
    .replace(/\d+/g, '0');
  return `${kind}: ${first.split('\n')[0]!.slice(0, 200)}`;
}

function apply(text: string, edits: readonly Edit[]): string {
  let result = text;
  for (const { start, end, text: put } of [...edits].sort(
    (a, b) => b.start - a.start,
  )) {
    result = result.slice(0, start) + put + result.slice(end);
  }
  return result;
}

function independent(edits: readonly Edit[]): Edit[] {
  const chosen: Edit[] = [];
  const saved = ({ start, end, text }: Edit) => end - start - text.length;
  for (const edit of [...edits].sort((a, b) => saved(b) - saved(a))) {
    if (chosen.every((c) => edit.end <= c.start || edit.start >= c.end))
      chosen.push(edit);
  }
  return chosen;
}

function editsOf(text: string, isCoarse: boolean): Edit[] {
  const file = ts.parseSourceFile('/shrink.ts', text);
  const edits: Edit[] = [];
  const seen = new Set<string>();
  const replace = (node: ts.Node, put: string) => {
    const start = node.getStart(file);
    const end = node.getEnd();
    const key = `${start} ${end} ${put}`;
    if (put.length >= end - start || seen.has(key)) return;
    seen.add(key);
    edits.push({ start, end, text: put });
  };
  const textOf = (node: ts.Node) =>
    text.slice(node.getStart(file), node.getEnd());
  const inside = (node: ts.Node) =>
    ts.isBlock(node) && node.statements.length > 0
      ? text.slice(
          node.statements[0]!.getStart(file),
          node.statements.at(-1)!.getEnd(),
        )
      : ts.isBlock(node)
        ? ''
        : textOf(node);

  /** Without the counter, the loop would not end. */
  const keepsLoop = (node: ts.Node) =>
    /^(\+\+|--)?c\d+\b/.test(textOf(node)) ||
    /^if \(c\d+ [<>]/.test(textOf(node));

  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node)) return;
    if (ts.isStatement(node) && !ts.isBlock(node) && !keepsLoop(node))
      replace(node, '');
    if (
      (ts.isClassElement(node) && !ts.isGetAccessorDeclaration(node)) ||
      (ts.isCaseOrDefaultClause(node) &&
        (node.parent as ts.CaseBlock).clauses.length > 1) ||
      ts.isEnumMember(node)
    ) {
      replace(node, '');
    }
    if (ts.isIfStatement(node)) {
      replace(node, inside(node.thenStatement));
      if (node.elseStatement) {
        replace(node, inside(node.elseStatement));
        replace(
          node,
          textOf(node).slice(
            0,
            node.thenStatement.getEnd() - node.getStart(file),
          ),
        );
      }
    }
    if (
      ts.isForStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node)
    ) {
      replace(node, inside(node.statement).replace(/^(\+\+|--)?c\d+.*?;/, ''));
    }
    if (ts.isBlock(node) && node.parent && ts.isBlock(node.parent))
      replace(node, inside(node));
    if (ts.isForStatement(node)) return void visit(node.statement);
    if (ts.isWhileStatement(node)) return void visit(node.statement);
    if (ts.isExpression(node) && !isCoarse) shorten(node);
    node.forEachChild((child) => {
      visit(child);
      return undefined;
    });
  };
  const shorten = (node: ts.Node) => {
    node.forEachChild((child) => {
      // A class as a value shows nothing about the program.
      if (ts.isExpression(child) && !/^(this|C_\w+|\$C)$/.test(textOf(child))) {
        replace(node, textOf(child));
      }
      return undefined;
    });
    const isText = ts.isTemplateSpan(node.parent);
    const isDivided =
      node.parent &&
      ts.isBinaryExpression(node.parent) &&
      node.parent.operatorToken.kind === ts.SyntaxKind.SlashToken;
    const isKey =
      node.parent &&
      ts.isElementAccessExpression(node.parent) &&
      node.parent.argumentExpression === node;
    if (isDivided || isKey || isText) return;
    for (const literal of [
      '1',
      '0',
      "''",
      'true',
      'false',
      '[]',
      '[1]',
      'null',
    ])
      replace(node, literal);
    const lists =
      ts.isCallExpression(node) || ts.isNewExpression(node)
        ? node.arguments
        : ts.isArrayLiteralExpression(node)
          ? node.elements
          : [];
    [...(lists ?? [])].forEach((one, i, all) => {
      const next = all[i + 1];
      const start = i > 0 ? all[i - 1]!.getEnd() : one.getStart(file);
      const end = i > 0 || !next ? one.getEnd() : next.getStart(file);
      edits.push({ start, end, text: '' });
    });
  };
  visit(file);
  return edits;
}
