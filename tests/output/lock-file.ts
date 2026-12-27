import { spawn } from 'child_process';

/**
 * Hold `path` open without sharing it, as a scanner or an editor may on
 * Windows. Node can't: it opens files so that others may replace them.
 * Returns once the lock holds; it ends after `ms`, or with the returned call.
 */
export async function lockFile(
  path: string,
  ms = 60_000,
): Promise<() => Promise<void>> {
  // Not `Start-Sleep`: loading its module, with the lock held already, takes
  // longer on a busy PC than a write waits.
  const script =
    `$f = [IO.File]::Open('${path}', 'Open', 'Read', 'None'); ` +
    `[Console]::Out.WriteLine('locked'); ` +
    `[Threading.Thread]::Sleep(${ms}); $f.Close()`;
  const child = spawn('powershell', ['-NoProfile', '-Command', script], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed = new Promise<void>((done) => child.on('close', () => done()));
  await new Promise<void>((done, fail) => {
    child.stdout.once('data', () => done());
    child.once('close', () => fail(new Error('The file could not be locked')));
  });
  return () => {
    child.kill();
    return closed;
  };
}
