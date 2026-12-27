import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import {
  containsAwait,
  extractGdTypeName,
  isStaticFunction,
  staticExprType,
} from './type-inference.ts';
import { isDeclaredClass, isDeclaredEnum, tsTypeOf } from './type-names.ts';
import {
  emitAnnotationAsDecorator,
  emitDeclaredType,
  getAnnotations,
} from './members.ts';
import { takeCommentLines } from './comments.ts';
import { emitBody, emitStatementExpression } from './statements.ts';
import { emitExpr } from './expressions.ts';
import { isReferenceType } from '../common/index.ts';
import { escapeTsBindingName } from './identifiers.ts';
import {
  copyName,
  lambdaCopies,
  parameterNames,
  tsLocalName,
} from './lambda-copies.ts';
import { firstSyntaxChild, typeSourceText } from './syntax-children.ts';

/**
 * Widen a TS type for an IN position (function parameter, setter value,
 * signal tuple element). Appends ` | null` when `rawType` is a Godot
 * reference type and the TS text does not already include `null`.
 *
 * Godot permits null at every class-typed parameter; widening here makes
 * callers free to pass null just as GDScript callers are.
 */
/**
 * Match `null` as a standalone TS type token — `| null`, `null |`, or bare
 * `null`. Deliberately NOT a plain `.includes('null')` so identifiers like
 * `MyNullable` don't falsely suppress widening.
 */
function typeTextIncludesNull(text: string): boolean {
  return /(^|[\s|])null(\s*\||$)/.test(text);
}

export function widenInType(
  rawType: string,
  tsType: string | null,
  ctx: GdToTsContext,
): string | null {
  if (!tsType) return tsType;
  if (typeTextIncludesNull(tsType)) return tsType;
  // Skip enum references (numeric in TS); an engine class's comes as `int`.
  if (isDeclaredEnum(rawType, ctx) || tsType === 'int') return tsType;
  // Dotted references: inner-class access (`Config.Inner`) when the first
  // segment is an inner class, vs Godot class enum (`Node.ProcessMode`)
  // otherwise. Widen inner-class references; skip Godot class enums.
  if (rawType.includes('.')) {
    return isDeclaredClass(rawType, ctx) ? `${tsType} | null` : tsType;
  }
  if (!isReferenceType(rawType, ctx.registry)) return tsType;
  return `${tsType} | null`;
}

// ─── Functions ────────────────────────────────────────────────

export function emitFunction(
  node: SyntaxNode,
  ctx: GdToTsContext,
  isAbstract = false,
): string {
  const name = node.childForFieldName('name')?.text ?? 'unknown';
  // The grammar has a constructor node for a script's own `_init` only; an
  // inner class's comes as a function.
  if (name === '_init') return emitConstructor(node, ctx);
  const paramsNode = node.childForFieldName('parameters');
  const returnTypeNode = node.childForFieldName('return_type');
  const bodyNode = node.childForFieldName('body');

  // Annotations on the function's own line are its children.
  const annotations = getAnnotations(node);
  const childAbstract = annotations.some((ann) => ann.text === '@abstract');
  const decorators = annotations
    .filter((ann) => ann.text !== '@abstract')
    .map((ann) => `  ${emitAnnotationAsDecorator(ann, ctx)}\n`)
    .join('');

  // Create local scope for this function
  const savedLocals = ctx.localVars;
  const savedLocalTypes = ctx.localVarTypes;
  const savedMethodName = ctx.currentMethodName;
  ctx.localVars = new Set();
  ctx.localVarTypes = new Map();
  ctx.currentMethodName = name;
  collectParamNames(paramsNode, ctx);

  // Body `await` makes the function async in TS. Compute up front so the
  // return type can be wrapped in `Promise<…>` — TS requires async functions
  // to return a Promise. Abstract functions have no body, so they're never
  // async here.
  const isAsync = bodyNode ? containsAwait(bodyNode) : false;

  const params = paramsNode ? emitParams(paramsNode, ctx) : '';
  const returnType = returnTypeNode
    ? emitReturnType(returnTypeNode, ctx, isAsync)
    : '';

  // GDScript `@abstract func` — emit as TS native `abstract method(): T;`
  // (no body) regardless of whether the abstract flag came from the
  // outer emitSourceFile pass (top-level) or from a child `@abstract`
  // annotation (inner class). Native abstract round-trips cleanly:
  // forward TS→GD turns `abstract method(): T;` back into
  // `@abstract func method() -> T`.
  if (isAbstract || childAbstract) {
    ctx.localVars = savedLocals;
    ctx.localVarTypes = savedLocalTypes;
    ctx.currentMethodName = savedMethodName;
    return `${decorators}  abstract ${name}(${params})${returnType};`;
  }

  const body = emitFunctionBody(node, bodyNode, ctx);
  ctx.localVars = savedLocals;
  ctx.localVarTypes = savedLocalTypes;
  ctx.currentMethodName = savedMethodName;

  const asyncPrefix = isAsync ? 'async ' : '';
  // GDScript `static func` → TS `static method()`. `static` precedes `async`
  // (TS requires `static async`, not `async static`). Static methods are
  // accessed as `ClassName.method()` (see `emitCall` / `emitExpr` static-member
  // prefixing), so this keyword must be present for those calls to resolve.
  const staticPrefix = isStaticFunction(node) ? 'static ' : '';

  const signature = `${decorators}  ${staticPrefix}${asyncPrefix}${name}(${params})${returnType}`;
  return body ? `${signature} {\n${body}\n  }` : `${signature} {\n  }`;
}

