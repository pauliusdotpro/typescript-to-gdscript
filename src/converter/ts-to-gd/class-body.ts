/**
 * Class body emission for TS→GD conversion, of the script class and of inner
 * classes.
 *
 * `emitClassMembers` emits signals, enums, properties, methods, the
 * constructor, accessor pairs, and inline inner classes in declaration order —
 * with the blank-line policy that matches idiomatic GDScript (functions
 * surrounded by blanks, plain properties pack tight).
 */

import * as ts from '../../typescript/index.ts';
import { hasDeclareModifier } from '../common/gd-names.ts';
import { heritageOf } from './class-chain.ts';
import { emitEndOfClass } from './default-lambdas.ts';
import { emitMergedFields } from './merged-interface.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  isSignalProperty,
  isEnumProperty,
  visitSignalDeclaration,
  visitEnumDeclaration,
  visitPropertyDeclaration,
  visitAccessorPair,
  visitMethodDeclaration,
} from './class-members.ts';
import {
  emitGeneratedConstructor,
  needsConstructor,
  visitConstructor,
} from './constructor.ts';
import { reportEarlyFields } from './early-fields.ts';
import {
  emitDeclarationComments,
  emitTrailingComments,
} from './member-comments.ts';
import { isStaticMember } from './own-class-ref.ts';

// ---- Class Members (signals, enums, properties, methods, ...) ----
//
// Walks the class's member list and emits GDScript declarations in
// source order with idiomatic blank-line spacing (functions and
// inner classes surrounded by blanks; plain fields pack tight).
// Used for both the script class body AND inner classes — the
// opts let the caller tune behaviors that differ between the two.

export interface EmitClassMembersOpts {
  /**
   * Emit a leading blank line before the first member. The script
   * class wants this to separate the member block from the
   * `extends`/`class_name` header. Inner classes pack tight after
   * `class Foo:` so they typically pass `false`.
   * Default: `true`.
   */
  leadingBlank?: boolean;

  /**
   * When emitting additional lifted members BEFORE the regular
   * members (e.g. an inner class with a paired namespace), the
   * caller sets this to `true` so the first member's spacing logic
   * treats itself as a continuation rather than the first line.
   * Default: `false`.
   */
  hasPriorContent?: boolean;
}

/** A bodyless signature whose implementation is in the class too. */
function isOverloadSignature(
  member: ts.ClassElement,
  cls: ts.ClassDeclaration,
): boolean {
  if (ts.isConstructorDeclaration(member)) {
    return (
      !member.body &&
      cls.members.some((m) => ts.isConstructorDeclaration(m) && !!m.body)
    );
  }
  return (
    ts.isMethodDeclaration(member) &&
    !member.body &&
    cls.members.some(
      (m) =>
        ts.isMethodDeclaration(m) &&
        !!m.body &&
        m.name.getText() === member.name.getText() &&
        isStaticMember(m) === isStaticMember(member),
    )
  );
}

/** `declare x: T` for a field that no parent has. */
function reportDeclaredOnly(
  t: TransformerDelegate,
  cls: ts.ClassDeclaration,
  member: ts.ClassElement,
): void {
  const heritage = heritageOf(cls);
  const name = ts.getNameOfDeclaration(member)?.getText();
  if (!name) return;
  if (heritage) {
    const base = t.ctx.checker.getTypeAtLocation(heritage);
    if (base.getProperty(name)) return;
  }
  t.addDiagnostic(
    member,
    'error',
    `\`declare\` only gives a field of a parent another type, and no parent of ` +
      `this class has \`${name}\`. Leave \`declare\` out.`,
  );
}

