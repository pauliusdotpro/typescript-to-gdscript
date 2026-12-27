/**
 * Functions that give parsed JSON the types it is said to have.
 *
 * One `static func` per type, at the end of the class that needs it. It works
 * on the value it is given, so `data["hp"] = int(data["hp"])`, and only touches
 * what still needs it: numbers from JSON are floats, whatever they look like.
 * So a value that was converted before, or that never was JSON, stays as it is.
 */

import * as ts from '../../typescript/index.ts';
import { levelSuffix } from './default-lambdas.ts';
import { keyFunction } from './dictionary-keys.ts';
import { typeConstant } from './fresh-names.ts';
import { needsWork, type ObjectSchema, type Schema } from './json-schema.ts';
import { escapeGdString } from './literals.ts';
import { getEnclosingClass } from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** Where a value is: how to look at it when it may be missing, and its place. */
interface Spot {
  read: string;
  place: string;
}

const at = (place: string): Spot => ({ read: place, place });

const VARIANT_TYPES: Readonly<Record<string, string>> = {
  int: 'TYPE_INT',
  float: 'TYPE_FLOAT',
  String: 'TYPE_STRING',
  bool: 'TYPE_BOOL',
  Array: 'TYPE_ARRAY',
  Dictionary: 'TYPE_DICTIONARY',
};

const indented = (lines: readonly string[]) => lines.map((l) => `\t${l}`);

export class JsonFunctions {
  private readonly t: TransformerDelegate;
  /** Where the lines are said to come from. */
  private readonly node: ts.Node;

  constructor(t: TransformerDelegate, node: ts.Node) {
    this.t = t;
    this.node = node;
  }

  /** The function that converts a value of this schema and gives it back. */
  use(schema: Schema, name: string, type: string): string {
    const key = keyOf(schema);
    // A class and its parent may each have a type of the same name, and the
    // parent would call the function of the child.
    const level = levelSuffix(this.t, getEnclosingClass(this.node));
    return this.t.generated.use(
      this.t,
      this.node,
      `json ${key}`,
      `_json_${snakeCase(name)}${level}`,
      (fn) => [
        `# Parsed JSON as ${shortened(type)}: JSON has only floats, and no typed arrays.`,
        `static func ${fn}(data):`,
        ...indented(
          schema.kind === 'object'
            ? this.object(schema)
            : this.value(schema, at('data'), name, 1),
        ),
        '\treturn data',
      ],
    );
  }

  private typeArguments(...names: string[]): string {
    const type = (name: string) =>
      typeConstant(this.t, this.node, VARIANT_TYPES[name]!);
    return names.map((name) => `${type(name)}, "", null`).join(', ');
  }

  private textOf(schema: ObjectSchema): string {
    const { checker } = this.t.ctx;
    return schema.types
      .map((type) => checker.typeToString(type, this.node))
      .join(' | ');
  }

  /** The statements that convert what is at a spot. */
  private value(
    schema: Schema,
    spot: Spot,
    name: string,
    depth: number,
  ): string[] {
    const { read, place } = spot;
    const id = depth > 1 ? `${depth}` : '';
    switch (schema.kind) {
      case 'int':
        return [`if ${read} is float:`, `\t${place} = int(${place})`];
      case 'object': {
        const fn = this.use(
          schema,
          nameOf(schema) ?? name,
          this.textOf(schema),
        );
        return [`${fn}(${read})`];
      }
      case 'union':
        return schema.parts.flatMap((part) =>
          this.value(part, spot, name, depth),
        );
      case 'array': {
        const { element, gd } = schema;
        // `Array()` converts the elements itself.
        const isDone = gd === 'int';
        const lines = [`if ${read} is Array:`];
        if (!isDone && needsWork(element)) {
          if (element.kind === 'object') {
            lines.push(
              `\tfor item${id} in ${place}:`,
              ...indented(
                indented(
                  this.value(
                    element,
                    at(`item${id}`),
                    singular(name),
                    depth + 1,
                  ),
                ),
              ),
            );
          } else {
            lines.push(
              `\tfor i${id} in ${place}.size():`,
              ...indented(
                indented(
                  this.value(
                    element,
                    at(`${place}[i${id}]`),
                    singular(name),
                    depth + 1,
                  ),
                ),
              ),
            );
          }
        }
        if (gd)
          lines.push(`\t${place} = Array(${place}, ${this.typeArguments(gd)})`);
        return lines;
      }
      case 'tuple': {
        const lines = schema.elements.flatMap((element, i) =>
          needsWork(element)
            ? [
                `if ${place}.size() > ${i}:`,
                ...indented(
                  this.value(element, at(`${place}[${i}]`), name, depth + 1),
                ),
              ]
            : [],
        );
        if (schema.rest && needsWork(schema.rest)) {
          lines.push(
            `for i${id} in range(${schema.elements.length}, ${place}.size()):`,
            ...indented(
              this.value(schema.rest, at(`${place}[i${id}]`), name, depth + 1),
            ),
          );
        }
        return [`if ${read} is Array:`, ...indented(lines)];
      }
      case 'record':
        return this.record(schema, spot, name, depth);
      default:
        return [];
    }
  }

