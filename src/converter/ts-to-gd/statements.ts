import * as ts from '../../typescript/index.ts';
import { isGdEvalCall, processGdEval, emitGdEval } from './gd-helpers.ts';
import {
  emitCommentsBeforeElse,
  emitInnerComments,
  emitOpeningComments,
} from './inline-comments.ts';
import { discard } from './discard.ts';
import { append, capture, precede, precedeBlock } from './prelude.ts';
import {
  emitFirstRound,
  emitGivenBoxes,
  emitHoistedBoxes,
  emitNextRound,
  emitParameterBoxes,
} from './capture-boxes.ts';
import { isConstantDeclaration } from './constants.ts';
import { emitSuperStatement } from './constructor.ts';
import { isGdMatchCall, visitGdMatchStatement } from './gd-match.ts';
import { DESTRUCTURING_ERROR } from './parameters.ts';
import {
  emitSharedAssignment,
  emitSharedDeclaration,
} from './shared-variables.ts';
import { localName } from './accessor-field.ts';
import { emitObjectHolder } from './lifetime.ts';
import { emittedType } from './emitted-type.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { isFreshCollection, madeType } from './runtime-type.ts';
import { isAnonymousClassName } from '../common/index.ts';
import { isGdTypeName } from '../common/gd-names.ts';
import { emitCondition, emitTest } from './truthiness.ts';
import { checkForAwait } from './promises.ts';
import { unsupportedStatement } from './unsupported-statements.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { isVoidExpression } from './void-value.ts';
import { visitSwitchStatement } from './switch.ts';
import {
  continueTarget,
  emitStatement,
  emitStatements,
  isLabeledJump,
  isSwitchBreak,
} from './statement-body.ts';

/**
 * Labels have no GDScript equivalent, and unlike most unsupported
 * constructs there is nothing partial to fall back on: a labeled jump
 * emitted bare binds to the nearest loop instead, which is a different
 * program. Both the label and the jumps naming it are rejected.
 */
const LABEL_ERROR =
  'Labels are not supported — GDScript has none, and a `break` or ' +
  '`continue` naming one would bind to the nearest loop instead. ' +
  'Restructure the loop: an early `return`, or a flag its condition ' +
  'checks.';

const USING_ERROR =
  '`using` is not supported in GDScript: nothing disposes of a value when a ' +
  'block ends. Use `const`, and free or close the value yourself.';

const LOOP_VARIABLE_ERROR =
  'A `for...of` must declare its variable (`for (const x of list)`): ' +
  "GDScript's `for` always makes a new one and can't assign to an existing " +
  'one. Assign it in the body instead.';

// ---- Block / Statement Visitors ----

export function visitBlock(t: TransformerDelegate, block: ts.Block): void {
  emitOpeningComments(t, block.statements.pos, block);
  emitObjectHolder(t, block.parent);
  emitParameterBoxes(t, block.parent);
  emitHoistedBoxes(t, block.statements);
  emitStatements(
    t,
    block.statements,
    t.getLineAndCol(block),
    block.getLastToken(),
  );
}

/** An expression whose value is discarded, on a line (or lines) of its own. */
export function emitExpressionAsStatement(
  t: TransformerDelegate,
  expr: ts.Expression,
): void {
  const pos = t.getLineAndCol(expr);
  if (isGdEvalCall(expr)) {
    emitGdEval(t, expr as ts.CallExpression, pos);
  } else if (isGdMatchCall(expr)) {
    visitGdMatchStatement(t, expr as ts.CallExpression);
  } else if (!emitSharedAssignment(t, expr)) {
    // An expression that emits nothing leaves no statement behind;
    // `emitStatements` turns a body that ends up empty into `pass`, so
    // there is nothing to hold the line open for.
    discard(t, expr);
    t.emitter.flushPrelude();
  }
}