/** A function's body; a comment behind its `:` becomes the first line. */
function emitFunctionBody(
  node: SyntaxNode,
  bodyNode: SyntaxNode | null,
  ctx: GdToTsContext,
): string {
  if (!bodyNode) return '';
  const header = takeCommentLines(
    node.startIndex,
    bodyNode.startIndex,
    ctx,
    '    ',
  );
  return [...header, emitBody(bodyNode, ctx, 2)].filter(Boolean).join('\n');
}

export function emitConstructor(node: SyntaxNode, ctx: GdToTsContext): string {
  const paramsNode = node.childForFieldName('parameters');
  const bodyNode = node.childForFieldName('body');

  // Create local scope for constructor
  const savedLocals = ctx.localVars;
  const savedLocalTypes = ctx.localVarTypes;
  ctx.localVars = new Set();
  ctx.localVarTypes = new Map();
  collectParamNames(paramsNode, ctx);

  const params = paramsNode ? emitParams(paramsNode, ctx) : '';
  const body = emitFunctionBody(node, bodyNode, ctx);
  ctx.localVars = savedLocals;
  ctx.localVarTypes = savedLocalTypes;

  // TypeScript has no decorators on a constructor.
  const annotations = getAnnotations(node)
    .map((ann) => `  // @gd.eval: ${ann.text}\n`)
    .join('');
  const signature = `${annotations}  constructor(${params})`;
  return body ? `${signature} {\n${body}\n  }` : `${signature} {\n  }`;
}

export function collectParamNames(
  paramsNode: SyntaxNode | null,
  ctx: GdToTsContext,
): void {
  if (!paramsNode) return;
  for (const child of paramsNode.namedChildren) {
    if (child.type === SyntaxType.Identifier) {
      ctx.localVars.add(child.text);
      ctx.localVarTypes.delete(child.text);
    } else if (
      child.type === SyntaxType.TypedParameter ||
      child.type === SyntaxType.DefaultParameter ||
      child.type === SyntaxType.TypedDefaultParameter
    ) {
      const name = child.namedChildren.find(
        (c) => c.type === SyntaxType.Identifier,
      )?.text;
      if (name) {
        ctx.localVars.add(name);
        ctx.localVarTypes.delete(name);
        // Track param type for operator overload inference
        const typeNode = child.childForFieldName('type');
        if (typeNode) {
          const typeName = extractGdTypeName(typeNode);
          const value = child.childForFieldName('value');
          const known = typeName ?? (value && staticExprType(value, ctx));
          if (known) ctx.localVarTypes.set(name, known);
        }
      }
    } else if (child.type === SyntaxType.VariadicParameter) {
      // Variadic param: `...args` or `...args: Array` — inner child holds the name
      const inner = child.namedChildren.find(
        (c) =>
          c.type === SyntaxType.Identifier ||
          c.type === SyntaxType.TypedParameter,
      );
      const name =
        inner?.type === SyntaxType.Identifier
          ? inner.text
          : inner?.namedChildren.find((c) => c.type === SyntaxType.Identifier)
              ?.text;
      if (name) ctx.localVars.add(name);
    }
  }
}

/**
 * The parameter's declared type node, or undefined when it has none.
 *
 * `func f(x := 1)` parses as a typed parameter whose type node is the
 * walrus itself, so reading the node's text yields `:=` and the emitted
 * signature becomes `x: := | null = 1`. There is no declared type here
 * — TypeScript infers one from the default, exactly as GDScript does —
 * and `emitTypeAnnotation` already treats `InferredType` this way for
 * locals and members.
 */
function declaredTypeNode(param: SyntaxNode): SyntaxNode | null {
  const typeNode = param.childForFieldName('type');
  if (!typeNode || typeNode.type === SyntaxType.InferredType) return null;
  return typeNode;
}

