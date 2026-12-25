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
  const result: unknown = await vm.runInContext('new Case().run()', context, {
    timeout: 5000,
  });
  return JSON.parse(JSON.stringify(result ?? null));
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
