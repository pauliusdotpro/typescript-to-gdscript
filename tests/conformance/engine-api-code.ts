import { isPointer, tsName, tsTypeOf } from './engine-api-diff.ts';
import {
  returnTypeOf,
  type ApiArgument,
  type ApiMethod,
  type BuiltinClass,
  type EngineApi,
  type EngineClass,
} from './engine-api-dump.ts';
import type { Declared, Typings } from './engine-api-typings.ts';

/** How much the generated code uses. */
export const COUNTED = [
  'engine classes',
  'value types',
  'methods',
  'virtual methods',
  'properties',
  'signals',
  'constants',
  'enums',
  'enum values',
  'operators',
  'constructors',
  'global functions',
] as const;
export type Counts = Record<(typeof COUNTED)[number], number>;

export interface Generated {
  /** TypeScript by name of its class. */
  files: Map<string, string>;
  counts: Counts;
}

/**
 * TypeScript that uses everything the engine has, one class after the other.
 */
export function generateCode(api: EngineApi, typings: Typings): Generated {
  const counts = Object.fromEntries(COUNTED.map((name) => [name, 0])) as Counts;
  const files = new Map<string, string>();
  const singletons = new Set(api.singletons.map((s) => s.name));
  const context: Context = {
    typings,
    counts,
    engineClasses: new Set(api.classes.map((c) => c.name)),
  };
  for (const c of api.classes) {
    const code = new ClassCode(c.name, context);
    code.engineClass(c, singletons.has(c.name));
    files.set(`Api_${c.name}`, code.toString());
  }
  for (const c of api.builtin_classes) {
    if (c.name === 'Nil') continue;
    const code = new ClassCode(c.name, context);
    code.builtinClass(c);
    files.set(
      `ApiValue_${c.name}`,
      code.toString().replace('Api_', 'ApiValue_'),
    );
  }
  const globals = new ClassCode('Globals', context);
  for (const f of api.utility_functions) globals.globalFunction(f);
  for (const e of api.global_enums) globals.enumOf(e.name, e.name, e.values);
  for (const c of api.global_constants) globals.constant(c.name, c.name, 'int');
  files.set('Api_Globals', globals.toString());
  return { files, counts };
}

/** `gd.ops` for each operator of the engine. */
const OPERATORS: Record<string, string> = {
  '==': 'eq',
  '!=': 'ne',
  '<': 'lt',
  '<=': 'lte',
  '>': 'gt',
  '>=': 'gte',
  '+': 'add',
  '-': 'sub',
  '*': 'mul',
  '/': 'div',
  '%': 'rem',
  'unary-': 'minus',
  'unary+': 'plus',
};

/** Where the declarations of a type are, if not under its name. */
export const BUILTIN_INTERFACE: Record<string, string> = {
  StringName: 'String',
  Callable: 'Function',
  Dictionary: 'Object',
};

/** Depends on a type parameter, so it can't be written elsewhere. */
const GENERIC = /\b[A-Z]\b|\bthis\b|\bextends\b/;

const parameters = (types: readonly string[], prefix = 'a') =>
  types.map((type, i) => `${prefix}${i}: ${type}`);

interface Context {
  typings: Typings;
  counts: Counts;
  engineClasses: ReadonlySet<string>;
}

class ClassCode {
  private readonly members: string[] = [];
  private readonly virtuals: string[] = [];
  private extendable = true;
  private readonly name: string;
  private readonly typings: Typings;
  private readonly counts: Counts;
  private readonly engineClasses: ReadonlySet<string>;

  constructor(name: string, context: Context) {
    this.name = name;
    this.typings = context.typings;
    this.counts = context.counts;
    this.engineClasses = context.engineClasses;
  }

  toString(): string {
    const { name } = this;
    const inner =
      this.virtuals.length > 0 && this.extendable
        ? `export namespace Api_${name} {\n  export abstract class Child extends ${tsName(name)} {\n${this.virtuals.join('\n')}\n  }\n}\n`
        : '';
    return `${inner}export class Api_${name} extends RefCounted {\n${this.members.join('\n')}\n}\n`;
  }

