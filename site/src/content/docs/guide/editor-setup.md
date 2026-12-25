---
title: 'Editor setup'
description: 'See converter and Godot errors while you type, in VS Code or any editor that speaks the Language Server Protocol, and make Godot open your .ts file…'
---

This page sets up two things. A language server shows converter and Godot errors while you type, and `tstogd open-editor` makes Godot open your `.ts` file when you double-click a script.

## Errors as you type

Your editor's TypeScript support already shows TypeScript's own errors. `tstogd lsp` adds two more kinds. It checks the file you are editing, even before you save:

- **Converter errors**: code GDScript can't express. For example, `??` doesn't exist in GDScript:

  ```ts nocheck
  let text = this.label_text ?? 'Ready';
  // Nullish coalescing (`??`) is not supported in GDScript
  ```

- **Godot errors**: Godot checks the generated script in the background, and its errors show up a moment later on the matching `.ts` line. They start once you have run `tstogd convert` or `tstogd watch` in the project: checking a script runs some of its code, and that shouldn't happen just because you opened a file.

To check that it works, write `??` in a method, as in the example above.

### VS Code

1. Install Microsoft's [TypeScript 7](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) extension, 1.1 or newer. It also gives you the same TypeScript as tstogd.
2. Install the **TypeScript to GDScript** extension. It isn't in the Marketplace yet: [build `tstogd.vsix`](https://github.com/nnn3d/typescript-to-gdscript/tree/HEAD/editors/vscode#development), then run **Extensions: Install from VSIX…** from the Command Palette.

The extension starts the `tstogd` installed in your project, so the project needs `typescript-to-gdscript` in its `node_modules`, and VS Code has to trust the folder. It also hides a few errors of TypeScript that mean nothing in Godot scripts, such as a missing `super()` call.

To keep the converter errors but skip the Godot check in the editor only, set `"tstogd.godotErrors": "off"` in the VS Code settings.

### Neovim

For Neovim 0.11 or newer, in `init.lua`:

```lua
vim.lsp.config('tstogd', {
  cmd = { vim.fn.has('win32') == 1 and 'npx.cmd' or 'npx', '--no', 'tstogd', 'lsp' },
  filetypes = { 'typescript' },
  root_markers = { 'tstogd.json' },
  workspace_required = true,
})
vim.lsp.enable('tstogd')
```

### Helix

In `languages.toml`:

```toml
[language-server.tstogd]
command = "npx"
args = ["--no", "tstogd", "lsp"]
required-root-patterns = ["tstogd.json"]

[[language]]
name = "typescript"
language-servers = ["typescript-language-server", "tstogd"]
```

### WebStorm and other JetBrains IDEs

Install the [LSP4IJ](https://plugins.jetbrains.com/plugin/23257-lsp4ij) plugin. In **Settings → Languages & Frameworks → Language Servers (LSP4IJ)**, press **+** and enter:

- **Server → Name:** `tstogd`
- **Server → Command:** `npx --no tstogd lsp`
- **Mappings → File name patterns:** `*.ts`, with the language ID `typescript`

> **Note:** This follows the plugin's documentation; we haven't tried it in WebStorm yet.

### Other editors

Any editor that can run a language server for TypeScript files next to its own can run `npx --no tstogd lsp`, with the folder of `tstogd.json` as the working directory. Keep the `--no`: without it, `npx` looks for a package of that name on the internet when the project has none installed.

Zed starts only language servers that an extension brings along, and there is none for tstogd yet. Run `tstogd watch` in its terminal instead.

## Open your `.ts` from Godot

Godot opens scripts in its own editor by default, and there you would see the generated `.gd`. Point Godot at `tstogd open-editor` instead. It finds the `.ts` file for the `.gd`, maps the line with the source map, and starts your editor there.

In Godot, open **Editor Settings → Text Editor → External** and set:

- **Use External Editor:** on.
- **Exec Path:** `tstogd` if it is on your `PATH`, otherwise its full path. For a project install that is `node_modules/.bin/tstogd` in your project (`tstogd.cmd` on Windows).
- **Exec Flags:**

  ```text
  open-editor -f "{file}" -l {line} -c {col} -p "{project}" -e "code --goto {tsFile}:{tsLine}:{tsCol}"
  ```

Godot fills in `{file}`, `{line}`, `{col}` and `{project}`. tstogd fills in `{tsFile}`, `{tsLine}` and `{tsCol}` and runs the command after `-e`. Keep the quotes around `{file}` and `{project}` so paths with spaces work.

The `-e` part depends on your editor:

| Editor   | `-e` value                                                |
| -------- | --------------------------------------------------------- |
| VS Code  | `-e "code --goto {tsFile}:{tsLine}:{tsCol}"`              |
| WebStorm | `-e "webstorm --line {tsLine} --column {tsCol} {tsFile}"` |
| Rider    | `-e "rider --line {tsLine} --column {tsCol} {tsFile}"`    |

> **Note:** tstogd starts the editor directly, without a shell. On Windows that means `code` and other `.cmd` launchers don't start. Put the full path to the editor's `.exe` in `-e` instead.

Also turn on **Editor Settings → Text Editor → Behavior → Auto Reload Scripts on External Change**. Then Godot picks up each regenerated `.gd` without asking.

## Debugging

Godot's debugger reports errors and stack frames at `.gd` lines. Opened through `open-editor`, they land on the matching `.ts` line instead.

The external-editor setting covers double-clicks in the FileSystem dock, but not the Debugger panel. For clicks on errors and stack frames to open your `.ts` too, switch to the **Script** screen and turn on **Debug with External Editor** in its **Debug** menu. While it is off, those clicks never reach `open-editor`.

## Details

[IDE integration](/typescript-to-gdscript/reference/ide-integration/) covers the language server and its diagnostics in full, and the [`open-editor` reference](/typescript-to-gdscript/reference/cli/#tstogd-open-editor) lists its flags.