export function visitStatement(
  t: TransformerDelegate,
  node: ts.Statement,
): void {
  const pos = t.getLineAndCol(node);

  if (ts.isVariableStatement(node)) {
    visitVariableStatement(t, node);
  } else if (ts.isExpressionStatement(node)) {
    if (!emitSuperStatement(t, node)) {
      emitExpressionAsStatement(t, node.expression);
    }
  } else if (ts.isReturnStatement(node)) {
    if (node.expression && isVoidExpression(t, node.expression)) {
      // GDScript refuses to take the value of a call that returns
      // nothing, so the call stands on its own and the `return` goes
      // bare — it still has to be there to leave early.
      discard(t, node.expression);
      t.emitter.writeLine('return', pos.line, pos.col);
    } else {
      const expr = node.expression
        ? ` ${t.emitExpression(node.expression)}`
        : '';
      t.emitter.writeLine(`return${expr}`, pos.line, pos.col);
    }
  } else if (ts.isIfStatement(node)) {
    visitIfStatement(t, node);
  } else if (ts.isForOfStatement(node)) {
    visitForOfStatement(t, node);
  } else if (ts.isForStatement(node)) {
    visitForStatement(t, node);
  } else if (ts.isWhileStatement(node)) {
    visitWhileStatement(t, node);
  } else if (ts.isBlock(node)) {
    // GDScript has no bare block, so a block statement flattens into
    // the body around it. Its comments still belong to the output —
    // and whether what is left needs `pass` is that body's call, not
    // this one, so there is no fallback here.
    emitOpeningComments(t, node.statements.pos, node, false);
    emitHoistedBoxes(t, node.statements);
    for (const s of node.statements) emitStatement(t, s);
    const closeBrace = node.getLastToken();
    if (closeBrace) t.emitLeadingComments(closeBrace);
  } else if (
    ts.isTypeAliasDeclaration(node) ||
    ts.isInterfaceDeclaration(node)
  ) {
    // Type-only, so there is nothing to convert and nothing to report:
    // it declares no value and runs no code. Erased here the same way
    // `file-scope.ts` and the namespace walk erase it at their levels —
    // this branch is what makes the rule hold at every scope instead of
    // two out of three. A body left empty by the erasure still gets
    // `pass` from `emitStatements`, which asks the emitter what came
    // out rather than counting statements.
  } else if (isLabeledJump(node)) {
    // Unreachable through a well-formed program — TypeScript requires
    // the label to be in scope, so the `LabeledStatement` holding it is
    // rejected below before the jump is ever visited. Kept so the rule
    // stands on its own: emitting a labeled jump bare would bind it to
    // the nearest loop instead of the labeled one, and nothing else
    // here would notice.
    t.addDiagnostic(node, 'error', LABEL_ERROR);
  } else if (ts.isBreakStatement(node)) {
    // One that ends a `case` has done its work in `case-body.ts`: the branch
    // ends here, too.
    if (!isSwitchBreak(node)) t.emitter.writeLine('break', pos.line, pos.col);
  } else if (ts.isContinueStatement(node)) {
    // It would jump past the step at the end of the `while` body.
    const loop = continueTarget(node);
    if (loop && ts.isForStatement(loop)) emitForStep(t, loop);
    t.emitter.writeLine('continue', pos.line, pos.col);
  } else if (ts.isLabeledStatement(node)) {
    // The label carries the whole meaning — a `break`/`continue` naming
    // it jumps somewhere a bare one would not — so the statement is
    // rejected as a unit rather than emitted without its label. Its
    // body is deliberately NOT visited: emitting the loop inside would
    // look like a successful conversion of something that isn't one.
    t.addDiagnostic(node, 'error', LABEL_ERROR);
  } else if (ts.isSwitchStatement(node)) {
    visitSwitchStatement(t, node);
  } else if (ts.isEmptyStatement(node)) {
    // A stray `;` does nothing.
  } else if (ts.isDebuggerStatement(node)) {
    t.emitter.writeLine('breakpoint', pos.line, pos.col);
  } else if (ts.isForInStatement(node)) {
    t.addDiagnostic(
      node,
      'error',
      '`for...in` is not supported; use `for...of` instead',
    );
  } else {
    t.addDiagnostic(node, 'error', unsupportedStatement(node));
  }
}

// ---- Variable Statements ----