  private record(
    schema: Schema & { kind: 'record' },
    { read, place }: Spot,
    name: string,
    depth: number,
  ): string[] {
    const { keys, value, gd } = schema;
    const id = depth > 1 ? `${depth}` : '';
    const lines: string[] = [];
    // `Dictionary()` converts ints itself.
    if (needsWork(value) && gd?.[1] !== 'int') {
      lines.push(
        `for key${id} in ${place}:`,
        ...indented(
          this.value(
            value,
            at(`${place}[key${id}]`),
            singular(name),
            depth + 1,
          ),
        ),
      );
    }
    let result = place;
    if (keys !== 'string') {
      // The keys of JSON are text.
      result = `by_number${id}`;
      const number =
        keys === 'int'
          ? `int(key${id})`
          : `${keyFunction(this.t, this.node)}(float(key${id}))`;
      lines.push(
        `var ${result} := {}`,
        `for key${id} in ${place}:`,
        `\t${result}[${number}] = ${place}[key${id}]`,
      );
    }
    if (gd) result = `Dictionary(${result}, ${this.typeArguments(...gd)})`;
    if (result !== place) lines.push(`${place} = ${result}`);
    return [`if ${read} is Dictionary:`, ...indented(lines)];
  }

  // ─── Objects ───────────────────────────────────────────────

  private object(schema: ObjectSchema): string[] {
    const body = schema.cases
      ? this.cases(schema.cases)
      : this.properties(schema);
    return ['if data is Dictionary:', ...indented(body)];
  }

  private cases({ property, members }: NonNullable<ObjectSchema['cases']>) {
    const key = JSON.stringify(property);
    const lines = members.flatMap(({ values, schema }) => {
      if (!needsWork(schema)) return [];
      const patterns = values.flatMap((v) =>
        typeof v === 'string'
          ? `"${escapeGdString(v)}"`
          : Number.isInteger(v)
            ? [`${v}`, `${v}.0`]
            : `${v}`,
      );
      const name = `${property}_${String(values[0])}`;
      return [
        `${patterns.join(', ')}:`,
        ...indented(this.value(schema, at('data'), name, 1)),
      ];
    });
    return [`match data.get(${key}):`, ...indented(lines)];
  }

  private properties(schema: ObjectSchema): string[] {
    const lines: string[] = [];
    if (schema.numberKeys.length > 0) {
      const keys = schema.numberKeys.map((k) => `"${k}"`).join(', ');
      lines.push(
        `for key in [${keys}]:`,
        '\tif data.has(key):',
        '\t\tdata[int(key)] = data[key]',
        '\t\tdata.erase(key)',
      );
    }
    const isNumberKey = (name: string) => schema.numberKeys.includes(name);
    const keyOfName = (name: string) =>
      isNumberKey(name) ? name : `"${escapeGdString(name)}"`;
    const spot = (key: string): Spot => ({
      read: `data.get(${key})`,
      place: `data[${key}]`,
    });
    const entries = [...schema.properties].filter(([, s]) => needsWork(s));
    const ints = entries.filter(([, s]) => s.kind === 'int');
    if (ints.length > 1) {
      const keys = ints.map(([name]) => keyOfName(name)).join(', ');
      lines.push(
        `for key in [${keys}]:`,
        ...indented(this.value({ kind: 'int' }, spot('key'), '', 1)),
      );
    }
    for (const [name, property] of entries) {
      if (property.kind === 'int' && ints.length > 1) continue;
      lines.push(...this.value(property, spot(keyOfName(name)), name, 1));
    }
    return lines;
  }
}

const shortened = (type: string) =>
  type.length > 60 ? 'what its type says' : `\`${type}\``;

/** One function for one type, whatever name it goes by. */
function keyOf(schema: Schema): string {
  switch (schema.kind) {
    case 'object':
      return `{${schema.types.map((t) => t.id).join('|')}}`;
    case 'array':
      return `${schema.gd ?? ''}[${keyOf(schema.element)}]`;
    case 'record':
      return `${schema.keys}:${schema.gd?.join() ?? ''}<${keyOf(schema.value)}>`;
    case 'tuple':
      return `(${schema.elements.map(keyOf).join()};${schema.rest ? keyOf(schema.rest) : ''})`;
    case 'union':
      return schema.parts.map(keyOf).join('|');
    default:
      return schema.kind;
  }
}

/** The name the source gives a type, null for one written in place. */
export function typeName(type: ts.Type): string | null {
  const name = type.getAliasSymbol()?.name ?? type.getSymbol()?.name;
  return name && !name.startsWith('__') ? name : null;
}

/** The name of an object type, null for a union or one without. */
export function nameOf(schema: ObjectSchema): string | null {
  return schema.types.length === 1 ? typeName(schema.types[0]!) : null;
}

function snakeCase(name: string): string {
  return (
    name
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[^A-Za-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase() || 'value'
  );
}

/** `hero` for one of the `heroes`. */
function singular(name: string): string {
  return name.replace(/(ss|sh|ch|x|o)es$/, '$1').replace(/([^s])s$/, '$1');
}
