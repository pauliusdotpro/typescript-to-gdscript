import { setDefaultTimeout } from 'bun:test';
import { tmpdir } from 'os';
import { join } from 'path';

// Bun's default is 5 s, and `bunfig.toml` has no key for it. Many tests start
// Godot, Node or tsc, and all of them share the machine with the other workers.
// Without `--parallel` or `--isolate` this loads once and Bun applies it to the
// first test file only, so run several files with `bun run test <paths>`.
setDefaultTimeout(30_000);

// `convert` and `watch` note the projects they ran in there (see
// `src/config/trusted-projects.ts`). Keep test projects out of the user's own.
process.env.TSTOGD_CONFIG_DIR ??= join(tmpdir(), 'tstogd-test-config');
