/**
 * Class member visitors for TS→GD conversion.
 * Handles signals, enums, properties, accessor pairs, gd.getset(),
 * inner classes and methods. Constructors are in `constructor.ts`.
 */
import * as ts from '../../typescript/index.ts';
import { nullableGdType, tsTypeNodeToGdType } from '../common/index.ts';
import { isRenamedAwayClassName } from '../common/gd-names.ts';
import { TO_STRING_ERROR } from './text.ts';
import { emitClosed } from './prelude.ts';
import { overrideType } from './string-names.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { visitGdGetsetProperty } from './gd-getset.ts';
import { GENERATOR_ERROR } from './lambda.ts';
import {
  isAccessorMember,
  isWithoutValue,
  setterParameterName,
} from './accessor-field.ts';
import { isSetInConstructor } from './constructor.ts';
import { emitAnnotations, needsVariantForExport } from './annotations.ts';
import { emitDeclarationComments } from './member-comments.ts';
import { unsetFunction } from './emitted-type.ts';
import { emitFunctionEnd, writtenReturn } from './function-end.ts';
import { inferredFloat } from './number-variable.ts';
import { reportScriptMemberName } from './script-member-name.ts';
import { provenDictionaryType } from './typed-dictionary.ts';
import { emitOptionalMethod, isOptionalMethod } from './optional-method.ts';
import { missingParameters } from './override-signature.ts';
import { getEnclosingClass, isStaticMember } from './own-class-ref.ts';

// ── Signals ──────────────────────────────────────────────────

export function isSignalProperty(
  node: ts.PropertyDeclaration,
  t: TransformerDelegate,
): boolean {
  if (!node.initializer) return false;
  return t.isGdHelperCall(node.initializer, 'signal');
}

export function visitSignalDeclaration(
  node: ts.PropertyDeclaration,
  t: TransformerDelegate,
): void {
  const pos = t.getLineAndCol(node);
  const name = node.name.getText();
  const params = extractSignalParams(node, t);
  emitAnnotations([node], t);
  if (params.length > 0) {
    // GD permits untyped signal params (`signal foo(arg)`) — omit the `:
    // Variant` annotation when the TS type doesn't map to anything useful.
    const paramStr = params
      .map((p) => (p.type ? `${p.name}: ${p.type}` : p.name))
      .join(', ');
    t.emitter.writeLine(`signal ${name}(${paramStr})`, pos.line, pos.col);
  } else {
    t.emitter.writeLine(`signal ${name}`, pos.line, pos.col);
  }
}

function extractSignalParams(
  node: ts.PropertyDeclaration,
  t: TransformerDelegate,
): { name: string; type?: string }[] {
  if (!node.initializer || !ts.isCallExpression(node.initializer)) return [];
  const call = node.initializer;
  if (!call.typeArguments || call.typeArguments.length === 0) return [];
  const typeArg = call.typeArguments[0]!;
  if (!ts.isTupleTypeNode(typeArg)) return [];

  const params: { name: string; type?: string }[] = [];
  for (let i = 0; i < typeArg.elements.length; i++) {
    const element = typeArg.elements[i]!;
    let paramName: string;
    let typeNode: ts.TypeNode;
    if (ts.isNamedTupleMember(element)) {
      paramName = element.name.text;
      typeNode = element.type;
    } else {
      paramName = `arg${i + 1}`;
      typeNode = element;
    }
    const gdType = tsTypeNodeToGdType(
      typeNode,
      t.ctx.checker,
      t.currentClassName,
      t.ctx.registry,
    );
    params.push(
      gdType ? { name: paramName, type: gdType } : { name: paramName },
    );
  }
  return params;
}

// ── Enums ────────────────────────────────────────────────────

export function isEnumProperty(
  node: ts.PropertyDeclaration,
  t: TransformerDelegate,
): boolean {
  if (!node.initializer) return false;
  return t.isGdHelperCall(node.initializer, 'enum');
}