export function emitParams(paramsNode: SyntaxNode, ctx: GdToTsContext): string {
  // Look up signal handler info for the current method (if any)
  const handlerInfo = ctx.currentMethodName
    ? ctx.signalHandlers.get(ctx.currentMethodName)
    : undefined;

  const params: string[] = [];
  let paramIndex = 0;
  for (const child of paramsNode.namedChildren) {
    if (child.type === SyntaxType.Identifier) {
      const pname = escapeTsBindingName(child.text);
      // Untyped param — use signal handler type if available
      if (handlerInfo && paramIndex < handlerInfo.params.length) {
        const sigParam = handlerInfo.params[paramIndex]!;
        const tsType = widenInType(
          sigParam.gdType,
          tsTypeOf(sigParam.gdType, ctx),
          ctx,
        );
        params.push(tsType ? `${pname}: ${tsType}` : pname);
      } else {
        params.push(pname);
      }
      paramIndex++;
    } else if (child.type === SyntaxType.TypedParameter) {
      const name = escapeTsBindingName(
        child.namedChildren.find((c) => c.type === SyntaxType.Identifier)
          ?.text ?? '',
      );
      const typeNode = declaredTypeNode(child);
      const rawType = typeNode ? typeSourceText(typeNode) : '';
      const baseType = typeNode ? tsTypeOf(rawType, ctx) : null;
      const tsType = widenInType(rawType, baseType, ctx);
      params.push(tsType ? `${name}: ${tsType}` : name);
      paramIndex++;
    } else if (child.type === SyntaxType.DefaultParameter) {
      const name = escapeTsBindingName(
        child.namedChildren.find((c) => c.type === SyntaxType.Identifier)
          ?.text ?? '',
      );
      const value = child.childForFieldName('value');
      const valueText = value?.text?.trim() ?? '';
      // `param = null` → `param: unknown = null` (or `any` with unsafe flag)
      if (valueText === 'null') {
        const fallbackType = ctx.unsafeUseAny ? 'any' : 'unknown';
        params.push(`${name}: ${fallbackType} = null`);
      } else {
        const valueStr = value ? emitExpr(value, ctx) : '';
        params.push(`${name} = ${valueStr}`);
      }
      paramIndex++;
    } else if (child.type === SyntaxType.TypedDefaultParameter) {
      const name = escapeTsBindingName(
        child.namedChildren.find((c) => c.type === SyntaxType.Identifier)
          ?.text ?? '',
      );
      const typeNode = declaredTypeNode(child);
      const value = child.childForFieldName('value');
      const rawType = typeNode ? typeSourceText(typeNode) : '';
      const baseType = typeNode ? tsTypeOf(rawType, ctx) : null;
      const valueText = value?.text?.trim() ?? '';
      // `param: Type = null` → `param: Type | null = null` (all types get
      // widened — see existing tests). For non-null defaults, widen only
      // reference types (IN rule).
      if (valueText === 'null') {
        const typeStr = baseType ? `: ${baseType} | null` : ': unknown';
        params.push(`${name}${typeStr} = null`);
      } else {
        const tsType = widenInType(rawType, baseType, ctx);
        const valueStr = value ? emitExpr(value, ctx) : '';
        const typeStr = tsType ? `: ${tsType}` : emitDeclaredType(child, ctx);
        params.push(`${name}${typeStr} = ${valueStr}`);
      }
      paramIndex++;
    } else if (child.type === SyntaxType.VariadicParameter) {
      // Variadic: `...args` → `...args: any[]`, `...args: Array` → `...args: Array<unknown>`
      const inner = child.namedChildren.find(
        (c) =>
          c.type === SyntaxType.Identifier ||
          c.type === SyntaxType.TypedParameter,
      );
      if (inner?.type === SyntaxType.Identifier) {
        params.push(`...${escapeTsBindingName(inner.text)}: any[]`);
      } else if (inner?.type === SyntaxType.TypedParameter) {
        const name = escapeTsBindingName(
          inner.namedChildren.find((c) => c.type === SyntaxType.Identifier)
            ?.text ?? '',
        );
        const typeNode = inner.childForFieldName('type');
        const rawType = typeNode ? typeSourceText(typeNode) : '';
        const tsType = rawType ? tsTypeOf(rawType, ctx) : null;
        // GDScript varargs always collect into an Array. The mapped TS type
        // for `Array` is already `Array<unknown>`, so use it directly.
        // For any other type, it's already an array-like form.
        params.push(`...${name}: ${tsType ?? 'any[]'}`);
      }
      paramIndex++;
    }
  }
  return params.join(', ');
}

/**
 * Emit a TypeScript return-type annotation from a GDScript return type node.
 *
 * When `isAsync` is true the resolved type is wrapped in `Promise<…>` so the
 * emitted signature is valid TS for an `async` method/lambda (TS rejects a
 * bare non-Promise return type on an async function).
 */
