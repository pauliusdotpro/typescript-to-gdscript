/**
 * The members of a GDScript class → TypeScript, for the script class and for
 * inner classes alike. Constants, enums and inner classes go into the paired
 * `namespace`, everything else into the class; comments and annotations go
 * with the member they precede.
 *
 * MUST run inside `withClassScope(...)`, so names resolve against this class.
 */
import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import { inNamespace } from './class-scope.ts';
import {
  emitCommentLine,
  mergeLeadingComments,
  takeCommentLines,
  takeTrailingComment,
  withTrailingComment,
} from './comments.ts';
import { emitEnumDeclaration } from './enums.ts';
import {
  emitFileScopeClass,
  emitFileScopeConst,
} from './file-scope-emitter.ts';
import { emitConstructor, emitFunction } from './functions.ts';
import { isTripleQuoted } from './literals.ts';
import {
  emitAnnotationAsDecorator,
  emitBlockComment,
  emitClassVariable,
  emitSignal,
} from './members.ts';
import { report } from './report.ts';

export interface ClassBodyOptions {
  /** Blank lines around functions; inner classes are kept compact. */
  spaced: boolean;
  /** Statements the class header already took care of. */
  skip?: ReadonlySet<number>;
  /** Functions and inner classes with an `@abstract` on a line of its own. */
  abstractIndices?: ReadonlySet<number>;
}

export interface ClassBody {
  /** Comments that document the class rather than a member, unindented. */
  classComments: string[];
  memberLines: string[];
  /** Unindented lines of the paired namespace. */
  namespaceLines: string[];
}

const INDENT = '  ';

/** Annotations that open a section of exported members, not one member. */
const isSectionAnnotation = (node: SyntaxNode): boolean =>
  /^@export_(category|group|subgroup)\b/.test(node.text);

const MEMBER_VARIABLES: ReadonlySet<string> = new Set([
  SyntaxType.VariableStatement,
  SyntaxType.ExportVariableStatement,
  SyntaxType.OnreadyVariableStatement,
]);
const HEADER_STATEMENTS: ReadonlySet<string> = new Set([
  SyntaxType.ExtendsStatement,
  SyntaxType.ClassNameStatement,
]);

