import type { TransformDiagnostic } from '../common/index.ts';
import type { GodotClassRegistry } from '../../typings/godot-registry.ts';
import { pathKey } from '../../utils/path-key.ts';
import type { ClassScope } from './class-scope.ts';
import type { CommentTracker } from './comments.ts';

/** Lightweight class info extracted from a GD source file */
export interface UserClassInfo {
  name: string;
  extends: string;
  members: Set<string>;
  /** The {@link members} that belong to the class: reached as `Name.member`. */
  staticMembers: Set<string>;
  /** The enums among {@link staticMembers}. */
  enumNames: Set<string>;
  /** Enums of its inner classes, by their dotted name (`Inner.Mode`). */
  nestedEnums: Set<string>;
  /** Known types of member variables (for gd.ops detection across inheritance) */
  memberTypes: Map<string, string>;
  /**
   * Absolute path of the `.gd` source where this class is declared.
   * Used to compute import specifiers when the GD→TS converter needs
   * to emit `import { Foo } from './foo.js'` for cross-file
   * references in the new module-scoped typings layout (i.e. when the
   * project's `generateGlobalClassTypes` is `false`).
   *
   * Optional for back-compat: parsed via `parseGdClassInfo` callers
   * that don't yet thread the file path through.
   */
  filePath?: string;
}

export interface GdToTsContext {
  source: string;
  filePath: string;
  diagnostics: TransformDiagnostic[];
  /** Known class-level member names (for self -> this resolution) */
  classMembers: Set<string>;
  /** Local variables in current scope (params + local vars) — these shadow classMembers */
  localVars: Set<string>;
  /** The locals a lambda has under another name, see `lambda-copies.ts`. */
  localCopies: Map<string, string>;
  /** Every name made for such a copy. */
  copyNames: Set<string>;
  /**
   * Lines to go in front of the statement being emitted. Null where an
   * expression runs again without its statement, as the condition of a loop.
   */
  linesBefore: string[] | null;
  /** Tracked types of local variables (for gd.ops detection) */
  localVarTypes: Map<string, string>;
  /** Tracked types of class member variables (for gd.ops detection) */
  classMemberTypes: Map<string, string>;
  /** Godot class registry for inherited member resolution */
  registry: GodotClassRegistry;
  /** User-defined class info from project sources */
  userClasses: Map<string, UserClassInfo>;
  /** Current method name (for super() → super.method() resolution) */
  currentMethodName?: string;
  /**
   * The TS-side class name. For named GD `class_name X`, this is `X`
   * (or `G_X` if the GD name began with an underscore — see
   * `escapeUnderscoreClassName`). For anonymous GD scripts (no
   * `class_name`), it is `_FilenameInUpperCamel`.
   */
  className: string;
  /** Static member names (const + static var) — accessed via ClassName, not this */
  staticMembers: Set<string>;
  /** Signal handler type info from .tscn connections (method name → param types) */
  signalHandlers: Map<
    string,
    { params: Array<{ name: string; gdType: string }> }
  >;
  /** Global enum constant → qualified name (e.g. "KEY_F21" → "Key.KEY_F21") */
  globalEnumMap: Map<string, string>;
  /** Class-level enum and inner class names (for type qualification: State → ClassName.State) */
  classTypeNames: Set<string>;
  /**
   * Subset of {@link classTypeNames} that are enums (not inner classes).
   * Used by IN-position widening to skip enums (which are numeric in TS)
   * while still widening reference-typed inner-class parameters.
   */
  classEnumNames: Set<string>;
  /** The class being emitted, with the ones around it; null outside any. */
  scope: ClassScope | null;
  /** True while emitting the paired `namespace`, where lifted names are bare. */
  inNamespace: boolean;
  /** Every `#` comment of the file, and whether it has been emitted. */
  comments: CommentTracker;
  /** The project folder, `res://`; needed to resolve relative paths. */
  rootDir: string | undefined;
  /** Leave a marker on a `:=` whose type the emitter can't tell. */
  markInferredTypes: boolean;
  /** Use `any` instead of `unknown` as the fallback for unresolvable types */
  unsafeUseAny: boolean;
  /**
   * True when converting a file under `addons/`. Anonymous addon classes
   * (no `class_name`) are emitted with the `_$CLASS$_` sentinel name
   * (see `ANONYMOUS_ADDON_CLASS_NAME` in `../common/index.ts`) instead
   * of the filename-derived `_FilenameInUpperCamel` used elsewhere.
   * Named addon classes are unaffected.
   */
  isAddon: boolean;
}

