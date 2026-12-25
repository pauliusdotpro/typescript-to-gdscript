/**
 * GDScript type names → TypeScript: which class or enum a name means where it
 * is written, and how TypeScript reaches it from there.
 */
import { sanitizeClassName } from '../../typings/type-mapping.ts';
import type { GodotClassRegistry } from '../../typings/godot-registry.ts';
import { escapeUnderscoreClassName } from '../common/index.ts';
import {
  implicitBase,
  scriptAncestors,
  type GdToTsContext,
  type UserClassInfo,
} from './context.ts';

interface TypeReference {
  /** The TypeScript text for the name. */
  text: string;
  isEnum: boolean;
}

/**
 * The enum or inner class a type name means: declared in this class, in one
 * around it, or in a script class it inherits from. Handles both bare
 * (`Inner`) and dotted (`Config.Inner`) names by their first segment.
 *
 *   Inner         (inside Config, which declares it)       → Config.Inner
 *   Config.Inner  (inside _Anonym, which declares Config)  → _Anonym.Config.Inner
 *   Node          (declared by none of them)               → null
 */
function findDeclaredType(
  raw: string,
  ctx: GdToTsContext,
): TypeReference | null {
  const first = raw.split('.')[0] ?? raw;
  if (ctx.classTypeNames.has(first)) {
    return {
      text: `${ctx.className}.${raw}`,
      isEnum:
        ctx.classEnumNames.has(first) || !!ctx.scope?.nestedEnums.has(raw),
    };
  }
  // Around an inner class is the namespace it is declared in, so the names of
  // the outer classes are in scope there.
  for (let scope = ctx.scope?.outer; scope; scope = scope.outer) {
    if (scope.classTypeNames.has(first)) {
      const isEnum =
        scope.classEnumNames.has(first) || scope.nestedEnums.has(raw);
      return { text: raw, isEnum };
    }
  }
  const owner = ctx.scope?.inheritedStatics.get(first);
  if (!owner) return null;
  const cls = ctx.userClasses.get(owner);
  const isEnum = cls?.enumNames.has(first) || cls?.nestedEnums.has(raw);
  return { text: `${owner}.${raw}`, isEnum: isEnum ?? false };
}

/** True when `raw` names an enum of a script class, so a number. */
export function isDeclaredEnum(raw: string, ctx: GdToTsContext): boolean {
  return !!findDeclaredType(raw, ctx)?.isEnum;
}

/** True when `raw` names an enum of any kind: declared, engine or global. */
export function isEnumTypeName(raw: string, ctx: GdToTsContext): boolean {
  if (isDeclaredEnum(raw, ctx) || isEngineClassEnum(raw, ctx)) return true;
  if (ctx.registry.isGlobalEnum(raw)) return true;
  const [owner, name, ...rest] = raw.split('.');
  if (!owner || !name || rest.length > 0) return false;
  return ctx.userClasses.get(owner)?.enumNames.has(name) ?? false;
}

/** True when `raw` names an inner class (or something in one). */
export function isDeclaredClass(raw: string, ctx: GdToTsContext): boolean {
  return findDeclaredType(raw, ctx)?.isEnum === false;
}

/**
 * If `raw` names the CURRENT class — accounting for the GD `_Foo` → TS
 * `G_Foo` escape applied to the class declaration (`escapeUnderscoreClassName`,
 * non-addon) — return the emitted TS class name (`ctx.className`). Otherwise
 * `null`.
 *
 * Only the self class is matched here: other user classes are left verbatim so
 * the batch import-injection pass (which keys on the un-escaped GD name) keeps
 * resolving them. Anonymous (filename-derived) class names like `_Anonym` are
 * never `G_`-escaped, so they only match via the exact-equality branch — a
 * no-op — and qualified forms (`G_Foo.Inner`, `_Anonym.Mode`) never match.
 */
export function selfClassNameIfMatches(
  raw: string,
  ctx: GdToTsContext,
): string | null {
  if (!ctx.className || !raw) return null;
  if (raw === ctx.className) return ctx.className;
  if (!ctx.isAddon && escapeUnderscoreClassName(raw) === ctx.className) {
    return ctx.className;
  }
  return null;
}

/**
 * The name TypeScript reaches a class-level type or the script class by, or
 * null when `raw` is neither and stays as written.
 */
