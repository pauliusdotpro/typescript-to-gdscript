import {
  returnTypeOf,
  type ApiArgument,
  type ApiEnum,
  type ApiMethod,
  type BuiltinClass,
  type EngineApi,
  type EngineClass,
} from './engine-api-dump.ts';
import type {
  Declared,
  DeclaredClass,
  Parameter,
  Typings,
} from './engine-api-typings.ts';

/** One difference: `kind` groups them, `what` names the member. */
export interface Difference {
  kind: string;
  what: string;
  detail: string;
}

export const tsName = (name: string): string =>
  name === 'Object' ? 'GodotObject' : name;

const PRIMITIVES: Record<string, string> = {
  bool: 'boolean',
  String: 'string',
  StringName: 'string',
  Variant: 'unknown',
  Nil: 'unknown',
  Array: 'Array<unknown>',
};
const ARRAY_OF_VARIANT_TYPE: Record<string, string> = {
  '27': 'Dictionary',
  '28': 'Array<unknown>',
};

/** How the typings write a type of the engine. */
export function tsTypeOf(type: string | undefined): string {
  if (type === undefined) return 'void';
  if (type.startsWith('enum::'))
    return tsName(type.slice(6)).replace(/^Object\./, 'GodotObject.');
  if (type.startsWith('bitfield::')) return 'int';
  if (type.startsWith('typedarray::')) {
    const element = type.slice(12);
    const hinted = /^(\d+)\/\d+:(.*)$/.exec(element);
    return `Array<${tsTypeOf(hinted ? hinted[2] || ARRAY_OF_VARIANT_TYPE[hinted[1]!] : element)}>`;
  }
  if (type.startsWith('typeddictionary::')) {
    const [key, value] = type.slice(17).split(';');
    return `Dictionary<${tsTypeOf(key)}, ${tsTypeOf(value)}>`;
  }
  if (type.includes(',')) {
    return type
      .split(',')
      .filter((t) => !t.startsWith('-'))
      .map(tsTypeOf)
      .join(' | ');
  }
  return PRIMITIVES[type] ?? tsName(type);
}

/** A type only C++ code can have. */
export const isPointer = (type: string | undefined): boolean =>
  type?.includes('*') ?? false;

export function compareWithEngine(
  api: EngineApi,
  typings: Typings,
): Difference[] {
  return new Comparison(api, typings).run();
}

class Comparison {
  readonly differences: Difference[] = [];
  private readonly api: EngineApi;
  private readonly typings: Typings;
  private readonly engineClasses: Map<string, EngineClass>;

  constructor(api: EngineApi, typings: Typings) {
    this.api = api;
    this.typings = typings;
    this.engineClasses = new Map(api.classes.map((c) => [c.name, c]));
  }

  run(): Difference[] {
    const singletons = new Set(this.api.singletons.map((s) => s.name));
    for (const c of this.api.classes)
      this.engineClass(c, singletons.has(c.name));
    for (const c of this.api.builtin_classes) this.builtinClass(c);
    for (const f of this.api.utility_functions)
      this.callable('function', f.name, f, this.typings.functions.get(f.name));
    for (const e of this.api.global_enums) this.enumOf(e, e.name);
    for (const c of this.api.global_constants) {
      if (!this.typings.variables.has(c.name))
        this.say('constant missing', c.name);
    }
    this.extras();
    return this.differences;
  }

  say(kind: string, what: string, detail = ''): void {
    this.differences.push({ kind, what, detail });
  }

