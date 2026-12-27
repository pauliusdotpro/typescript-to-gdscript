/**
 * Runs the cases of one area, or of the features whose name contains a text,
 * and prints what is not as declared. For writing cases:
 *
 *   bun tests/conformance/try.ts tests/conformance/areas/operators.ts [text] [--all]
 *
 * `--all` prints every case, with what it gives.
 */
import { resolve } from 'path';
import type { Area } from './feature.ts';
import { problemsOf, runAreas } from './run.ts';

const [file, ...rest] = process.argv.slice(2);
const all = rest.includes('--all');
const only = rest.find((arg) => !arg.startsWith('--'));
const module = (await import(resolve(file!))) as Record<string, Area>;
const areas = Object.fromEntries(
  Object.entries(module)
    .filter(([, value]) => value?.features !== undefined)
    .map(([name, area]) => [
      name,
      {
        ...area,
        features: Object.fromEntries(
          Object.entries(area.features).filter(
            ([id]) => !only || id.includes(only),
          ),
        ),
      },
    ]),
);
const results = await runAreas(areas);
const counts: Record<string, number> = {};
for (const result of results) {
  counts[result.status] = (counts[result.status] ?? 0) + 1;
  const problems = problemsOf(result);
  if (!all && problems.length === 0) continue;
  const { outcome, expected } = result;
  console.log(
    `\n${problems.length ? '✗' : '✓'} ${result.id}: ${result.status}`,
  );
  for (const problem of problems) console.log(`  ${problem}`);
  if (all) {
    console.log(
      `  ${outcome.reported ? `${outcome.reported}: ${outcome.messages?.join('\n    ')}` : JSON.stringify(outcome.value)} (expected ${JSON.stringify(expected)})`,
    );
  }
}
console.log(`\n${results.length} cases`, counts);
process.exit(0);
