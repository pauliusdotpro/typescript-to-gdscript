/**
 * Comments inside a function body that stand neither above a statement nor
 * above a member: at the end of a line, between the arguments of a call, in
 * the middle of an expression.
 *
 * GDScript's only comment runs to the end of its line, so a comment can stay
 * in place where the output breaks the line: behind a statement or a `:`, and
 * in a list, which goes out with one element per line when it holds a comment.
 * Any other one moves above the statement it is in. `writtenComments` makes
 * sure that each goes out once.
 */
import * as ts from '../../typescript/index.ts';
import { gdComment, sameLineComments } from './member-comments.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** The comments in the blanks that start at `pos`, on any line. */
function commentsAt(text: string, pos: number): ts.CommentRange[] {
  const ranges = [
    ...(ts.getTrailingCommentRanges(text, pos) ?? []),
    ...(ts.getLeadingCommentRanges(text, pos) ?? []),
  ];
  return ranges.filter(
    (r, i) => ranges.findIndex((x) => x.pos === r.pos) === i,
  );
}

/**
 * The ones not written yet, as plain comments. A block comment becomes a line
 * for each of its own, or one line where only that fits (`oneLine`).
 */
function take(
  t: TransformerDelegate,
  ranges: readonly ts.CommentRange[],
  oneLine = false,
): string[] {
  const { text } = t.ctx.sourceFile;
  return ranges.flatMap((r) => {
    if (t.writtenComments.has(r.pos)) return [];
    t.writtenComments.add(r.pos);
    const comment = text.slice(r.pos, r.end);
    if (oneLine || !comment.includes('\n')) {
      return gdComment(comment).replace(/^##/, '#');
    }
    const lines = comment.replace(/^\/\*+\s*|\s*\*+\/$/g, '').split('\n');
    return lines.map((l) => `# ${l.replace(/^\s*(\*\s?)?/, '')}`.trimEnd());
  });
}

function writeLines(
  t: TransformerDelegate,
  comments: readonly string[],
  node: ts.Node,
): void {
  const pos = t.getLineAndCol(node);
  for (const text of comments) t.emitter.writeLine(text, pos.line, pos.col);
}

function mayHoldComment(t: TransformerDelegate, node: ts.Node): boolean {
  const text = t.ctx.sourceFile.text.slice(node.pos, node.end);
  return text.includes('//') || text.includes('/*');
}

/** `gd.match(…)`, `gd.getset(…)`, …: its literals are syntax, not values. */
function isHelperCall(node: ts.Node): boolean {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === 'gd'
  );
}

/** Whether the comments in and before the node are written where it is. */
function hasOwnLines(node: ts.Node): boolean {
  return (
    ts.isBlock(node) ||
    ts.isStatement(node) ||
    node.kind === ts.SyntaxKind.ElseKeyword ||
    ts.isCaseBlock(node) ||
    ts.isModuleBlock(node) ||
    ts.isClassElement(node) ||
    ts.isEnumMember(node)
  );
}

/**
 * The comments inside `root`, without the ones in front of it and the ones
 * written where they stand: those of a nested statement or list.
 */
function innerComments(
  t: TransformerDelegate,
  root: ts.Node,
): ts.CommentRange[] {
  const { sourceFile } = t.ctx;
  const { text } = sourceFile;
  if (!mayHoldComment(t, root)) return [];
  const start = root.getStart(sourceFile);
  // `emitAnnotations` writes the lines below a decorator.
  const annotated = ts.canHaveDecorators(root)
    ? (ts.getDecorators(root) ?? []).map((d) => d.end)
    : [];
  const found: ts.CommentRange[] = [];
  const visit = (node: ts.Node, inHelper: boolean): void => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode) {
      if (node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    }
    if (node !== root && hasOwnLines(node)) return;
    const children = node.getChildren(sourceFile);
    if (children.length === 0) {
      if (node.getStart(sourceFile) > start) {
        const ranges = annotated.includes(node.pos)
          ? ts.getTrailingCommentRanges(text, node.pos)
          : commentsAt(text, node.pos);
        found.push(...(ranges ?? []));
      }
      return;
    }
    const helper = inHelper || isHelperCall(node) || ts.isDecorator(node);
    const list = helper ? undefined : listOf(node);
    for (const child of children) {
      // The members of a class or an enum write what is around them.
      if (
        child.kind === ts.SyntaxKind.OpenBraceToken &&
        (ts.isClassLikeDeclaration(node) || ts.isEnumDeclaration(node))
      ) {
        return;
      }
      // The brackets and what is between them.
      if (list && child.pos >= list.pos - 1 && child.end >= list.pos) continue;
      visit(child, helper);
    }
  };
  visit(root, false);
  return found;
}

/** The part of a node that {@link joinList} writes. */
function listOf(node: ts.Node): ts.NodeArray<ts.Node> | undefined {
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
    return node.arguments;
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements;
  if (ts.isObjectLiteralExpression(node)) return node.properties;
  return undefined;
}

/**
 * Write the comments of the namespace around `member` when that is its first
 * (`end: false`) or last one. The namespace itself leaves no line behind, so
 * they stand between the members.
 */
