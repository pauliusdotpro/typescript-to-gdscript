import { GDScriptParser } from '../../parser/gdscript/index.ts';
import { SyntaxType } from '../../parser/gdscript/types.ts';
import type { TransformResult } from '../common/index.ts';
import type { GodotClassRegistry } from '../../typings/godot-registry.ts';
import {
  type GdToTsContext,
  type UserClassInfo,
  buildGlobalEnumMap,
} from './context.ts';
import {
  extractGdTypeName,
  inferExprTypeStatic,
  isStaticFunction,
} from './type-inference.ts';
import { collectNestedEnums } from './class-scope.ts';
import { emitSourceFile } from './source-emitter.ts';
import { CommentTracker } from './comments.ts';
import { absoluteExtends } from './script-paths.ts';
import { fixSource } from './source-fixes.ts';
import { readExtends } from './file-scope-emitter.ts';
import { STRING_LINE_BREAK } from './literals.ts';
import { reportSyntaxErrors } from './report.ts';

// Re-export public types
export type { GdToTsContext } from './context.ts';
export type { UserClassInfo } from './context.ts';

export interface GdToTsOptions {
  /** GDScript source code */
  source: string;
  /** File path (for diagnostics) */
  filePath: string;
  /** Whether this is an addon file */
  isAddon?: boolean;
  /** Godot class registry for inherited member resolution (required) */
  registry: GodotClassRegistry;
  /** Additional GD source files in the project (for resolving user-defined class inheritance) */
  projectSources?: Array<{ source: string; filePath: string }>;
  /**
   * Signal handler type info resolved from .tscn scene connections.
   * Maps method name → array of typed parameters (Godot type names).
   * When a GDScript function matches a handler name and has untyped params,
   * the signal's parameter types are used instead.
   */
  signalHandlers?: Map<
    string,
    { params: Array<{ name: string; gdType: string }> }
  >;
  /**
   * Use `any` instead of `unknown` as the fallback for unresolvable types
   * (e.g. `gd.getset` without a GDScript type annotation and without a
   * typeof-able value expression). Less strict but more error-prone.
   */
  unsafeUseAny?: boolean;
  /** The project folder, `res://`, to resolve relative script paths against. */
  rootDir?: string;
  /**
   * Leave {@link INFERRED_TYPE_MARKER} on each `:=` declaration whose type the
   * source alone doesn't tell. Only for a caller that runs `runTsHelpers`
   * afterwards, which writes the type the checker finds and removes them.
   */
  markInferredTypes?: boolean;
  /**
   * @deprecated The single-file `convertGdToTs` no longer auto-emits
   * imports — that's done by {@link import('./inject-imports.ts').injectMissingImports}
   * at the batch level (driven by the `initial-convert-gd-to-ts` CLI command). The field is kept on
   * the options shape for API back-compat but is currently ignored.
   * The `injectMissingImports` post-pass takes its own
   * `generateGlobalClassTypes` flag.
   */
  generateGlobalClassTypes?: boolean;
}

/**
 * Extracts class info (class_name, extends, own members) from a GD source without full conversion.
 *
 * `filePath` is optional but recommended — it's stored on the resulting
 * {@link UserClassInfo} and consumed by the GD→TS converter when it
 * needs to emit cross-file `import { Foo } from './foo.js'` lines (the
 * module-scoped layout used when `generateGlobalClassTypes` is `false`).
 */
export function parseGdClassInfo(
  source: string,
  registry?: GodotClassRegistry,
  filePath?: string,
): UserClassInfo | null {
  const info = parseScriptInfo(source, registry, filePath);
  return info.name ? info : null;
}

