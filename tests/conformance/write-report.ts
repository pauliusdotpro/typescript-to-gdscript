/** `bun run support`: writes the docs page from what the cases really do. */
import { writeFileSync } from 'fs';
import { AREAS } from './areas/index.ts';
import { REPORT_PATH, renderReport } from './report.ts';
import { problemsOf, runAreas } from './run.ts';

const results = await runAreas(AREAS);
const problems = results.filter((result) => problemsOf(result).length > 0);
if (problems.length > 0) {
  console.error(
    `Not written, as ${problems.length} cases are not as declared: ${problems.map((r) => r.id).join(', ')}`,
  );
  process.exit(1);
}
writeFileSync(REPORT_PATH, renderReport(AREAS, results));
console.log(`Wrote ${REPORT_PATH}`);
process.exit(0);