export function resolveTypeName(
  raw: string,
  ctx: GdToTsContext,
): string | null {
  return findDeclaredType(raw, ctx)?.text ?? selfClassNameIfMatches(raw, ctx);
}

/** A GDScript type annotation as TypeScript. */
export function tsTypeOf(gdType: string, ctx: GdToTsContext): string {
  switch (gdType) {
    case 'bool':
      return 'boolean';
    case 'String':
    case 'StringName':
      return 'string';
    case 'int':
    case 'float':
    case 'void':
    case 'null':
    case 'Dictionary':
      return gdType;
    case 'Array':
      return 'Array<any>';
    // A Variant holds anything, so reading one needs a check: `unknown`,
    // like every other type GD→TS cannot name (`any` with --unsafe-use-any).
    case 'Variant':
      return ctx.unsafeUseAny ? 'any' : 'unknown';
  }
  // Array[T] -> Array<T>. The element type is part of what an array is at run
  // time: Godot refuses an `Array[StringName]` where `Array[String]` is
  // declared, so StringName keeps its name here.
  if (gdType.startsWith('Array[')) {
    const element = gdType.slice(6, -1).trim();
    return `Array<${element === 'StringName' ? element : tsTypeOf(element, ctx)}>`;
  }
  // Dictionary[K, V] -> Dictionary<K, V>
  if (gdType.startsWith('Dictionary[')) {
    const [key, value] = splitTypeArguments(gdType);
    const tsKey = key ? tsTypeOf(key, ctx) : 'unknown';
    const tsValue = value ? tsTypeOf(value, ctx) : 'unknown';
    return `Dictionary<${tsKey}, ${tsValue}>`;
  }
  const declared = resolveTypeName(gdType, ctx);
  if (declared) return declared;
  // An engine class's enum (`Node.ProcessMode`, or inherited through
  // a script class like `MyControl.LayoutPreset`): widen migration
  // annotations to `int` so bitmasks, raw ints, and subclass-qualified
  // names still check; the numeric enum members remain assignable to `int`.
  if (isEngineClassEnum(gdType, ctx)) return 'int';
  // Class type or unknown — keep as-is, except an engine class the
  // typings renamed to dodge a JS global: GDScript's `Object` is TS's
  // `GodotObject`, and TS's own `Object` type is the plain-object
  // interface, a different thing entirely.
  return sanitizeClassName(gdType);
}

/**
 * The arguments of a generic GDScript type, split on its top-level commas:
 * `Dictionary[int, Array[String]]` → ['int', 'Array[String]'].
 */
export function splitTypeArguments(type: string): string[] {
  const start = type.indexOf('[');
  const inner = start === -1 ? '' : type.slice(start + 1, -1);
  const args: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of inner) {
    if (ch === '[') depth++;
    else if (ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

/**
 * True for `Class.Enum` naming an enum of an engine class — named through
 * the engine class itself or through a script class that inherits it
 * (`MyControl.LayoutPreset`) — and for a bare `LayoutPreset` in a class that
 * inherits it. A script class in between that declares a member of that name
 * owns it: its own enum, which TypeScript declares.
 */
function isEngineClassEnum(gdType: string, ctx: GdToTsContext): boolean {
  const [enumName, owner] = gdType.split('.').reverse();
  if (!enumName || gdType.split('.').length > 2) return false;
  if (owner) {
    return declaresEngineEnum(owner, enumName, ctx.registry, ctx.userClasses);
  }
  if (ctx.registry.hasClass(gdType) || ctx.userClasses.has(gdType)) {
    return false;
  }
  for (let scope = ctx.scope; scope; scope = scope.outer) {
    const { base } = scope;
    if (declaresEngineEnum(base, enumName, ctx.registry, ctx.userClasses)) {
      return true;
    }
  }
  return false;
}

function declaresEngineEnum(
  className: string,
  enumName: string,
  registry: GodotClassRegistry,
  userClasses: Map<string, UserClassInfo>,
): boolean {
  let owner = className;
  for (const cls of scriptAncestors(className, userClasses)) {
    if (cls.members.has(enumName)) return false;
    owner = implicitBase(cls.extends);
  }
  return registry.isClassEnum(owner, enumName);
}