/** Like {@link parseGdClassInfo}, with `''` for a script without `class_name`. */
function parseScriptInfo(
  source: string,
  registry?: GodotClassRegistry,
  filePath?: string,
): UserClassInfo {
  const parser = new GDScriptParser();
  const root = parser.parse(fixSource(source));

  let className = '';
  const members = new Set<string>();
  const staticMembers = new Set<string>();
  const enumNames = new Set<string>();
  const nestedEnums = new Set<string>();
  const memberTypes = new Map<string, string>();
  const addStatic = (name: string | undefined) => {
    if (!name) return;
    members.add(name);
    staticMembers.add(name);
  };

  for (const child of root.namedChildren) {
    const name = child.childForFieldName('name')?.text;
    if (child.type === SyntaxType.ClassNameStatement) {
      // `parseGdClassInfo` builds the user-class index keyed on the GD
      // identifier as written in the .gd source — keep it un-escaped
      // here so cross-file `extends Foo` lookups resolve regardless of
      // whether the parent has a `_`-prefix.
      className = name ?? '';
    } else if (
      child.type === SyntaxType.FunctionDefinition ||
      child.type === SyntaxType.ConstructorDefinition
    ) {
      if (!name || name === '_init') {
        members.add('constructor');
        continue;
      }
      if (isStaticFunction(child)) addStatic(name);
      else members.add(name);
      const returnType = child.childForFieldName('return_type');
      const returned = returnType && extractGdTypeName(returnType);
      if (returned) memberTypes.set(`${name}()`, returned);
    } else if (
      child.type === SyntaxType.VariableStatement ||
      child.type === SyntaxType.ExportVariableStatement ||
      child.type === SyntaxType.OnreadyVariableStatement ||
      child.type === SyntaxType.ConstStatement
    ) {
      if (!name) continue;
      const isStatic =
        child.type === SyntaxType.ConstStatement ||
        child.childForFieldName('static') !== null;
      if (isStatic) addStatic(name);
      else members.add(name);
      const typeNode = child.childForFieldName('type');
      const valueNode = child.childForFieldName('value');
      const type =
        (typeNode && extractGdTypeName(typeNode)) ??
        (valueNode && inferExprTypeStatic(valueNode, registry));
      if (type) memberTypes.set(name, type);
    } else if (child.type === SyntaxType.SignalStatement) {
      if (name) members.add(name);
    } else if (child.type === SyntaxType.ClassDefinition) {
      addStatic(name);
      if (name) collectNestedEnums(child, name, nestedEnums);
    } else if (child.type === SyntaxType.EnumDefinition) {
      addStatic(name);
      if (name) {
        enumNames.add(name);
        continue;
      }
      const body = child.childForFieldName('body');
      for (const e of body?.namedChildren ?? []) {
        const enumerator = e.childForFieldName('left')?.text;
        addStatic(enumerator);
        if (enumerator) memberTypes.set(enumerator, 'int');
      }
    }
  }

  return {
    name: className,
    extends: absoluteExtends(readExtends(root.namedChildren), filePath),
    members,
    staticMembers,
    enumNames,
    nestedEnums,
    memberTypes,
    filePath,
  };
}

type ProjectSources = NonNullable<GdToTsOptions['projectSources']>;

/** Per source list, since every file of a run is converted with the same one. */
const userClassIndex = new WeakMap<
  ProjectSources,
  Map<string, UserClassInfo>
>();

function indexUserClasses(
  sources: ProjectSources,
  registry: GodotClassRegistry,
): Map<string, UserClassInfo> {
  let index = userClassIndex.get(sources);
  if (!index) {
    index = new Map();
    for (const { source, filePath } of sources) {
      const info = parseScriptInfo(source, registry, filePath);
      // One without a name is still found by path (`extends "res://a.gd"`).
      index.set(info.name || filePath, info);
    }
    userClassIndex.set(sources, index);
  }
  return index;
}

export function convertGdToTs(options: GdToTsOptions): TransformResult {
  // Build user class index from project sources. `filePath` flows
  // through so the import-emission post-pass can compute relative
  // import specifiers when `generateGlobalClassTypes` is disabled.
  const userClasses = new Map(
    options.projectSources &&
      indexUserClasses(options.projectSources, options.registry),
  );
  // Also parse the current file so it's available for inner class extends resolution
  const selfInfo = parseGdClassInfo(
    options.source,
    options.registry,
    options.filePath,
  );
  if (selfInfo) userClasses.set(selfInfo.name, selfInfo);

  const parser = new GDScriptParser();
  const fixedSource = fixSource(options.source);
  const root = parser.parse(fixedSource);
  const ctx: GdToTsContext = {
    source: fixedSource,
    filePath: options.filePath,
    diagnostics: [],
    classMembers: new Set(),
    localVars: new Set(),
    localCopies: new Map(),
    copyNames: new Set(),
    linesBefore: null,
    localVarTypes: new Map(),
    classMemberTypes: new Map(),
    registry: options.registry,
    userClasses,
    className: '',
    staticMembers: new Set(),
    signalHandlers: options.signalHandlers ?? new Map(),
    globalEnumMap: buildGlobalEnumMap(options.registry),
    classTypeNames: new Set(),
    classEnumNames: new Set(),
    scope: null,
    inNamespace: false,
    comments: new CommentTracker(root),
    rootDir: options.rootDir,
    markInferredTypes: options.markInferredTypes ?? false,
    unsafeUseAny: options.unsafeUseAny ?? false,
    isAddon: options.isAddon ?? false,
  };

  reportSyntaxErrors(root, ctx);
  const code = emitSourceFile(root, ctx).replaceAll(STRING_LINE_BREAK, '\n');

  // NOTE: cross-file `import { Foo } from './foo.js'` lines are NOT
  // emitted here. They're added by `injectMissingImports` (in
  // `./inject-imports.ts`) at the batch level, after every `.gd` in
  // the project has been converted and written to disk. That pass
  // builds a real TS program and uses unresolved-name diagnostics
  // (TS code 2304/2503) to decide what to import — much more precise
  // than a per-file regex. Single-file callers like `generateAddonTypings`
  // pass `generateGlobalClassTypes: true`, which makes the inject pass
  // a no-op anyway, so no change is needed there.

  return {
    code,
    diagnostics: ctx.diagnostics,
  };
}

// Re-export functions used by source-emitter (needed for backward compat + internal use)
export {
  resolveAllInheritedMembers,
  resolveInheritedMemberTypes,
} from './context.ts';
