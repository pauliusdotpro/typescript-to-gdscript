import * as ts from '../../src/typescript/index.ts';
import vm from 'vm';
import type { Case } from './case.ts';

/** What a case returns as JavaScript, with the bit of Godot it may use. */
export async function runInJavaScript(testCase: Case): Promise<unknown> {
  const sources: Record<string, string> = {
    [testCase.id]: testCase.source,
    ...testCase.files,
  };
  const context = vm.createContext({});
  vm.runInContext(GODOT, context);
  const modules = new Map<string, { exports: Record<string, unknown> }>();
  const load = (path: string): Record<string, unknown> => {
    const name = path.replace(/^\.\//, '');
    const loaded = modules.get(name);
    if (loaded) return loaded.exports;
    const module = { exports: {} };
    modules.set(name, module);
    const { outputText } = ts.getTypeScript().transpileModule(sources[name]!, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        useDefineForClassFields: true,
      },
    });
    const run = vm.runInContext(
      `(function (exports, require, module) {${outputText}\n})`,
      context,
    ) as (e: object, r: typeof load, m: object) => void;
    run(module.exports, load, module);
    return module.exports;
  };
  context['Case'] = load(testCase.id)[`C_${testCase.id}`];
  const running: unknown = vm.runInContext('new Case().run()', context, {
    timeout: 5000,
  });
  let timer: Timer | undefined;
  const result = await Promise.race([
    running,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('it never finishes')), 5000);
    }),
  ]).finally(() => clearTimeout(timer));
  return JSON.parse(JSON.stringify(plain(result) ?? null));
}

/** What JSON can't say, the way the script in `run-cases.ts` writes it. */
export function plain(value: unknown, depth = 0): unknown {
  if (depth > 20) return '<too deep>';
  if (typeof value === 'number' && !Number.isFinite(value)) return `<${value}>`;
  if (Object.is(value, -0)) return '<-0>';
  if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
    const n = value as number;
    if (Math.abs(n) < 9e18) return `<int ${BigInt(n)}>`;
  }
  if (typeof value === 'function') return '<function>';
  if (Array.isArray(value)) {
    // `Array.from` also visits holes.
    return Array.from(value, (element) => plain(element, depth + 1));
  }
  // Not `instanceof`: the object comes from another VM context.
  if (Object.prototype.toString.call(value) !== '[object Object]') return value;
  return Object.fromEntries(
    Object.entries(value as object).map(([key, v]) => [
      key,
      plain(v, depth + 1) ?? null,
    ]),
  );
}

/** Godot's names, for as far as they mean the same in JavaScript. */
const GODOT = `
class RefCounted {}
class Node { name = ''; }
class Resource {}
const range = (from, to, step = 1) => {
  if (to === undefined) [from, to] = [0, from];
  const list = [];
  for (let i = from; step > 0 ? i < to : i > to; i += step) list.push(i);
  return list;
};
const str = (...values) => values.map(String).join('');
const int = (x) => Math.trunc(Number(x));
const float = Number, bool = Boolean, print = () => {};
const len = (x) =>
  typeof x === 'string' ? [...x].length : x.length ?? Object.keys(x).length;
const is_same = Object.is;
const absi = Math.abs, maxi = Math.max, mini = Math.min;
const define = (type, methods) => {
  for (const name in methods) {
    Object.defineProperty(type.prototype, name, {
      value: methods[name], writable: true, configurable: true,
    });
  }
};
define(Array, {
  size() { return this.length; },
  is_empty() { return this.length === 0; },
  append(x) { this.push(x); },
  push_back(x) { this.push(x); },
  pop_back() { return this.pop() ?? null; },
  pop_front() { return this.shift() ?? null; },
  insert(i, x) { this.splice(i, 0, x); },
  remove_at(i) { this.splice(i, 1); },
  clear() { this.length = 0; },
  has(x) { return this.includes(x); },
  duplicate() { return this.slice(); },
});
define(Object, {
  keys() { return Object.keys(this); },
  values() { return Object.values(this); },
  size() { return Object.keys(this).length; },
  has(key) { return Object.hasOwn(this, key); },
  erase(key) { return delete this[key]; },
});
define(Function, { callv(args) { return this(...args); } });
define(String, { to_upper() { return this.toUpperCase(); } });
`;
