import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import {
  extractGdTypeName,
  inferExprType,
  staticExprType,
} from './type-inference.ts';
import { tsTypeOf } from './type-names.ts';
import { emitCommaList, emitExpr } from './expressions.ts';
import { widenInType } from './functions.ts';
import { emitSetgetVariable } from './setget.ts';
import { escapeTsBindingName } from './identifiers.ts';
import { syntaxChildren, typeSourceText } from './syntax-children.ts';

// ─── Comments ─────────────────────────────────────────────────

/** Convert a triple-quoted GDScript string to a JS block comment */
export function emitBlockComment(text: string, indent: string): string {
  const content = text
    .replace(/^r?("""|''')|("""|''')$/g, '')
    .replace(/\*\//g, '* /');
  // Single-line: /* content */
  if (!content.includes('\n')) {
    return `${indent}/* ${content.trim()} */`;
  }
  // Multiline: strip common leading whitespace, then re-indent
  const rawLines = content.split('\n');
  const nonEmptyLines = rawLines.filter((l) => l.trim() !== '');
  const minIndent = nonEmptyLines.reduce((min, l) => {
    const leading = l.match(/^(\s*)/)?.[1]?.length ?? 0;
    return Math.min(min, leading);
  }, Infinity);
  const stripped = nonEmptyLines.map((l) => l.slice(minIndent));

  const result: string[] = [];
  result.push(`${indent}/*`);
  for (const line of stripped) {
    result.push(`${indent}${line.trimEnd()}`);
  }
  result.push(`${indent}*/`);
  return result.join('\n');
}

// ─── Signals ──────────────────────────────────────────────────

export function emitSignal(node: SyntaxNode, ctx: GdToTsContext): string {
  const name = node.childForFieldName('name')?.text ?? '';
  const paramsNode = node.childForFieldName('parameters');

  if (paramsNode && paramsNode.namedChildren.length > 0) {
    const types = emitSignalParamTypes(paramsNode, ctx);
    return `  ${name} = gd.signal<[${types}]>();`;
  }

  return `  ${name} = gd.signal();`;
}

export function emitSignalParamTypes(
  paramsNode: SyntaxNode,
  ctx: GdToTsContext,
): string {
  // Each element carries the parameter's name as its tuple label: TS→GD
  // reads the labels back as the signal's parameter names, so without them
  // `signal hit(amount: int)` returned as `signal hit(arg1: int)`.
  const types: string[] = [];
  for (const child of paramsNode.namedChildren) {
    if (child.type === SyntaxType.TypedParameter) {
      const name =
        child.namedChildren.find((c) => c.type === SyntaxType.Identifier)
          ?.text ?? '';
      const typeNode = child.childForFieldName('type');
      const rawType = typeNode ? typeSourceText(typeNode) : '';
      const baseType = typeNode ? tsTypeOf(rawType, ctx) : 'any';
      const widened = widenInType(rawType, baseType, ctx);
      types.push(`${escapeTsBindingName(name)}: ${widened ?? 'any'}`);
    } else if (child.type === SyntaxType.Identifier) {
      types.push(`${escapeTsBindingName(child.text)}: any`);
    }
  }
  return types.join(', ');
}

// ─── Variables ────────────────────────────────────────────────

export function emitClassVariable(
  node: SyntaxNode,
  ctx: GdToTsContext,
): string {
  const annotations = getAnnotations(node);
  const isStatic = node.childForFieldName('static') !== null;
  const name = node.childForFieldName('name')?.text ?? '';
  const typeNode = node.childForFieldName('type');
  const valueNode = node.childForFieldName('value');

  // Detect setget clause (inline `get: ... set(v): ...` OR `get = fn, set = fn`)
  const setgetNode = node.namedChildren.find(
    (c) => c.type === SyntaxType.Setget,
  );

  let decorators = '';
  for (const ann of annotations) {
    decorators += `  ${emitAnnotationAsDecorator(ann, ctx)}\n`;
  }

  const staticPrefix = isStatic ? 'static ' : '';
  const typeAnnotation = emitDeclaredType(node, ctx);

  // If there's a setget clause, delegate to specialized emitter
  if (setgetNode) {
    return emitSetgetVariable(
      name,
      typeNode,
      typeAnnotation,
      valueNode,
      setgetNode,
      decorators,
      staticPrefix,
      ctx,
    );
  }

  const isTyped = typeNode && typeNode.type !== SyntaxType.InferredType;
  const fieldType = isTyped
    ? typeAnnotation
    : (untypedValueType(valueNode, ctx) ?? typeAnnotation);
  const value = valueNode
    ? emitExpr(valueNode, ctx)
    : isStatic && isTyped
      ? emptyValue(typeNode.text, ctx)
      : null;
  const init = value !== null ? ` = ${value}` : '';
  return `${decorators}  ${staticPrefix}${name}${fieldType}${init};`;
}

/**
 * What a typed `static var` without a value starts at, written out: TypeScript
 * leaves such a field `undefined`, without an error, and has no `!` for it.
 */
function emptyValue(gdType: string, ctx: GdToTsContext): string | null {
  const name = gdType.replace(/\[.*$/, '').trim();
  const literals: Record<string, string> = {
    int: '0',
    float: '0',
    bool: 'false',
    String: "''",
    Array: '[]',
    Dictionary: '{}',
  };
  if (literals[name] !== undefined) return literals[name];
  return ctx.registry?.isConstructor(name) ? `${name}()` : null;
}

/**
 * The annotation for an untyped variable whose initializer TypeScript would
 * type too narrowly. A GD untyped `var` is a Variant: `var a = null` still
 * takes anything later (same fallback as a `= null` parameter in
 * `emitParams`, functions.ts), and `var a = []` / `var d = {}` would be
 * `never[]` / `{}` — they get the type an explicit `: Array` /
 * `: Dictionary` gets instead.
 */
function untypedValueType(
  valueNode: SyntaxNode | null,
  ctx: GdToTsContext,
): string | null {
  if (valueNode?.type === SyntaxType.Null) {
    return `: ${ctx.unsafeUseAny ? 'any' : 'unknown'}`;
  }
  const emptyCollection =
    (valueNode?.type === SyntaxType.Array ||
      valueNode?.type === SyntaxType.Dictionary) &&
    syntaxChildren(valueNode).length === 0;
  if (!emptyCollection) return null;
  const gdType = valueNode.type === SyntaxType.Array ? 'Array' : 'Dictionary';
  return `: ${tsTypeOf(gdType, ctx)}`;
}

// GD class-body `const X = ...` declarations are lifted into the
// paired `export namespace ClassName { export const X = ... }` block
// by the file-scope emitter, not emitted as a class member. (Previously
// there was an `emitConstStatement` here that produced `static readonly`,
// but the namespace-merge pattern superseded it.)

export function emitLocalVariable(
  node: SyntaxNode,
  ctx: GdToTsContext,
  indent: string,
  keyword: 'let' | 'const' = 'let',
): string {
  const name = node.childForFieldName('name')?.text ?? '';
  const typeNode = node.childForFieldName('type');
  const valueNode = node.childForFieldName('value');

  // Register as local variable before emitting value (to avoid this. prefix in self-reference)
  ctx.localVars.add(name);

  // Track variable type from explicit annotation or inferred from initializer
  const inferredType =
    (typeNode && extractGdTypeName(typeNode)) ??
    (valueNode && inferExprType(valueNode, ctx));
  if (inferredType) ctx.localVarTypes.set(name, inferredType);
  // A variable declared again in another block starts over.
  else ctx.localVarTypes.delete(name);

  // An empty collection would be an implicit `any[]` / a `{}` without keys.
  // `let a = null` needs nothing: TypeScript lets that one take any value.
  const isTyped = typeNode && typeNode.type !== SyntaxType.InferredType;
  const emptyType =
    isTyped || valueNode?.type === SyntaxType.Null
      ? null
      : untypedValueType(valueNode, ctx);
  const typeAnnotation = emptyType ?? emitDeclaredType(node, ctx);
  const init = valueNode ? ` = ${emitExpr(valueNode, ctx)}` : '';
  // Emit the binding under a TS-legal name if it collides with a reserved word
  // (`localVars` stays keyed on the GD name so references resolve as locals;
  // `emitExpr` re-applies the same deterministic escape at each reference).
  const tsName = escapeTsBindingName(name);

  return `${indent}${keyword} ${tsName}${typeAnnotation}${init};`;
}

// ─── Type Annotations ─────────────────────────────────────────

/**
 * Stands where the type of a `:=` belongs until the `inferred-types` post-pass
 * replaces it (see `GdToTsOptions.markInferredTypes`).
 */
export const INFERRED_TYPE_MARKER = '/*:=*/';

/**
 * The `: T` of a variable, constant or parameter; empty when it has none.
 * GDScript's `:=` fixes the type, which TypeScript's own inference does not
 * carry back (`number` is `int` or `float`), so its type is written out.
 */
export function emitDeclaredType(
  declaration: SyntaxNode,
  ctx: GdToTsContext,
): string {
  const typeNode = declaration.childForFieldName('type');
  if (!typeNode) return '';
  const declared = extractGdTypeName(typeNode);
  if (declared) return `: ${tsTypeOf(declared, ctx)}`;
  const value = declaration.childForFieldName('value');
  const inferred = value && staticExprType(value, ctx);
  if (inferred) return `: ${tsTypeOf(inferred, ctx)}`;
  return ctx.markInferredTypes ? INFERRED_TYPE_MARKER : '';
}

// ─── Annotations / Decorators ─────────────────────────────────

export function getAnnotations(node: SyntaxNode): SyntaxNode[] {
  const annotations: SyntaxNode[] = [];
  for (const child of node.namedChildren) {
    if (child.type === SyntaxType.Annotations) {
      for (const ann of child.namedChildren) {
        if (ann.type === SyntaxType.Annotation) {
          annotations.push(ann);
        }
      }
    }
  }
  return annotations;
}

export function emitAnnotationAsDecorator(
  node: SyntaxNode,
  ctx: GdToTsContext,
): string {
  const name = syntaxChildren(node)[0]?.text ?? '';
  const argsNode = node.childForFieldName('arguments');
  const args = argsNode ? emitCommaList(argsNode.namedChildren, ctx) : '';

  // GDScript @export → TS @exports (avoids TS keyword conflict)
  const tsName = name === 'export' ? 'exports' : name;
  // Parameterized annotations need () even when called without args in GD
  const isBare = !args && ctx.registry.isBareAnnotation(name);
  return isBare ? `@${tsName}` : `@${tsName}(${args})`;
}