  engineClass(c: EngineClass, singleton: boolean): void {
    const declared = this.typings.classes.get(tsName(c.name));
    if (!declared) return this.say('class missing', c.name);
    const base = c.inherits && tsName(c.inherits);
    if (base !== declared.extends)
      this.say('base class', c.name, `${base}, not ${declared.extends}`);
    if (singleton && !this.typings.variables.has(c.name))
      this.say('singleton', c.name);

    const members = new Set<string>();
    for (const m of c.methods ?? []) {
      members.add(m.name);
      const isStatic = m.is_static && !singleton;
      const found = (isStatic ? declared.static : declared.instance).get(
        m.name,
      );
      const elsewhere = (isStatic ? declared.instance : declared.static).get(
        m.name,
      );
      if (!found && elsewhere) this.say('static flag', `${c.name}.${m.name}`);
      else this.callable('method', `${c.name}.${m.name}`, m, found);
    }
    for (const p of c.properties ?? []) {
      members.add(p.name);
      const what = `${c.name}.${p.name}`;
      const found = declared.instance
        .get(p.name)
        ?.find((d) => d.kind === 'value');
      if (!found) {
        this.say('property missing', what, p.type);
        continue;
      }
      if (found.readonly !== !p.setter)
        this.say('property readonly', what, String(found.readonly));
      this.result('property type', what, this.propertyType(c, p), found.type);
    }
    for (const s of c.signals ?? []) {
      members.add(s.name);
      this.signal(
        `${c.name}.${s.name}`,
        s.arguments ?? [],
        declared.instance.get(s.name)?.[0],
      );
    }
    const constants = singleton ? declared.instance : declared.static;
    for (const constant of c.constants ?? []) {
      members.add(constant.name);
      const found = constants.get(constant.name)?.[0];
      if (!found) this.say('constant missing', `${c.name}.${constant.name}`);
      else if (found.type !== 'int')
        this.say('constant type', `${c.name}.${constant.name}`, found.type);
    }
    for (const e of c.enums ?? []) {
      members.add(e.name);
      this.classEnum(c.name, e, constants, members);
    }
    for (const above of this.lineage(
      this.engineClasses.get(c.inherits ?? ''),
    )) {
      // The docs repeat an inherited property that has another default.
      for (const p of above.properties ?? []) members.add(p.name);
    }
    this.extraMembers(c.name, declared, members);
  }

  /** The class itself and the ones above it. */
  *lineage(c: EngineClass | undefined): Generator<EngineClass> {
    for (; c; c = this.engineClasses.get(c.inherits ?? '')) yield c;
  }

  /**
   * What the getter gives: the property itself is an `int` for an enum, and a
   * list of the classes the inspector offers for an object.
   */
  propertyType(c: EngineClass, p: { type: string; getter?: string }): string {
    for (const { methods = [] } of this.lineage(c)) {
      const getter = methods.find((m) => m.name === p.getter);
      if (getter && !getter.arguments?.length)
        return returnTypeOf(getter) ?? p.type;
    }
    return p.type;
  }

  classEnum(
    owner: string,
    e: ApiEnum,
    constants: DeclaredClass['static'],
    members: Set<string>,
  ): void {
    const name = `${owner}.${e.name}`;
    this.enumOf(e, name);
    if (
      this.typings.aliases.get(`${tsName(owner)}.${e.name}`) !==
      `_GDNativeEnums.${name}`
    ) {
      this.say('enum has no type', name);
    }
    for (const { name: value } of e.values) {
      members.add(value);
      if (!constants.has(value))
        this.say('constant missing', `${owner}.${value}`);
    }
  }

  enumOf(e: ApiEnum, name: string): void {
    const found = this.typings.enums.get(name);
    if (!found) return this.say('enum missing', name);
    for (const { name: key, value } of e.values) {
      const actual = found.get(key);
      if (actual === undefined)
        this.say('enum value missing', `${name}.${key}`);
      else if (actual !== value)
        this.say('enum value', `${name}.${key}`, `${value}, not ${actual}`);
    }
    const known = new Set(e.values.map((v) => v.name));
    for (const key of found.keys())
      if (!known.has(key)) this.say('enum value extra', `${name}.${key}`);
  }