/** Build a map of bare global enum constant names → qualified TS names (e.g. "KEY_F21" → "Key.KEY_F21") */
export function buildGlobalEnumMap(
  registry: GodotClassRegistry,
): Map<string, string> {
  const map = new Map<string, string>();
  const data = registry.getData();
  for (const e of data.globalEnums) {
    for (const v of e.values) {
      map.set(v.name, `${e.name}.${v.name}`);
    }
  }
  return map;
}

/**
 * The class a GDScript class extends: its `extends`, or `RefCounted`, the
 * base Godot gives a class that names none. Both the emitted TS `extends`
 * and the inherited-member lookup use it, so a bare `get_reference_count()`
 * in such a class gets its `this.` like any inherited member.
 */
export function implicitBase(extendsClass: string | null | undefined): string {
  return extendsClass || 'RefCounted';
}

/**
 * Resolves all inherited members for a class, walking through user classes and Godot registry.
 */
export function resolveAllInheritedMembers(
  extendsClass: string,
  userClasses: Map<string, UserClassInfo>,
  registry: GodotClassRegistry,
): Set<string> {
  const allMembers = new Set<string>();
  let engineBase = extendsClass;
  for (const cls of scriptAncestors(extendsClass, userClasses)) {
    for (const name of cls.members) allMembers.add(name);
    engineBase = implicitBase(cls.extends);
  }
  // The registry walks the rest of the chain itself.
  if (registry.hasClass(engineBase)) {
    for (const name of registry.getAllMembers(engineBase)) allMembers.add(name);
  }
  return allMembers;
}

/** A script class by its name, or by its path (`extends "res://a.gd"`). */
function findScriptClass(
  target: string,
  userClasses: Map<string, UserClassInfo>,
): UserClassInfo | undefined {
  const [, scheme, path] = /^["'](res:\/)?(.*)["']$/.exec(target) ?? [];
  if (!path) return userClasses.get(target);
  // The project folder isn't known here, so `res://a/b.gd` is any `…/a/b.gd`.
  const key = scheme ? path : pathKey(path);
  for (const cls of userClasses.values()) {
    if (!cls.filePath) continue;
    const file = scheme
      ? cls.filePath.replace(/\\/g, '/')
      : pathKey(cls.filePath);
    if (scheme ? file.endsWith(key) : file === key) return cls;
  }
  return undefined;
}

/** The script classes from `className` upwards, the nearest first. */
export function* scriptAncestors(
  className: string,
  userClasses: Map<string, UserClassInfo>,
): Generator<UserClassInfo> {
  const visited = new Set<string>();
  let current = className;
  while (!visited.has(current)) {
    visited.add(current);
    const cls = findScriptClass(current, userClasses);
    if (!cls) return;
    yield cls;
    current = implicitBase(cls.extends);
  }
}

/**
 * Walks user class inheritance chain and copies memberTypes into the target map.
 * Does not overwrite types already present (own types take priority).
 */
export function resolveInheritedMemberTypes(
  extendsClass: string,
  userClasses: Map<string, UserClassInfo>,
  target: Map<string, string>,
): void {
  for (const cls of scriptAncestors(extendsClass, userClasses)) {
    for (const [name, type] of cls.memberTypes) {
      if (!target.has(name)) target.set(name, type);
    }
  }
}