export function visitEnumDeclaration(
  node: ts.PropertyDeclaration,
  t: TransformerDelegate,
): void {
  // The legacy `static X = gd.enum(...)` form is no longer supported.
  // A native TS `enum X { ... }` in the paired namespace becomes a
  // GDScript `enum` of the script class (`file-scope.ts`).
  const name = node.name.getText();
  t.addDiagnostic(
    node,
    'error',
    `'static ${name} = gd.enum(...)' is no longer supported. ` +
      `Declare it in the namespace of the script class: ` +
      `\`export namespace ScriptClass { export enum ${toPascalCase(name)} { ... } }\`.`,
  );
}

// ── Properties ───────────────────────────────────────────────

export function visitPropertyDeclaration(
  node: ts.PropertyDeclaration,
  t: TransformerDelegate,
): void {
  const pos = t.getLineAndCol(node);
  const name = node.name.getText();

  // Inner class via the legacy `static X = class { ... }` form is no
  // longer supported. A class in the paired namespace becomes an inner
  // class of the script (`file-scope.ts`).
  if (node.initializer && ts.isClassExpression(node.initializer)) {
    t.addDiagnostic(
      node,
      'error',
      `Inline 'static ${name} = class { ... }' is no longer supported. ` +
        `Declare the class in the namespace of the script class: ` +
        `\`export namespace ScriptClass { export class ${name} { ... } }\`.`,
    );
    return;
  }

  reportPropertyOverride(name, node, t);
  if (name === 'toString' && !isStaticMember(node)) {
    t.addDiagnostic(node.name, 'error', TO_STRING_ERROR);
  }
  if (isStaticMember(node) && ts.isIdentifier(node.name)) {
    reportScriptMemberName(t, node.name);
  }

  // gd.getset
  if (node.initializer && t.isGdHelperCall(node.initializer, 'getset')) {
    visitGdGetsetProperty(name, node, node.initializer as ts.CallExpression, t);
    return;
  }

  const annotations = emitAnnotations([node], t);

  // `readonly` is a TS-only contract — the compiler enforces no
  // reassignment, but on the GD side it emits a plain `var` (or
  // `static var` when paired with `static`). Class-level constants
  // are declared via a paired `namespace ClassName { export const X = ... }`
  // block instead — that lifts into `const X = ...` inside the GD class.

  // `x?: T` starts unset, which GDScript can only say with `null`: it follows
  // `x: T | null`, so a value type goes out untyped. Typing it instead started
  // it at the zero value, which then travelled with every copy where
  // TypeScript had `undefined`.
  const typeArgs = [
    node.type,
    t.ctx.checker,
    t.currentClassName,
    t.ctx.registry,
  ] as const;
  let gdType = tsTypeNodeToGdType(...typeArgs);
  if (ts.isOptionalProperty(node) && gdType && gdType !== 'Variant') {
    gdType = nullableGdType(...typeArgs);
  }
  gdType =
    provenDictionaryType(t, node, unsetFunction(node, gdType)) ??
    inferredFloat(t, node);

  const staticPrefix = isStaticMember(node) ? 'static ' : '';
  if (
    staticPrefix &&
    !node.initializer &&
    gdType &&
    !ts.isDefiniteProperty(node) &&
    nullableGdType(...typeArgs) === null
  ) {
    t.addDiagnostic(
      node.name,
      'warning',
      `\`${name}\` has no first value: it is \`undefined\` in TypeScript, ` +
        'which only checks the fields of an instance, and an empty ' +
        `\`${gdType}\` in Godot. Write the value you want.`,
    );
  }
  let decl = `${staticPrefix}var ${name}`;
  if (gdType) decl += `: ${gdType}`;
  else if (needsVariantForExport(annotations, node.initializer)) {
    decl += `: Variant`;
  }

  if (
    node.initializer &&
    !isSetInConstructor(t, node, gdType) &&
    !t.isGdHelperCall(node.initializer, 'signal') &&
    !t.isGdHelperCall(node.initializer, 'enum')
  ) {
    decl += ` = ${emitClosed(t, node.initializer)}`;
  }

  t.emitter.writeLine(decl, pos.line, pos.col);
}

// ── Accessor Pair (get/set) ──────────────────────────────────