  signal(
    what: string,
    args: readonly ApiArgument[],
    found: Declared | undefined,
  ): void {
    if (!found) return this.say('signal missing', what);
    const tuple = /^Signal<\[(.*)\]>$/.exec(found.type)?.[1];
    const actual = tuple === undefined ? undefined : splitTopLevel(tuple, ',');
    if (actual?.length !== args.length)
      return this.say('signal arguments', what, found.type);
    args.forEach((a, i) => {
      const type = actual[i]!.replace(/^\w+\??: /, '');
      this.result('signal type', `${what}(${a.name})`, a.type, type);
    });
  }

  builtinClass(c: BuiltinClass): void {
    if (
      c.name === 'Nil' ||
      c.name === 'int' ||
      c.name === 'float' ||
      c.name === 'bool'
    )
      return;
    const names = BUILTIN_NAMES[c.name] ?? {
      instance: c.name,
      static: `${c.name}Constructor`,
    };
    const instance = this.typings.classes.get(names.instance);
    const statics = this.typings.classes.get(names.static);
    if (!instance || !statics) return this.say('class missing', c.name);
    const constants = statics === instance ? instance.static : statics.instance;
    const members = new Set<string>();
    for (const m of c.methods ?? []) {
      members.add(m.name);
      this.callable(
        'method',
        `${c.name}.${m.name}`,
        m,
        (m.is_static ? constants : instance.instance).get(m.name),
      );
    }
    for (const m of c.members ?? []) {
      members.add(m.name);
      const found = instance.instance.get(m.name)?.[0];
      if (!found) this.say('property missing', `${c.name}.${m.name}`);
      else
        this.result('property type', `${c.name}.${m.name}`, m.type, found.type);
    }
    for (const k of c.constants ?? []) {
      members.add(k.name);
      const found = constants.get(k.name)?.[0];
      if (!found) this.say('constant missing', `${c.name}.${k.name}`);
      else
        this.result('constant type', `${c.name}.${k.name}`, k.type, found.type);
    }
    for (const e of c.enums ?? []) {
      members.add(e.name);
      this.classEnum(c.name, e, constants, members);
    }
    const constructors =
      statics.constructors.length > 0
        ? statics.constructors
        : (this.typings.functions.get(c.name) ?? []);
    for (const { arguments: args = [] } of c.constructors ?? []) {
      const accepted = constructors.some((d) =>
        countFits(d.parameters, args.length),
      );
      if (!accepted)
        this.say(
          'constructor missing',
          `${c.name}(${args.map((a) => a.type).join(', ')})`,
        );
    }
    this.extraMembers(c.name, instance, members);
    if (statics !== instance) this.extraMembers(c.name, statics, members);
  }

