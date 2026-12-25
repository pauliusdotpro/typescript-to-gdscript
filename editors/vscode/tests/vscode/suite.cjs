/** Runs inside VS Code; see `run.mjs`. */
const vscode = require('vscode');
const { join } = require('path');

const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
const uri = (name) => vscode.Uri.file(join(root, name));
const describe = (all) =>
  all.map((d) => {
    const code = typeof d.code === 'object' ? d.code.value : d.code;
    return `${d.source} ${code} ${d.range.start.line}: ${d.message.split('\n')[0]}`;
  });

/** Until the problems of a file are as `matches` wants. */
async function shown(name, what, matches) {
  const deadline = Date.now() + 40_000;
  for (;;) {
    const all = describe(vscode.languages.getDiagnostics(uri(name)));
    if (matches(all)) {
      console.log(`ok: ${what}`);
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`${what}: ${JSON.stringify(all, null, 1)}`);
    }
    await new Promise((done) => setTimeout(done, 50));
  }
}
const has = (all, part) => all.some((d) => d.includes(part));
/** From the TypeScript 7 extension. It calls itself "ts". */
const typescript = (all) => all.filter((d) => /^ts /.test(d));

exports.run = async () => {
  const start = Date.now();
  const document = await vscode.workspace.openTextDocument(uri('src/foo.ts'));
  const editor = await vscode.window.showTextDocument(document);
  await shown('src/foo.ts', 'converter errors', (all) =>
    has(all, 'Nullish coalescing'),
  );
  console.log(`first errors after ${Date.now() - start} ms`);
  await shown('src/foo.ts', "TypeScript's errors, without the noise", (all) => {
    const own = typescript(all);
    return (
      has(own, 'ts 2322 5') &&
      !has(own, 'ts 2322 4') &&
      !['2434', '2377', '17009'].some((code) => has(own, `ts ${code}`))
    );
  });

  await vscode.window.showTextDocument(uri('other/foo.ts'), { viewColumn: 2 });
  await shown('other/foo.ts', 'files that are no scripts as they are', (all) =>
    ['2434', '17009'].every((code) => has(typescript(all), `ts ${code}`)),
  );
  if (
    has(
      describe(vscode.languages.getDiagnostics(uri('other/foo.ts'))),
      'tstogd',
    )
  ) {
    throw new Error('A file outside of tsDir was checked');
  }

  const line = document.lineAt(6).range;
  await editor.edit((edit) => edit.replace(line, '  other = 1;'));
  await shown(
    'src/foo.ts',
    'unsaved text',
    (all) => !has(all, 'Nullish coalescing'),
  );
  if (process.env.GODOT_PATH) {
    await shown('src/foo.ts', 'Godot errors', (all) =>
      all.some((d) => /^tstogd .*no_such_method/.test(d)),
    );
  }

  await editor.edit((edit) =>
    edit.replace(document.lineAt(6).range, '  other = this.wrong ?? 2;'),
  );
  await vscode.commands.executeCommand('tstogd.restart');
  await shown('src/foo.ts', 'a restart', (all) =>
    has(all, 'Nullish coalescing'),
  );
  await vscode.workspace
    .getConfiguration('tstogd')
    .update('godotErrors', 'off', vscode.ConfigurationTarget.Global);
  await shown(
    'src/foo.ts',
    'Godot turned off in the settings',
    (all) =>
      has(all, 'Nullish coalescing') &&
      !all.some((d) => /^tstogd .*no_such_method/.test(d)),
  );
  await vscode.commands.executeCommand(
    'workbench.action.revertAndCloseActiveEditor',
  );
};