export function visitAccessorPair(
  name: string,
  getNode: ts.GetAccessorDeclaration | undefined,
  setNode: ts.SetAccessorDeclaration | undefined,
  t: TransformerDelegate,
): void {
  const nodes = [getNode, setNode]
    .filter((n) => n !== undefined)
    .sort((a, b) => a.pos - b.pos);
  const first = nodes[0]!;
  const pos = t.getLineAndCol(first);
  reportPropertyOverride(name, first, t);
  if (isStaticMember(first) && ts.isIdentifier(first.name)) {
    reportScriptMemberName(t, first.name);
  }

  // Without a getter it reads as `undefined`. A setter that keeps the value in
  // the property's own field means Godot's way, where reading gives the field.
  const isWriteOnly = !!setNode && isWithoutValue(t, setNode);
  let gdType: string | null = null;
  if (isWriteOnly) {
    // Only an untyped one can be `null`.
  } else if (getNode?.type) {
    gdType = tsTypeNodeToGdType(
      getNode.type,
      t.ctx.checker,
      t.currentClassName,
      t.ctx.registry,
    );
  } else if (
    setNode &&
    setNode.parameters.length > 0 &&
    setNode.parameters[0]!.type
  ) {
    gdType = tsTypeNodeToGdType(
      setNode.parameters[0]!.type,
      t.ctx.checker,
      t.currentClassName,
      t.ctx.registry,
    );
  }

  const annotations = emitAnnotations(nodes, t);
  if (!gdType && needsVariantForExport(annotations, undefined)) {
    gdType = 'Variant';
  }
  const typeSuffix = gdType ? `: ${gdType}` : '';
  const staticPrefix = isStaticMember(first) ? 'static ' : '';
  t.emitter.writeLine(
    `${staticPrefix}var ${name}${typeSuffix}:`,
    pos.line,
    pos.col,
  );
  t.emitter.indent();

  // The comments of the member written first stand above the `var`.
  const emitComments = (node: ts.Node) => {
    if (node !== first) {
      emitDeclarationComments(t, node);
    }
  };

  if (getNode?.body) {
    const getPos = t.getLineAndCol(getNode);
    emitComments(getNode);
    t.emitter.writeLine('get:', getPos.line, getPos.col);
    t.emitter.indent();
    t.visitBlock(getNode.body);
    const type = t.ctx.checker.getTypeAtLocation(getNode.name);
    emitFunctionEnd(t, getNode.body, type, gdType);
    t.emitter.dedent();
  } else {
    t.emitter.writeLine('get:', pos.line, pos.col);
    t.emitter.indent();
    t.emitter.writeLine(
      `return ${isWriteOnly ? 'null' : name}`,
      pos.line,
      pos.col,
    );
    t.emitter.dedent();
  }

  if (setNode?.body) {
    const setPos = t.getLineAndCol(setNode);
    const paramName = setterParameterName(t, name, setNode.parameters[0]);
    emitComments(setNode);
    t.emitter.writeLine(`set(${paramName}):`, setPos.line, setPos.col);
    t.emitter.indent();
    t.visitBlock(setNode.body);
    t.emitter.dedent();
  } else {
    const paramName = setterParameterName(t, name, undefined);
    t.emitter.writeLine(`set(${paramName}):`, pos.line, pos.col);
    t.emitter.indent();
    t.emitter.writeLine(`${name} = ${paramName}`, pos.line, pos.col);
    t.emitter.dedent();
  }

  t.emitter.dedent();
}

/**
 * GDScript overrides functions, never variables, and Godot answers a second
 * declaration with "The member already exists in parent class", which says
 * nothing about what to write instead. Only properties with accessors are
 * reported, where the intent is an override; a plain field is left to Godot.
 * An abstract property is the same thing seen from the parent.
 */