export function visitVariableStatement(
  t: TransformerDelegate,
  node: ts.VariableStatement,
): void {
  const list = node.declarationList;
  const flags = list.flags;
  // `await using` also carries the `const` flag, so this comes first.
  if (flags & ts.NodeFlags.Using) {
    t.addDiagnostic(list, 'error', USING_ERROR);
    return;
  }
  for (const decl of list.declarations) {
    const pos = t.getLineAndCol(decl);

    // Check for destructuring
    if (
      ts.isArrayBindingPattern(decl.name) ||
      ts.isObjectBindingPattern(decl.name)
    ) {
      t.addDiagnostic(decl, 'error', DESTRUCTURING_ERROR);
      continue;
    }

    const name = localName(t, decl.name);

    // Check for var restriction (const and let are both allowed)
    if (!(flags & (ts.NodeFlags.Const | ts.NodeFlags.Let))) {
      t.addDiagnostic(
        list,
        'warning',
        '`var` is restricted; use `let` or `const` instead. Converting to `var`.',
      );
    }

    if (emitSharedDeclaration(t, decl)) continue;

    // Type
    const type = emittedType(t, decl);
    const typeAnnotation = type ? `: ${type}` : '';
    const keyword = isConstantDeclaration(t, decl) ? 'const' : 'var';

    // Special case: gd.eval() as initializer
    if (decl.initializer && isGdEvalCall(decl.initializer)) {
      const evalLines = processGdEval(t, decl.initializer as ts.CallExpression);
      if (evalLines && evalLines.length > 0) {
        // First line becomes the RHS of the var declaration
        const firstLine = evalLines[0]!;
        t.emitter.writeLine(
          `var ${name}${typeAnnotation} = ${firstLine}`,
          pos.line,
          pos.col,
        );
        // Remaining lines emit at current indent; their embedded \t prefixes
        // represent relative depth beyond the var line.
        for (let i = 1; i < evalLines.length; i++) {
          t.emitter.writeLine(evalLines[i]!, pos.line, pos.col);
        }
        continue;
      }
    }

    // Initializer
    const init = decl.initializer
      ? ` = ${t.emitExpression(decl.initializer)}`
      : '';

    t.emitter.writeLine(
      `${keyword} ${name}${typeAnnotation}${init}`,
      pos.line,
      pos.col,
    );
  }
}

// ---- If Statement ----

export function visitIfStatement(
  t: TransformerDelegate,
  node: ts.IfStatement,
): void {
  const pos = t.getLineAndCol(node);
  t.emitter.writeLine(
    `if ${emitCondition(t, node.expression).text}:`,
    pos.line,
    pos.col,
  );
  visitBranches(t, node);
}

/** The branches below an `if` or `elif` line. */
function visitBranches(t: TransformerDelegate, node: ts.IfStatement): void {
  t.emitter.indent();
  visitStatementBody(t, node.thenStatement);
  t.emitter.dedent();
  const other = node.elseStatement;
  if (!other) return;
  emitCommentsBeforeElse(t, node);
  const pos = t.getLineAndCol(other);
  if (ts.isIfStatement(other)) {
    emitInnerComments(t, other);
    const [{ text: test }, first] = capture(t, () =>
      emitCondition(t, other.expression),
    );
    if (first.length === 0) {
      t.emitter.writeLine(`elif ${test}:`, pos.line, pos.col);
      visitBranches(t, other);
      return;
    }
    // Nothing can stand between a branch and its `elif`.
    t.emitter.writeLine('else:', pos.line, pos.col);
    t.emitter.indent();
    append(t, first);
    t.emitter.writeLine(`if ${test}:`, pos.line, pos.col);
    visitBranches(t, other);
    t.emitter.dedent();
    return;
  }
  t.emitter.writeLine('else:', pos.line, pos.col);
  t.emitter.indent();
  visitStatementBody(t, other);
  t.emitter.dedent();
}

// ---- For Statements ----

export function visitForOfStatement(
  t: TransformerDelegate,
  node: ts.ForOfStatement,
): void {
  checkForAwait(t, node);
  const pos = t.getLineAndCol(node);
  const varName = loopVariable(t, node.initializer);
  const iterable = t.emitExpression(node.expression);
  const type = loopVariableType(t, node);
  t.emitter.writeLine(
    `for ${varName}${type ? `: ${type}` : ''} in ${iterable}:`,
    pos.line,
    pos.col,
  );
  t.emitter.indent();
  // `for await` waits for each element before the body sees it.
  if (node.awaitModifier) {
    t.emitter.writeLine(`${varName} = await ${varName}`, pos.line, pos.col);
  }
  if (ts.isVariableDeclarationList(node.initializer)) {
    emitGivenBoxes(t, [node.initializer.declarations[0]!.name]);
  }
  visitStatementBody(t, node.statement);
  t.emitter.dedent();
}

/**
 * The type of a loop variable, where Godot can't tell it and the elements
 * certainly have it: `for enemy: Enemy in self.enemies.filter(...)`, whose
 * result carries the type at runtime only. A hint converts, so any doubt
 * leaves it out.
 */