export function emitNamespaceComments(
  t: TransformerDelegate,
  member: ts.Statement,
  end: boolean,
  blankLine: boolean,
): void {
  const block = member.parent;
  if (!ts.isModuleBlock(block)) return;
  if (member !== (end ? block.statements.at(-1) : block.statements[0])) return;
  const { text } = t.ctx.sourceFile;
  const comments = take(
    t,
    end
      ? (ts.getLeadingCommentRanges(text, block.statements.end) ?? [])
      : [
          ...(ts.getLeadingCommentRanges(text, block.parent.pos) ?? []),
          ...(ts.getTrailingCommentRanges(text, block.statements.pos) ?? []),
        ],
  );
  if (comments.length === 0) return;
  if (blankLine) t.emitter.writeEmptyLine();
  writeLines(t, comments, member);
}

/** Write the comments above `node` as they are, doc comments included. */
export function emitCommentsAbove(t: TransformerDelegate, node: ts.Node): void {
  const { text } = t.ctx.sourceFile;
  t.emitLeadingComments(node);
  for (const range of ts.getLeadingCommentRanges(text, node.pos) ?? []) {
    t.writtenComments.add(range.pos);
  }
}

/** Write the comments inside `node` above the line it is about to go to. */
export function emitInnerComments(t: TransformerDelegate, node: ts.Node): void {
  writeLines(t, take(t, innerComments(t, node)), node);
}

/**
 * Write the comments between `pos` and the first statement of a body, whose
 * header is the line written last: `if (x) { // why`. A bare block has none.
 */
export function emitOpeningComments(
  t: TransformerDelegate,
  pos: number,
  node: ts.Node,
  hasHeader = true,
): void {
  const { ranges, endsLine } = sameLineComments(t, pos);
  const behindHeader = hasHeader && endsLine;
  const comments = take(t, ranges, behindHeader);
  if (comments.length === 0) return;
  if (behindHeader) t.emitter.appendToLastLine(` ${comments.join(' ')}`);
  else writeLines(t, comments, node);
}

/** Write the comments between a branch and the `else` that follows it. */
export function emitCommentsBeforeElse(
  t: TransformerDelegate,
  node: ts.IfStatement,
): void {
  const { text } = t.ctx.sourceFile;
  writeLines(t, take(t, commentsAt(text, node.thenStatement.end)), node);
}

/** Write the comments behind a statement on the line it ends on. */
export function emitCommentsAfterStatement(
  t: TransformerDelegate,
  node: ts.Statement,
  wroteCode: boolean,
): void {
  const { ranges, endsLine } = sameLineComments(t, node.end);
  // Otherwise they belong to the statement that follows on the same line.
  if (!endsLine) return;
  const comments = take(t, ranges, true);
  if (comments.length === 0) return;
  // Behind a body, the last line is one of the body.
  if (wroteCode && !containsBody(node)) {
    t.emitter.appendToLastLine(` ${comments.join(' ')}`);
  } else {
    writeLines(t, comments, node);
  }
}

/** Write the comments in front of a statement that share its line. */
export function emitCommentsBeforeOnLine(
  t: TransformerDelegate,
  node: ts.Statement,
): void {
  const { ranges, endsLine } = sameLineComments(t, node.pos);
  if (!endsLine) writeLines(t, take(t, ranges), node);
}

function containsBody(node: ts.Node): boolean {
  return (
    ts.isBlock(node) ||
    ts.isCaseBlock(node) ||
    ts.isIterationStatement(node, false) ||
    ts.isIfStatement(node) ||
    !!node.forEachChild(containsBody)
  );
}

/**
 * The emitted elements of a list, for between its brackets: `a, b`, or one per
 * line when there are comments among them (`multiline` asks for that anyway).
 */
export function joinList(
  t: TransformerDelegate,
  list: ts.NodeArray<ts.Node>,
  texts: readonly string[],
  closing: number,
  multiline = false,
): string {
  const { sourceFile } = t.ctx;
  const { text } = sourceFile;
  const hasComment = /\/[/*]/.test(text.slice(list.pos, closing));
  const above: string[][] = [];
  const behind: string[][] = [];
  for (let i = 0; i <= texts.length; i++) {
    above.push([]);
    behind.push([]);
  }
  if (hasComment) {
    let pos = list.pos;
    for (let i = 0; i <= list.length; i++) {
      const next = list[i]?.getStart(sourceFile) ?? closing;
      const place = (ranges: ts.CommentRange[], beforeComma: boolean) => {
        for (const range of ranges) {
          const sameLine = !text.slice(pos, range.pos).includes('\n');
          const endsLine =
            i === list.length || text.slice(range.end, next).includes('\n');
          const isBehind = i > 0 && sameLine && (beforeComma || endsLine);
          const comments = take(t, [range], isBehind);
          (isBehind ? behind[i - 1]! : above[i]!).push(...comments);
        }
      };
      const gap = commentsAt(text, pos);
      const comma = skipBlanks(text, gap.at(-1)?.end ?? pos);
      const hasComma = i > 0 && text[comma] === ',';
      place(gap, hasComma);
      if (hasComma) place(commentsAt(text, comma + 1), false);
      const element = list[i];
      if (!element) break;
      above[i]!.push(...take(t, innerComments(t, element)));
      pos = element.end;
    }
  }
  if (!multiline && [...above, ...behind].every((c) => c.length === 0)) {
    return texts.join(', ');
  }
  const indent = t.emitter.getIndentStr(t.emitter.getIndentLevel() + 1);
  const lines = texts.flatMap((element, i) => [
    ...above[i]!,
    [`${element},`, ...behind[i]!].join(' '),
  ]);
  lines.push(...above[texts.length]!);
  return `\n${lines.map((l) => indent + l).join('\n')}\n${t.emitter.getIndentStr()}`;
}

function skipBlanks(text: string, pos: number): number {
  while (/\s/.test(text[pos] ?? '')) pos++;
  return pos;
}