  private method(
    name: string,
    params: readonly string[],
    lines: readonly string[],
  ): void {
    const label = name.replaceAll(/\W/g, '_');
    this.members.push(
      `  ${label}(${params.join(', ')}) {`,
      ...lines.map((l) => `    ${l}`),
      '  }',
    );
  }

  engineClass(c: EngineClass, singleton: boolean): void {
    this.counts['engine classes'] += 1;
    this.extendable = !singleton;
    const type = tsName(c.name);
    const self = singleton ? [] : [`o: ${type}`];
    const object = singleton ? c.name : 'o';
    const declared = this.typings.classes.get(type);
    for (const m of c.methods ?? []) {
      if (
        isPointer(returnTypeOf(m)) ||
        m.arguments?.some((a) => isPointer(a.type))
      )
        continue;
      if (m.is_virtual) {
        this.virtual(m, declared?.instance.get(m.name));
        continue;
      }
      this.counts.methods += 1;
      const target = m.is_static ? type : object;
      const found = declared?.[
        m.is_static && !singleton ? 'static' : 'instance'
      ].get(m.name);
      this.calls(`m_${m.name}`, self, `${target}.${m.name}`, m, found);
    }
    for (const p of c.properties ?? []) {
      const found = declared?.instance
        .get(p.name)
        ?.find((d) => d.kind === 'value');
      if (!found) continue;
      this.counts.properties += 1;
      const access = /^\w+$/.test(p.name)
        ? `${object}.${p.name}`
        : `${object}['${p.name}']`;
      this.method(
        `p_${p.name}`,
        [...self, `v: ${found.type}`],
        [
          `let r: ${found.type} = ${access};`,
          ...(p.setter ? [`${access} = v;`] : []),
        ],
      );
    }
    for (const s of c.signals ?? []) {
      this.counts.signals += 1;
      const types = (s.arguments ?? []).map((a) => tsTypeOf(a.type));
      const names = types.map((_, i) => `a${i}`);
      this.method(
        `s_${s.name}`,
        [...self, ...parameters(types)],
        [
          `${object}.${s.name}.emit(${names.join(', ')});`,
          `${object}.${s.name}.connect((${names.map((n) => `_${n}`).join(', ')}) => {});`,
        ],
      );
    }
    for (const k of c.constants ?? [])
      this.constant(k.name, `${c.name}.${k.name}`, 'int');
    for (const e of c.enums ?? [])
      this.enumOf(e.name, `${c.name}.${e.name}`, e.values, c.name);
  }

  builtinClass(c: BuiltinClass): void {
    this.counts['value types'] += 1;
    const type = tsTypeOf(c.name);
    const callee = c.name;
    const instance = this.typings.classes.get(
      BUILTIN_INTERFACE[c.name] ?? c.name,
    )?.instance;
    for (const m of c.methods ?? []) {
      this.counts.methods += 1;
      this.calls(
        `m_${m.name}`,
        [`o: ${type}`],
        `${m.is_static ? callee : 'o'}.${m.name}`,
        m,
        instance?.get(m.name),
      );
    }
    for (const m of c.members ?? []) {
      this.counts.properties += 1;
      const memberType = tsTypeOf(m.type);
      this.method(
        `p_${m.name}`,
        [`o: ${type}`, `v: ${memberType}`],
        [`let r: ${memberType} = o.${m.name};`, `o.${m.name} = v;`],
      );
    }
    for (const k of c.constants ?? [])
      this.constant(k.name, `${callee}.${k.name}`, tsTypeOf(k.type));
    for (const e of c.enums ?? [])
      this.enumOf(e.name, `${callee}.${e.name}`, e.values, callee);
    for (const [i, { arguments: args = [] }] of (
      c.constructors ?? []
    ).entries()) {
      this.counts.constructors += 1;
      this.method(`new_${i}`, parameters(args.map((a) => tsTypeOf(a.type))), [
        `let r: ${type} = ${callee}(${args.map((_, j) => `a${j}`).join(', ')});`,
      ]);
    }
    for (const o of c.operators ?? []) {
      const helper = OPERATORS[o.name];
      if (!helper) continue;
      this.counts.operators += 1;
      const unary = o.right_type === undefined;
      this.method(
        `op_${helper}_${o.right_type ?? ''}`,
        parameters(unary ? [type] : [type, tsTypeOf(o.right_type)]),
        [
          `let r: ${tsTypeOf(o.return_type)} = gd.ops.${helper}(${unary ? 'a0' : 'a0, a1'});`,
        ],
      );
    }
    if (c.indexing_return_type && c.name !== 'Dictionary') {
      const element = tsTypeOf(c.indexing_return_type);
      this.method(
        'index',
        [`o: ${type}`, 'i: int'],
        [`let r: ${element} = o[i]!;`],
      );
    }
  }