function reportPropertyOverride(
  name: string,
  node: ts.PropertyDeclaration | ts.AccessorDeclaration,
  t: TransformerDelegate,
): void {
  const instead =
    `Override a method instead: \`${name} = gd.getset({ get: ` +
    `this.get_${name}, set: null })\` in the parent calls the ` +
    `\`get_${name}()\` of the child.`;
  if (node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword)) {
    t.addDiagnostic(
      node,
      'error',
      `GDScript has abstract methods, but no abstract properties. ${instead}`,
    );
    return;
  }
  const base = getEnclosingClass(node)?.heritageClauses?.find(
    (c) => c.token === ts.SyntaxKind.ExtendsKeyword,
  )?.types[0];
  const inherited =
    base && t.ctx.checker.getTypeAtLocation(base).getProperty(name);
  // Every type also has the members of TypeScript's own `Object`.
  const parents = ts
    .getDeclarations(inherited)
    .filter(
      (d) =>
        !ts.isInterfaceDeclaration(d.parent) ||
        !isRenamedAwayClassName(d.parent.name.text),
    );
  if (parents.length === 0) return;
  if (![node, ...parents].some((d) => isAccessorMember(t, d))) return;
  t.addDiagnostic(
    node.name,
    'error',
    `\`${name}\` is already declared in a parent class, and GDScript can't ` +
      `override a property. ${instead}`,
  );
}

// ── Methods ──────────────────────────────────────────────────

export function visitMethodDeclaration(
  node: ts.MethodDeclaration,
  t: TransformerDelegate,
): void {
  const pos = t.getLineAndCol(node);
  const name = node.name.getText();
  const isStatic = isStaticMember(node);
  if (isStatic && ts.isIdentifier(node.name)) {
    reportScriptMemberName(t, node.name);
  }
  if (name === 'toString' && !isStatic) {
    t.addDiagnostic(node.name, 'error', TO_STRING_ERROR);
  }

  if (isOptionalMethod(node)) {
    emitOptionalMethod(t, node);
    return;
  }

  emitAnnotations([node], t);

  const isAbstract = node.modifiers?.some(
    (m) => m.kind === ts.SyntaxKind.AbstractKeyword,
  );
  if (isAbstract) t.emitter.writeLine('@abstract', pos.line, pos.col);
  emitFunction(t, node, `${isStatic ? 'static ' : ''}func ${name}`, isAbstract);
}

/**
 * A method or module function: `head` (`static func name`), then its
 * parameters, return type and body.
 */
export function emitFunction(
  t: TransformerDelegate,
  node: ts.MethodDeclaration | ts.FunctionDeclaration,
  head: string,
  isAbstract = false,
): void {
  const pos = t.getLineAndCol(node);
  const params = [
    ...(node.parameters.length > 0 ? [t.emitParameters(node.parameters)] : []),
    ...(ts.isMethodDeclaration(node) ? missingParameters(t, node) : []),
  ].join(', ');
  const returnType = overrideType(
    t,
    node,
    'returns',
    tsTypeNodeToGdType(
      node.type,
      t.ctx.checker,
      t.currentClassName,
      t.ctx.registry,
    ),
  );
  const returnAnnotation = returnType ? ` -> ${returnType}` : '';
  const signature = `${head}(${params})${returnAnnotation}`;

  // An `@abstract` function is the signature ALONE — Godot rejects a
  // body after it ("An abstract function cannot have a body") and also
  // rejects a bare trailing colon ("Expected indented block after
  // function declaration"). TS guarantees `abstract` members have no
  // body, so there is nothing to drop.
  if (isAbstract) {
    t.emitter.writeLine(signature, pos.line, pos.col);
    return;
  }

  t.emitter.writeLine(`${signature}:`, pos.line, pos.col);
  t.emitter.indent();
  if (node.asteriskToken) {
    t.addDiagnostic(node.asteriskToken, 'error', GENERATOR_ERROR);
  }
  if (node.body) {
    t.visitBlock(node.body);
    emitFunctionEnd(t, node.body, writtenReturn(t, node), returnType);
  } else {
    t.emitter.writeLine('pass', pos.line, pos.col);
  }
  t.emitter.dedent();
}

// ── Helpers ──────────────────────────────────────────────────

export function toPascalCase(str: string): string {
  return str
    .replace(/^[A-Z]+/, (m) => m.charAt(0) + m.slice(1).toLowerCase())
    .replace(/_([a-zA-Z])/g, (_, c: string) => c.toUpperCase())
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}