export function emitReturnType(
  typeNode: SyntaxNode,
  ctx: GdToTsContext,
  isAsync = false,
): string {
  const tsType = tsTypeOf(extractGdTypeName(typeNode) ?? '', ctx);
  return isAsync ? `: Promise<${tsType}>` : `: ${tsType}`;
}

// ─── Lambda ───────────────────────────────────────────────────

export function emitLambda(node: SyntaxNode, ctx: GdToTsContext): string {
  const paramsNode = node.childForFieldName('parameters');
  const returnTypeNode = node.childForFieldName('return_type');
  const bodyNode = node.childForFieldName('body');

  const { firstLines, names, given } = writeCopies(node, ctx);

  // Register lambda params in scope for type inference (e.g. operator overload detection)
  const savedLocalVars = new Set(ctx.localVars);
  const savedLocalVarTypes = new Map(ctx.localVarTypes);
  const savedCopies = ctx.localCopies;
  ctx.localCopies = new Map([...savedCopies, ...names]);
  for (const name of parameterNames(node)) ctx.localCopies.delete(name);
  collectParamNames(paramsNode, ctx);

  // `await` inside a lambda body makes it an async arrow function; wrap the
  // return type in `Promise<…>` for the same reason as for `emitFunction`.
  const isAsync = bodyNode ? containsAwait(bodyNode) : false;
  const asyncPrefix = isAsync ? 'async ' : '';

  const params = paramsNode ? emitParams(paramsNode, ctx) : '';
  const returnType = returnTypeNode
    ? emitReturnType(returnTypeNode, ctx, isAsync)
    : '';
  const header = `${asyncPrefix}(${params})${returnType} =>`;
  const result = `${header} ${emitLambdaBody(bodyNode, firstLines, ctx)}`;

  // Restore scope
  ctx.localVars = savedLocalVars;
  ctx.localVarTypes = savedLocalVarTypes;
  ctx.localCopies = savedCopies;
  if (given.length === 0) return result;
  const [copies, values] = [given.map(([c]) => c), given.map(([, v]) => v)];
  return `((${copies.join(', ')}) => ${result})(${values.join(', ')})`;
}

function emitLambdaBody(
  bodyNode: SyntaxNode | null,
  firstLines: readonly string[],
  ctx: GdToTsContext,
): string {
  const [stmt, ...rest] = bodyNode?.namedChildren ?? [];
  const returned =
    stmt?.type === SyntaxType.ReturnStatement
      ? firstSyntaxChild(stmt)
      : undefined;
  const value =
    stmt?.type === SyntaxType.ExpressionStatement
      ? stmt.namedChildren[0]
      : undefined;
  // A body of one expression has no line of its own for what goes before it.
  if (rest.length === 0 && (returned || value)) {
    const outerLines = ctx.linesBefore;
    ctx.linesBefore = [];
    const text = returned
      ? emitExpr(returned, ctx)
      : emitStatementExpression(value!, ctx);
    const lines = [...firstLines, ...ctx.linesBefore];
    ctx.linesBefore = outerLines;
    if (lines.length === 0) return returned ? text : `{ ${text}; }`;
    const all = [...lines, `${returned ? 'return ' : ''}${text};`];
    return `{\n${all.map((line) => `    ${line}`).join('\n')}\n  }`;
  }
  const body = bodyNode ? emitBody(bodyNode, ctx, 2) : '';
  const lines = firstLines.map((line) => `    ${line}\n`).join('');
  return `{\n${lines}${body}\n  }`;
}

/**
 * Write out the copies a lambda has of the locals around it, where sharing the
 * variable would give another result.
 */
function writeCopies(
  node: SyntaxNode,
  ctx: GdToTsContext,
): {
  /** Go first in the lambda: the copies that it changes. */
  firstLines: string[];
  /** The names of the copies in the lambda. */
  names: Map<string, string>;
  /** Copies that have no line to go on, with their values. */
  given: [string, string][];
} {
  const firstLines: string[] = [];
  const names = new Map<string, string>();
  const given: [string, string][] = [];
  for (const { name, changesLater, changesInside } of lambdaCopies(node, ctx)) {
    let value = tsLocalName(ctx, name);
    if (changesLater) {
      const copy = copyName(ctx, name);
      if (ctx.linesBefore) ctx.linesBefore.push(`const ${copy} = ${value};`);
      else given.push([copy, value]);
      value = copy;
    }
    if (changesInside) {
      const copy = copyName(ctx, name);
      const gdType = ctx.localVarTypes.get(name);
      const type = gdType && widenInType(gdType, tsTypeOf(gdType, ctx), ctx);
      firstLines.push(`let ${copy}${type ? `: ${type}` : ''} = ${value};`);
      value = copy;
    }
    names.set(name, value);
  }
  return { firstLines, names, given };
}