  globalFunction(f: ApiMethod): void {
    this.counts['global functions'] += 1;
    this.calls(
      `f_${f.name}`,
      [],
      f.name === 'typeof' ? 'gd.typeof' : f.name,
      f,
      this.typings.functions.get(f.name),
    );
  }

  constant(label: string, expression: string, type: string): void {
    this.counts.constants += 1;
    this.method(`c_${label}`, [], [`let r: ${type} = ${expression};`]);
  }

  /** Each value through its enum, and, of a class, directly. */
  enumOf(
    label: string,
    name: string,
    values: readonly { name: string }[],
    owner?: string,
  ): void {
    this.counts.enums += 1;
    this.counts['enum values'] += values.length;
    const type = tsName(name).replace(/^Object\./, 'GodotObject.');
    this.method(
      `e_${label}`,
      [],
      [
        `let r: ${type};`,
        ...values.flatMap((v) => [
          `r = ${name}.${v.name};`,
          ...(owner ? [`r = ${owner}.${v.name};`] : []),
        ]),
      ],
    );
  }

  /** Calls it with every argument, and with as few as possible. */
  private calls(
    label: string,
    self: readonly string[],
    callee: string,
    m: ApiMethod,
    declared?: readonly Declared[],
  ): void {
    const args = m.arguments ?? [];
    const names = args.map((_, i) => `a${i}`);
    const required = args.filter((a) => a.default_value === undefined).length;
    const rest = declared?.[0]?.parameters.find((p) => p.rest)?.type;
    const more = !m.is_vararg
      ? []
      : rest === 'float[]'
        ? ['1', '2']
        : ['1', "'x'"];
    const result = this.resultOf(m, declared?.[0]?.type);
    const types = args.map((a, i) =>
      this.argumentOf(
        a,
        (declared?.[0]?.parameters[i] ?? declared?.[0]?.parameters.at(-1))
          ?.type,
      ),
    );
    this.method(
      label,
      [...self, ...parameters(types)],
      [
        `${result ? `let r: ${result} = ` : ''}${callee}(${[...names, ...more].join(', ')});`,
        ...(required < args.length
          ? [
              `${result ? 'r = ' : ''}${callee}(${names.slice(0, required).join(', ')});`,
            ]
          : []),
      ],
    );
  }

  /**
   * The engine's type, so that TypeScript checks what the typings take. Where
   * the engine takes just any function or value, theirs.
   */
  private argumentOf(a: ApiArgument, declared: string | undefined): string {
    if (declared && (a.type === 'Callable' || a.type === 'Variant')) {
      if (GENERIC.test(declared) && a.type === 'Variant') return 'any';
      // A rest parameter is written as an array.
      return declared.replace(/\[\]$/, '').replaceAll(/\b[A-Z]\b/g, 'any');
    }
    return tsTypeOf(a.type);
  }

  /** The type the typings write, so that Godot checks it; else the engine's. */
  private resultOf(m: ApiMethod, declared: string | undefined): string {
    const type = returnTypeOf(m);
    if (type === undefined) return '';
    if (declared && !GENERIC.test(declared)) return declared;
    return this.engineClasses.has(type)
      ? `${tsTypeOf(type)} | null`
      : tsTypeOf(type);
  }

  /** A script class can override it. */
  private virtual(
    m: ApiMethod,
    declared: readonly Declared[] | undefined,
  ): void {
    this.counts['virtual methods'] += 1;
    const result = this.resultOf(m, declared?.[0]?.type);
    const params = parameters((m.arguments ?? []).map((a) => tsTypeOf(a.type)));
    this.virtuals.push(
      `    ${m.name}(${params.join(', ')}): ${result || 'void'} {`,
      ...(result ? ['      let r: any = null;', '      return r;'] : []),
      '    }',
    );
  }
}
