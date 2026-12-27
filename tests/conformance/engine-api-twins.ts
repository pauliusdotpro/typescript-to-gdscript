import { toCase, type Case } from '../runtime/case.ts';
import type { Twin } from './areas/godot-shared.ts';

const ENGINE_CLASS = /^(?!U_|_|C_)\w+$/;

/** Runs the text as a script of its own, so nothing converts it. */
export function caseOf(id: string, twin: Twin, base: string): Case {
  const body = twin.run
    .trim()
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  // A base class of the case itself stands in the members of the twin.
  const engineClass = ENGINE_CLASS.test(base) ? base : 'RefCounted';
  const script = `extends ${engineClass}\n${twin.members ?? ''}\nfunc run():\n${body}\n`;
  const text = script.replaceAll(/^(?: {2})+/gm, (spaces) =>
    '\t'.repeat(spaces.length / 2),
  );
  return toCase(id, {
    async: true,
    js: false,
    run: `
let script = new GDScript();
script.source_code = ${JSON.stringify(text)};
if (script.reload() !== Error.OK) return '<not loaded>';
let twin = script.new() as any;
let result: unknown = await twin.run();
if (is_instance_valid(twin) && twin instanceof Node) twin.free();
return result;`,
  });
}
