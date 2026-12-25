import { expect } from 'bun:test';
import { execFileSync } from 'child_process';
import * as ts from '../src/typescript/index.ts';

/** The process id of TypeScript's compiler, which its API doesn't tell. */
export function compilerPid(): number {
  const api = ts.getTypeScript() as unknown as {
    client: { channel: { child: { pid: number } } };
  };
  return api.client.channel.child.pid;
}

export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function untilEnded(...pids: number[]): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (pids.some(isRunning) && Date.now() < deadline) await Bun.sleep(20);
  expect(pids.filter(isRunning)).toEqual([]);
}

/** Kill a process and wait for that, with no chance for an event to arrive. */
export function killNow(pid: number): void {
  process.kill(pid, 'SIGKILL');
  const deadline = Date.now() + 10_000;
  while (isRunning(pid) && Date.now() < deadline) Bun.sleepSync(10);
}

/** Stop a process without ending it. */
export function suspend(pid: number): void {
  if (process.platform !== 'win32') return void process.kill(pid, 'SIGSTOP');
  const signature =
    '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr handle);';
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `$api = Add-Type -Name Api -PassThru -MemberDefinition '${signature}'; ` +
      `if ($api::NtSuspendProcess((Get-Process -Id ${pid}).Handle) -ne 0) { exit 1 }`,
  ]);
}
