/**
 * Looks for new differences, and shrinks the first program of each kind:
 *
 *   bun tests/conformance/fuzz/hunt.ts [first seed] [count] [how many to shrink]
 *
 * With `FUZZ_TRAPS=1` the known bugs are in the programs, too, and each
 * difference is put down to those that cause it.
 */
import { causesOf } from './classify.ts';
import { compare, type Comparison } from './compare.ts';
import { writeProgram, type Program } from './program.ts';
import { isWrong } from './proof.ts';
import { sameness, shrink } from './shrink.ts';
import { ALL_TRAPS } from './traps.ts';

const [seed = 1, count = 300, toShrink = 3] = process.argv.slice(2).map(Number);
const traps = new Set(process.env['FUZZ_TRAPS'] === '1' ? ALL_TRAPS : []);
const programs = Array.from({ length: count }, (_, i) =>
  writeProgram(seed + i, traps),
);
const results = await compare(programs);
const wrong = programs.filter(
  (p) => p.traps.length > 0 && isWrong(results.get(p.id)!),
);
const byCause: Record<string, number> = {};
for (const [id, causes] of await causesOf(wrong)) {
  for (const cause of causes) byCause[cause] = (byCause[cause] ?? 0) + 1;
  // It is known; only what is left below may be new.
  if (causes.length > 0) results.set(id, { kind: 'same', detail: '' });
}
if (traps.size > 0) console.log('known bugs', byCause);
const kinds: Record<string, number> = {};
const groups = new Map<string, { program: Program; result: Comparison }[]>();
for (const program of programs) {
  const result = results.get(program.id)!;
  kinds[result.kind] = (kinds[result.kind] ?? 0) + 1;
  if (result.kind === 'same') continue;
  const label = sameness(program.id, result);
  groups.set(label, [...(groups.get(label) ?? []), { program, result }]);
}
console.log(kinds);
let shrunk = 0;
const only = process.env['ONLY'];
for (const [label, all] of [...groups].sort(
  (a, b) => b[1].length - a[1].length,
)) {
  console.log(
    `\n== ${all.length}x ${all
      .slice(0, 5)
      .map(({ program }) => program.id)
      .join(' ')}\n${label}`,
  );
  const some = [...all].sort(
    (a, b) => a.program.source.file!.length - b.program.source.file!.length,
  );
  for (const { program, result } of some.slice(
    0,
    label === 'different' ? 3 : 1,
  )) {
    console.log(`  ${program.id}: ${result.detail.slice(0, 300)}`);
    if (
      /^invalid|typescript/.test(label) ||
      shrunk >= toShrink ||
      (only && !label.includes(only))
    )
      continue;
    shrunk++;
    const small = await shrink(program.id, program.source, result);
    for (const [name, text] of Object.entries({
      main: small.source.file!,
      ...small.source.files,
    })) {
      const lines = text.split('\n').filter((line) => line.trim() !== '');
      if (lines.length > 0) console.log(`--- ${name}\n${lines.join('\n')}`);
    }
    console.log(`  ${small.result.detail.slice(0, 600)}`);
  }
}
process.exit(0);