function loopVariableType(
  t: TransformerDelegate,
  node: ts.ForOfStatement,
): string | null {
  const list = node.initializer;
  if (node.awaitModifier || !ts.isVariableDeclarationList(list)) return null;
  // `x = null` in the body of a `let` would not fit it.
  if (!(list.flags & ts.NodeFlags.Const)) return null;
  const iterable = withoutOuterWrappers(node.expression);
  // Godot reads the type off a hint itself.
  if (ts.isArrayLiteralExpression(iterable)) return null;
  if (!ts.isCallExpression(iterable) || !isFreshCollection(t, iterable)) {
    return null;
  }
  const [, element] =
    /^Array\[(.*)\]$/.exec(madeType(t, iterable, 'hints') ?? '') ?? [];
  if (!element) return null;
  if (isGdTypeName(element, t.ctx.registry)) return element;
  // A class goes by its `class_name` in every file.
  const type = t.ctx.checker.getTypeAtLocation(list.declarations[0]!);
  const d = ts.getValueDeclaration(type.getSymbol());
  return d &&
    ts.isClassDeclaration(d) &&
    ts.isSourceFile(d.parent) &&
    d.name?.text === element &&
    !isAnonymousClassName(element)
    ? element
    : null;
}

function loopVariable(
  t: TransformerDelegate,
  initializer: ts.ForInitializer,
): string {
  if (!ts.isVariableDeclarationList(initializer)) {
    t.addDiagnostic(initializer, 'error', LOOP_VARIABLE_ERROR);
    return '_';
  }
  if (initializer.flags & ts.NodeFlags.Using) {
    t.addDiagnostic(initializer, 'error', USING_ERROR);
  }
  const name = initializer.declarations[0]!.name;
  if (!ts.isIdentifier(name)) {
    t.addDiagnostic(name, 'error', DESTRUCTURING_ERROR);
    return '_';
  }
  return localName(t, name);
}

export function visitForStatement(
  t: TransformerDelegate,
  node: ts.ForStatement,
): void {
  const pos = t.getLineAndCol(node);
  if (node.initializer) {
    if (ts.isVariableDeclarationList(node.initializer)) {
      visitVariableStatement(
        t,
        ts.factory.createVariableStatement(undefined, node.initializer),
      );
    } else {
      discard(t, node.initializer);
      t.emitter.flushPrelude();
    }
  }
  emitFirstRound(t, node);
  if (node.condition) openLoop(t, node.condition, pos);
  else t.emitter.writeLine('while true:', pos.line, pos.col);
  t.emitter.indent();
  t.emitter.flushPrelude();
  visitStatementBody(t, node.statement);
  emitForStep(t, node);
  t.emitter.dedent();
}

/**
 * The step of a C-style `for`. GDScript has no such loop, so it is a `while`
 * whose body ends with the step, and each `continue` takes the step itself.
 */
function emitForStep(t: TransformerDelegate, node: ts.ForStatement): void {
  emitNextRound(t, node);
  if (!node.incrementor) return;
  discard(t, node.incrementor);
  t.emitter.flushPrelude();
}

// ---- While Statement ----

/**
 * `while test:`. A test that needs statements runs them on every turn, so it
 * goes into the loop: `while true:`, the statements, `if not test: break`. A
 * `continue` gets there, too.
 */
function openLoop(
  t: TransformerDelegate,
  condition: ts.Expression,
  pos: { line: number; col: number },
): void {
  const [test, first] = capture(t, () => emitTest(t, condition));
  if (first.length === 0) {
    t.emitter.writeLine(`while ${test.yes.text}:`, pos.line, pos.col);
    return;
  }
  t.emitter.writeLine('while true:', pos.line, pos.col);
  append(t, first);
  const [, stop] = capture(t, () => precede(t, condition, 'break'));
  precedeBlock(t, condition, `if ${test.no.text}:`, stop);
}

export function visitWhileStatement(
  t: TransformerDelegate,
  node: ts.WhileStatement,
): void {
  const pos = t.getLineAndCol(node);
  openLoop(t, node.expression, pos);
  t.emitter.indent();
  t.emitter.flushPrelude();
  visitStatementBody(t, node.statement);
  t.emitter.dedent();
}

// ---- Statement Body Helper ----

export function visitStatementBody(
  t: TransformerDelegate,
  node: ts.Statement,
): void {
  if (ts.isBlock(node)) {
    visitBlock(t, node);
  } else {
    const pos = t.getLineAndCol(node);
    emitOpeningComments(t, node.pos, node);
    emitStatements(t, [node], pos);
  }
}