export function emitClassBody(
  statements: readonly SyntaxNode[],
  ctx: GdToTsContext,
  options: ClassBodyOptions,
): ClassBody {
  const body: ClassBody = {
    classComments: [],
    memberLines: [],
    namespaceLines: [],
  };
  const { memberLines, namespaceLines } = body;
  let lastWasFunction = false;
  let hasNonFunctionMembers = false;
  /** Comments and annotations waiting for the member they precede. */
  let pending: SyntaxNode[] = [];
  let sawMember = false;

  const blankLine = () => {
    if (options.spaced) memberLines.push('');
  };

  /**
   * The first member's comments are the ones right above it. What stands
   * before that, behind a blank line, is about the class.
   */
  const splitClassComments = (member: SyntaxNode) => {
    if (sawMember) return;
    sawMember = true;
    let row = member.startPosition.row;
    let start = pending.length;
    while (start > 0 && pending[start - 1]!.endPosition.row >= row - 1) {
      start--;
      row = pending[start]!.startPosition.row;
    }
    const kept: SyntaxNode[] = [];
    for (const [i, node] of pending.entries()) {
      if (i < start && node.type === SyntaxType.Comment) {
        body.classComments.push(emitCommentLine(node, ctx));
      } else {
        kept.push(node);
      }
    }
    pending = kept;
  };

  /** Lines for what precedes a member of the class itself. */
  const takePending = (canDecorate = true): string[] => {
    const lines = pending.map((node) => {
      if (node.type === SyntaxType.Comment) {
        return `${INDENT}${emitCommentLine(node, ctx)}`;
      }
      return canDecorate
        ? `${INDENT}${emitAnnotationAsDecorator(node, ctx)}`
        : `${INDENT}// @gd.eval: ${node.text}`;
    });
    pending = [];
    return lines;
  };

  /**
   * A namespace declaration takes no decorators: an annotation of its own
   * (`@warning_ignore`) goes along as raw GDScript, one that opens a section
   * waits for the next member.
   */
  const takePendingForNamespace = (): string[] => {
    const lines: string[] = [];
    const kept: SyntaxNode[] = [];
    for (const node of pending) {
      if (node.type === SyntaxType.Comment) {
        lines.push(emitCommentLine(node, ctx));
      } else if (isSectionAnnotation(node)) kept.push(node);
      else lines.push(`// @gd.eval: ${node.text}`);
    }
    pending = kept;
    return lines;
  };

  for (const [i, child] of statements.entries()) {
    const next = statements[i + 1];
    if (child.type === SyntaxType.PassStatement) continue;
    if (HEADER_STATEMENTS.has(child.type)) {
      // What precedes the header is about the file, so about the class.
      for (const node of pending) {
        body.classComments.push(
          node.type === SyntaxType.Comment
            ? emitCommentLine(node, ctx)
            : `// @gd.eval: ${node.text}`,
        );
      }
      pending = [];
      body.classComments.push(...takeTrailingComment(child, next, ctx, ''));
      body.classComments.push(
        ...takeCommentLines(child.startIndex, child.endIndex, ctx, ''),
      );
      continue;
    }
    if (child.type === SyntaxType.Annotation) {
      if (!options.skip?.has(i)) pending.push(child);
      continue;
    }
    if (child.type === SyntaxType.Comment) {
      if (ctx.comments.isPending(child)) pending.push(child);
      continue;
    }

    splitClassComments(child);
    const isAbstract = options.abstractIndices?.has(i) ?? false;

    if (
      child.type === SyntaxType.ConstStatement ||
      child.type === SyntaxType.EnumDefinition ||
      child.type === SyntaxType.ClassDefinition
    ) {
      const leading = takePendingForNamespace();
      const lines = inNamespace(ctx, () => {
        if (child.type === SyntaxType.ConstStatement) {
          return [emitFileScopeConst(child, ctx)];
        }
        return child.type === SyntaxType.EnumDefinition
          ? emitEnumDeclaration(child, ctx)
          : emitFileScopeClass(child, ctx, isAbstract).split('\n');
      });
      lines.push(withTrailingComment(lines.pop()!, child, next, ctx));
      const moved = [
        ...takeTrailingComment(child, next, ctx, ''),
        ...takeCommentLines(child.startIndex, child.endIndex, ctx, ''),
      ];
      namespaceLines.push(...mergeLeadingComments(leading, moved), ...lines);
      continue;
    }

    // Triple-quoted string as standalone expression → block comment
    if (child.type === SyntaxType.ExpressionStatement) {
      const expr = child.namedChildren[0];
      if (expr?.type === SyntaxType.String && isTripleQuoted(expr.text)) {
        memberLines.push(...takePending(), emitBlockComment(expr.text, INDENT));
        hasNonFunctionMembers = true;
        lastWasFunction = false;
        continue;
      }
    }

    let text: string;
    let isBlock = false;
    if (
      child.type === SyntaxType.FunctionDefinition ||
      child.type === SyntaxType.ConstructorDefinition
    ) {
      isBlock = true;
      text =
        child.type === SyntaxType.FunctionDefinition
          ? emitFunction(child, ctx, isAbstract)
          : emitConstructor(child, ctx);
    } else if (MEMBER_VARIABLES.has(child.type)) {
      // A setget emits function-like bodies, set apart like a function.
      isBlock = child.namedChildren.some((c) => c.type === SyntaxType.Setget);
      text = emitClassVariable(child, ctx);
    } else if (child.type === SyntaxType.SignalStatement) {
      text = emitSignal(child, ctx);
    } else {
      report(child, ctx, 'error', `Unhandled top-level node: ${child.type}`);
      text = `  /* ERROR: Unhandled top-level node: ${child.type} */ ${child.text.split('\n')[0]}`;
    }

    if (!isBlock) text = withTrailingComment(text, child, next, ctx);

    // Nor does a constructor take decorators.
    const isConstructor =
      child.type === SyntaxType.ConstructorDefinition ||
      (isBlock && child.childForFieldName('name')?.text === '_init');
    const leading = mergeLeadingComments(takePending(!isConstructor), [
      ...takeTrailingComment(child, next, ctx, INDENT),
      ...takeCommentLines(child.startIndex, child.endIndex, ctx, INDENT),
    ]);
    const isFunction = isBlock && !MEMBER_VARIABLES.has(child.type);
    const hadPrevious = hasNonFunctionMembers && !lastWasFunction;
    if (isBlock && hadPrevious) blankLine();
    memberLines.push(...leading, text);
    if (isBlock) blankLine();
    lastWasFunction = isBlock;
    if (!isFunction) hasNonFunctionMembers = true;
  }

  // What no member follows closes the class: comments as they are, and an
  // annotation as raw GDScript, since a decorator needs something to decorate.
  for (const node of pending) {
    memberLines.push(
      node.type === SyntaxType.Comment
        ? `${INDENT}${emitCommentLine(node, ctx)}`
        : `${INDENT}// @gd.eval: ${node.text}`,
    );
  }
  while (memberLines.at(-1)?.trim() === '') memberLines.pop();
  return body;
}
