// Loaded into the CLI with `node --import`: ends the process, as a kill or a
// power cut would, right before file operation number CRASH_AT. Operations on
// the cache and the typings don't count: both are made anew at any time.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

let left = Number(process.env.CRASH_AT);

for (const name of [
  'renameSync',
  'writeFileSync',
  'appendFileSync',
  'rmSync',
]) {
  const original = fs[name];
  fs[name] = (path, ...args) => {
    if (!/[\\/](\.cache|types)[\\/]/.test(String(path)) && --left === 0) {
      process.kill(process.pid, 'SIGKILL');
    }
    return original(path, ...args);
  };
}
syncBuiltinESMExports();