export function emitClassMembers(
  node: ts.ClassDeclaration,
  t: TransformerDelegate,
  opts?: EmitClassMembersOpts,
): void {
  const leadingBlank = opts?.leadingBlank ?? true;
  const hasPriorContent = opts?.hasPriorContent ?? false;

  if (leadingBlank) t.emitter.writeEmptyLine();
  emitMergedFields(t, node);
  reportEarlyFields(t, node);

  // Emit members preserving declaration order.
  // All members (signals, enums, properties, methods, inner classes, constructor)
  // are emitted in their original interleaved order.
  type OrderedMember =
    | { kind: 'signal'; node: ts.PropertyDeclaration }
    | { kind: 'enum'; node: ts.PropertyDeclaration }
    | { kind: 'property'; node: ts.PropertyDeclaration }
    | {
        kind: 'method';
        node: ts.MethodDeclaration;
        overloads: readonly ts.Node[];
      }
    | {
        kind: 'constructor';
        node: ts.ConstructorDeclaration;
        overloads: readonly ts.Node[];
      }
    | { kind: 'innerClass'; node: ts.PropertyDeclaration }
    /** For fields that are set after the parent's constructor. */
    | { kind: 'generated'; node: ts.ClassLikeDeclaration }
    | {
        kind: 'accessor';
        name: string;
        get?: ts.GetAccessorDeclaration;
        set?: ts.SetAccessorDeclaration;
        node: ts.Node;
      };
  const orderedMembers: OrderedMember[] = [];

  // Overload signatures seen since the last implementation. They are types:
  // the function is the implementation that follows, with its own signature.
  let overloads: ts.Node[] = [];

  for (const member of node.members) {
    // `declare x: T` only tells TypeScript a type.
    if (hasDeclareModifier(member)) {
      reportDeclaredOnly(t, node, member);
      continue;
    }
    if (isOverloadSignature(member, node)) {
      overloads.push(member);
      continue;
    }
    if (ts.isPropertyDeclaration(member)) {
      if (isSignalProperty(member, t)) {
        orderedMembers.push({ kind: 'signal', node: member });
      } else if (isEnumProperty(member, t)) {
        orderedMembers.push({ kind: 'enum', node: member });
      } else if (
        member.initializer &&
        ts.isClassExpression(member.initializer)
      ) {
        orderedMembers.push({ kind: 'innerClass', node: member });
      } else {
        orderedMembers.push({ kind: 'property', node: member });
      }
    } else if (ts.isMethodDeclaration(member)) {
      orderedMembers.push({ kind: 'method', node: member, overloads });
      overloads = [];
    } else if (ts.isConstructorDeclaration(member)) {
      orderedMembers.push({ kind: 'constructor', node: member, overloads });
      overloads = [];
    } else if (
      ts.isGetAccessorDeclaration(member) ||
      ts.isSetAccessorDeclaration(member)
    ) {
      // Pair `get X` and `set X` with the same name into one entry so they
      // emit as a single GDScript `var X: get: ... set(v): ...` block.
      const name =
        member.name && ts.isIdentifier(member.name)
          ? member.name.text
          : undefined;
      if (!name) {
        t.addDiagnostic(
          member,
          'error',
          'Accessor names must be plain identifiers: the accessor becomes a ' +
            'GDScript `var`',
        );
        continue;
      }
      const existing = orderedMembers.find(
        (e) =>
          e.kind === 'accessor' &&
          e.name === name &&
          isStaticMember(e.node) === isStaticMember(member),
      ) as
        | {
            kind: 'accessor';
            name: string;
            get?: ts.GetAccessorDeclaration;
            set?: ts.SetAccessorDeclaration;
            node: ts.Node;
          }
        | undefined;
      if (existing) {
        if (ts.isGetAccessorDeclaration(member)) existing.get = member;
        else existing.set = member;
      } else {
        orderedMembers.push({
          kind: 'accessor',
          name,
          get: ts.isGetAccessorDeclaration(member) ? member : undefined,
          set: ts.isSetAccessorDeclaration(member) ? member : undefined,
          node: member,
        } as OrderedMember);
      }
    } else if (ts.isClassStaticBlockDeclaration(member)) {
      t.addDiagnostic(
        member,
        'error',
        'Static blocks are not supported in GDScript; write a ' +
          '`static _static_init()` method instead',
      );
    }
  }

  if (needsConstructor(t, node)) {
    // Behind the fields, in front of the functions.
    const last = orderedMembers
      .map(
        (e) =>
          e.kind === 'property' &&
          !(
            e.node.initializer && t.isGdHelperCall(e.node.initializer, 'getset')
          ),
      )
      .lastIndexOf(true);
    orderedMembers.splice(last + 1, 0, { kind: 'generated', node });
  }

  if (orderedMembers.length === 0) {
    return;
  }

  // Emit members in original declaration order
  let lastEmittedTrailingBlank = false;
  let lastWasFunc = false;
  for (let i = 0; i < orderedMembers.length; i++) {
    const entry = orderedMembers[i]!;
    const isLast = i === orderedMembers.length - 1;

    // A "function-like" entry -- methods, constructors, accessors, and
    // properties initialized via `gd.getset` -- should be surrounded by
    // blank lines for readability.
    const isGdGetsetProp =
      entry.kind === 'property' &&
      entry.node.initializer !== undefined &&
      t.isGdHelperCall(entry.node.initializer, 'getset');
    const isFunc =
      entry.kind === 'method' ||
      entry.kind === 'constructor' ||
      entry.kind === 'generated' ||
      entry.kind === 'accessor' ||
      isGdGetsetProp;
    // `hasPriorContent` threads through so when an inner class emits
    // paired-namespace lifted members BEFORE its own class members,
    // the first class-member's spacing logic treats itself as a
    // continuation (i > 0 behavior) rather than the first line.
    const isContinuation = i > 0 || hasPriorContent;
    if (
      isContinuation &&
      !lastEmittedTrailingBlank &&
      (isFunc || lastWasFunc || entry.kind === 'innerClass')
    ) {
      t.emitter.writeEmptyLine();
    }

    lastEmittedTrailingBlank = false;

    if (entry.kind === 'method' || entry.kind === 'constructor') {
      for (const node of entry.overloads) emitDeclarationComments(t, node);
    }
    if (entry.kind !== 'generated') {
      emitDeclarationComments(t, entry.node, { first: i === 0 });
    }
    switch (entry.kind) {
      case 'signal':
        visitSignalDeclaration(entry.node, t);
        break;
      case 'enum':
        visitEnumDeclaration(entry.node, t);
        break;
      case 'property':
      case 'innerClass':
        visitPropertyDeclaration(entry.node, t);
        break;
      case 'method':
        visitMethodDeclaration(entry.node, t);
        break;
      case 'constructor':
        visitConstructor(entry.node, t);
        break;
      case 'generated':
        emitGeneratedConstructor(t, entry.node);
        break;
      case 'accessor':
        visitAccessorPair(entry.name, entry.get, entry.set, t);
        break;
    }
    for (const node of entry.kind === 'accessor'
      ? [entry.get, entry.set]
      : entry.kind === 'generated'
        ? []
        : [entry.node]) {
      if (node) emitTrailingComments(t, node, { ownLine: isFunc });
    }
    if ((isFunc || entry.kind === 'innerClass') && !isLast) {
      t.emitter.writeEmptyLine();
      lastEmittedTrailingBlank = true;
    }

    lastWasFunc = isFunc;
  }

  emitEndOfClass(
    t,
    node,
    orderedMembers.map((e) => ({
      node: e.node,
      isVariable: e.kind === 'property' || e.kind === 'accessor',
    })),
  );

  // Emit trailing comments before the class closing brace
  const closeBrace = node.getLastToken();
  if (closeBrace) {
    const sourceText = t.ctx.sourceFile.getFullText();
    const ranges = ts.getLeadingCommentRanges(
      sourceText,
      closeBrace.getFullStart(),
    );
    if (ranges && ranges.length > 0) {
      t.emitter.writeEmptyLine();
      t.emitLeadingComments(closeBrace);
    }
  }
}
