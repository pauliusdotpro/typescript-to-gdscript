/**
 * TypeScript 7 refuses `\\server\share` paths (TS5116), and its API only says
 * that the file can't be read. A drive letter for the same folder works.
 */
export function refuseNetworkPath(path: string): void {
  if (globalThis.process?.platform !== 'win32') return;
  // `\\?\C:\…` and `\\.\…` are other spellings of local paths.
  const [, server, share] =
    /^[\\/]{2}([^\\/?.][^\\/]*)[\\/]+([^\\/]+)/.exec(path) ?? [];
  if (!server || !share) return;
  const isWsl = /^wsl(\$|\.localhost)$/i.test(server);
  throw new Error(
    `TypeScript 7 does not read network paths (${path.replace(/\//g, '\\')}). ` +
      (isWsl
        ? 'The project is inside of WSL, so run tstogd there, with Node.js and node_modules installed in WSL. Or give it'
        : 'Give the folder') +
      ` a drive letter and open the project from that: net use P: "\\\\${server}\\${share}"`,
  );
}