  callable(
    kind: string,
    what: string,
    m: ApiMethod,
    all: readonly Declared[] | undefined,
  ): void {
    const found = all?.filter((d) => d.kind === 'function') ?? [];
    if (found.length === 0) return this.say(`${kind} missing`, what);
    const args = m.arguments ?? [];
    const required = args.filter((a) => a.default_value === undefined).length;
    // Of overloads, at least one has to fit.
    const problems = found.map((d) => {
      const own = new Comparison(this.api, this.typings);
      const fixed = d.parameters.filter((p) => !p.rest);
      const written = d.parameters
        .map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`)
        .join(', ');
      if (fixed.length < d.parameters.length !== (m.is_vararg ?? false))
        own.say(`${kind} varargs`, what, written);
      if (fixed.length !== args.length)
        own.say(
          `${kind} argument count`,
          what,
          `${args.length}, not (${written})`,
        );
      else if (fixed.filter((p) => !p.optional).length !== required)
        own.say(`${kind} optional arguments`, what, written);
      else {
        args.forEach((a, i) =>
          own.argument(
            `${kind} argument type`,
            `${what}(${a.name})`,
            a,
            fixed[i]!,
          ),
        );
      }
      own.result(`${kind} result`, what, returnTypeOf(m), d.type);
      return own.differences;
    });
    this.differences.push(...problems.sort((a, b) => a.length - b.length)[0]!);
  }

  /** The declared type has to take what the engine takes, and may take more. */
  argument(
    kind: string,
    what: string,
    argument: ApiArgument,
    parameter: Parameter,
  ): void {
    if (isPointer(argument.type)) return;
    const accepted = splitTopLevel(parameter.type, '|');
    const wanted = splitTopLevel(tsTypeOf(argument.type), '|');
    if (
      wanted.every((t) => accepted.includes(t)) ||
      accepted.includes('unknown')
    )
      return;
    this.say(kind, what, `${argument.type}, not ${parameter.type}`);
  }

  /** The declared type has to be the one of the engine; an object may be null. */
  result(
    kind: string,
    what: string,
    type: string | undefined,
    declared: string,
  ): void {
    if (isPointer(type)) return;
    const wanted = splitTopLevel(tsTypeOf(type), '|');
    const isObject =
      type
        ?.split(',')
        .every((t) => this.engineClasses.has(t.replace(/^-/, ''))) ?? false;
    const actual = splitTopLevel(declared, '|').filter(
      (t) => !(isObject && t === 'null'),
    );
    if (
      actual.length === wanted.length &&
      actual.every((t) => wanted.includes(t))
    )
      return;
    this.say(kind, what, `${type ?? 'void'}, not ${declared}`);
  }

  extraMembers(
    owner: string,
    declared: DeclaredClass,
    known: ReadonlySet<string>,
  ): void {
    for (const map of [declared.instance, declared.static]) {
      for (const [name, found] of map) {
        if (known.has(name) || name.startsWith('[') || name === 'prototype')
          continue;
        // Keeps the dictionary methods of every object away.
        if (found.every((d) => d.type === 'never')) continue;
        this.say('member extra', `${owner}.${name}`);
      }
    }
  }

  /** What the typings have, and the engine does not. */
  extras(): void {
    const classes = new Set([
      ...this.api.classes.map((c) => tsName(c.name)),
      ...this.api.builtin_classes.map((c) => c.name),
      ...this.api.builtin_classes.map((c) => `${c.name}Constructor`),
    ]);
    for (const name of this.typings.classes.keys())
      if (!classes.has(name)) this.say('class extra', name);
    const functions = new Set(this.api.utility_functions.map((f) => f.name));
    for (const name of this.typings.functions.keys())
      if (!functions.has(name)) this.say('function extra', name);
    const enums = new Set([
      ...this.api.global_enums.map((e) => e.name),
      ...[...this.api.classes, ...this.api.builtin_classes].flatMap((c) =>
        (c.enums ?? []).map((e) => `${c.name}.${e.name}`),
      ),
    ]);
    for (const name of this.typings.enums.keys())
      if (!enums.has(name)) this.say('enum extra', name);
    const constants = new Set(
      [...this.api.global_constants, ...this.api.singletons].map((c) => c.name),
    );
    for (const name of this.typings.variables.keys()) {
      if (!constants.has(name) && !classes.has(name))
        this.say('constant extra', name);
    }
  }
}

/** Types whose declarations merge with those of TypeScript. */
const BUILTIN_NAMES: Record<string, { instance: string; static: string }> = {
  String: { instance: 'String', static: 'String' },
  StringName: { instance: 'String', static: 'String' },
  Callable: { instance: 'Function', static: 'CallableConstructor' },
  Dictionary: { instance: 'Object', static: 'DictionaryConstructor' },
  Signal: { instance: 'Signal', static: 'Signal' },
};

const countFits = (parameters: readonly Parameter[], count: number) =>
  count >= parameters.filter((p) => !p.optional && !p.rest).length &&
  (count <= parameters.length || parameters.some((p) => p.rest));

/** Splits at a separator that is not inside brackets. */
export function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const [i, char] of [...text].entries()) {
    if ('<([{'.includes(char)) depth += 1;
    if ('>)]}'.includes(char) && text[i - 1] !== '=') depth -= 1;
    if (char === separator && depth === 0) {
      parts.push(part.trim());
      part = '';
    } else {
      part += char;
    }
  }
  return [...parts, part.trim()].filter(Boolean);
}
