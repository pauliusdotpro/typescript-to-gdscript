---
title: 'IDE Integration'
description: "hook up your editor — the language server for live diagnostics, and tstogd open-editor for Godot's external-editor integration."
---

> Brief: hook up your editor — `tstogd lsp` for live diagnostics, and `tstogd open-editor` for Godot's external-editor integration.

## `tstogd lsp`

A [language server](https://microsoft.github.io/language-server-protocol/) that reports what the converter and Godot say about the scripts open in your editor, including **unsaved** text. The editor starts it and talks to it over standard input and output. [Editor setup](/typescript-to-gdscript/guide/editor-setup/) has the configuration for each editor; the [CLI reference](/typescript-to-gdscript/reference/cli/#tstogd-lsp) lists the options.

It brings its own TypeScript, so it doesn't matter which version the editor uses.

### Diagnostics

- **Conversion errors** — unsupported TS features; `.gd` is NOT emitted:
  - `var` keyword (use `let` or `const`)
  - `undefined` keyword as a value (use `null`)
  - Optional chaining (`?.`), nullish coalescing (`??`, `??=`)
  - Spread operator (`...`), destructuring
  - `yield`, `for...in`
  - Multiple classes per file
  - Top-level statements outside classes and plain modules
- **Type errors** — `.gd` is still emitted, but the editor shows them as errors:
  - `undefined` in function parameter type annotations
  - Argument that may be `undefined`
  - `||`/`&&` used as a non-boolean value
  - A callback that takes fewer arguments than it is called with
  - A value that doesn't fit its place in GDScript: a dictionary without types in a typed one, a number key in a dictionary with string keys
  - `x in y` where `y` is a value-type primitive (Vector2, Color, Transform2D, etc.), an array (`Array<T>`, `T[]`, a tuple, `Packed*Array`), a number, or a boolean — only a dictionary keeps `in`'s meaning; on an array use `.has(value)`
  - Call returning `Promise<T>` used as a value without `await` (assigned, passed as argument, returned, etc.) — GDScript has no Promise; an unawaited coroutine resolves to a `GDScriptFunctionState` at runtime
- **Godot validation errors** (once you ran `convert` or `watch` in the project, see [below](#when-it-runs-godot)) — type mismatches, unknown functions/methods, parse errors in the generated GDScript. They arrive about half a second after the last edit.

All of them have the source `tstogd`, so you can filter them in the editor:

| Code    | Meaning                                         |
| ------- | ----------------------------------------------- |
| `90000` | converter `error` / `warning`, and Godot errors |
| `90001` | converter `type-error`                          |

It checks the files that `convert` converts: `.ts` files below `tsDir` that `exclude` doesn't leave out, in the project of the nearest `tstogd.json`. One server covers any number of projects. An edit in one open script updates the others that use it.

The server writes nothing to your project. Godot gets a copy of the script in the temp folder.

### When it runs Godot

Godot loads a script to check it, which runs the script's static initialisers and those of the scripts it preloads. Opening a file is enough for the language server to start, so it runs Godot only in projects where you have run `tstogd convert` or `tstogd watch` with the Godot check on. Until then the server's log has a line about it. tstogd keeps the list of these projects in your user settings: `%APPDATA%\tstogd\trusted-projects.json` on Windows, `~/.config/tstogd/trusted-projects.json` elsewhere, or in the folder the `TSTOGD_CONFIG_DIR` environment variable names. Delete a project's line to undo it.

The server runs the Godot of `GODOT_PATH`, or `godot` on your `PATH`. The `godotPath` of `tstogd.json` belongs to the project, so it counts only if it is one of these two, or the one your last `convert` or `watch` ran. A program inside the repository or on a network share needs `GODOT_PATH`, because an update of the repository could replace it.

This covers what the server does with a project. Which server your editor starts is up to its configuration: with `npx --no tstogd lsp` it is the one in the project's `node_modules`, which is code of the project. VS Code asks whether you trust the folder first; in other editors, use a global installation if you open projects you don't trust.

The commands have no such limits: `convert`, `watch` and `validate-gd` run the `godotPath` they find and have Godot load the scripts. Look at a project before you use them in it.

To turn the Godot check off, set `disableGodotLint: true` in `tstogd.json`, or start the server with `--no-godot` for your editor alone.

If Godot crashes or hangs on a script, the first line of the file says so. A Godot that is missing is only noted in the server's log. The server never imports the project or changes Godot's class list; an error that only means that Godot hasn't seen a class yet is left out.

### Errors of TypeScript that mean nothing here

A few TypeScript diagnostics cannot mean anything in this dialect. `convert` and `watch` leave them out:

- `TS2434` / `TS2435` — "Namespace must precede the class declaration"
- `TS2449` — "Class used before its declaration"

These come from the `export namespace Foo { ... }` + `export class Foo` merge that expresses enums and inner classes here.

- `TS2377` — "Constructors for derived classes must contain a 'super' call"
- `TS17009` — "'super' must be called before accessing 'this'"

These two exist because a JavaScript object doesn't exist until the base constructor has run. Nothing here runs as JavaScript, and GDScript's `_init` has no such rule — `self` is live throughout, and the parent `_init` runs only if you call it. So **`super()` is optional in a constructor**; write it when you mean to run the parent's `_init`, leave it out when you don't. See [`super` calls](/typescript-to-gdscript/reference/transform-rules/#super-calls).

- `TS2322` / `TS2345` about a missing key named like a dictionary method, as in `{ id: 'x' }` for `{ id: string; size?: int }`.

In the editor these errors come from its TypeScript server, which tstogd can't change by itself:

- **VS Code** with the TypeScript to GDScript extension and Microsoft's [TypeScript 7](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) extension (1.1 or newer) hides them. With VS Code's built-in TypeScript they stay visible.
- **Other editors:** they stay visible, too. You can start `tstogd lsp --typescript-errors`, which reports TypeScript's errors without them, and turn off the diagnostics of the editor's own TypeScript server.

Nothing else is filtered. In particular `noFallthroughCasesInSwitch` (TS7029) is left alone: it fires on every case in this dialect, but it's a setting you chose. Turn it off — see [`switch` → `match`](/typescript-to-gdscript/reference/transform-rules/#switch--match).

### Coming from the TypeScript plugin

Earlier versions had a plugin for the TypeScript service, turned on by this entry in `tsconfig.json`:

```json
{ "name": "typescript-to-gdscript/ts-plugin" }
```

TypeScript 7 has no such plugins, so the plugin is gone. TypeScript 7 ignores the entry without a message; `convert` and `watch` remind you of it. To move on:

1. Remove the entry from `compilerOptions.plugins`, or run `tstogd init`, which offers to do it.
2. Set up your editor as in [Editor setup](/typescript-to-gdscript/guide/editor-setup/).
3. If the entry had `"disableGodotLint": true`, use `"tstogd.godotErrors": "off"` in VS Code or the `--no-godot` option elsewhere. Instead of `debug` and `debugLog`, look at the log of the language server in your editor; `tstogd --debug lsp` makes it more detailed.

The projects you ran the CLI in keep their Godot errors.

## `tstogd open-editor`

Open a GDScript file in an external editor as the corresponding TypeScript file. Designed for Godot's external text editor integration - when you double-click a script in Godot, it opens the `.ts` source instead of the generated `.gd` file.

```bash
tstogd open-editor -f {file} -l {line} -c {col} -p {project} -e "code --goto {tsFile}:{tsLine}:{tsCol}"
```

Options:

- `-f, --file <path>` -- GDScript file path (absolute or `res://`)
- `-e, --editor-cmd <cmd>` -- Editor command template. Placeholders: `{tsFile}`, `{tsLine}`, `{tsCol}` (plus any Godot placeholders like `{line}`, `{col}`)
- `-l, --line <n>` -- GDScript line number (from Godot, default: `1`)
- `-c, --col <n>` -- GDScript column number (from Godot, default: `1`)
- `-p, --project <dir>` -- Godot project directory (where `tstogd.json` is)

How it works:

1. Loads `tstogd.json` from the project directory
2. Finds the `.ts` of the `.gd` through the configured folders (`gdDir` or `gdSubdir`)
3. Remaps GD line:col to TS line:col using cached source maps (`{tsLine}`, `{tsCol}`)
4. Replaces `{tsFile}`, `{tsLine}`, `{tsCol}` in the editor command
5. Spawns the editor process

### Godot configuration

In Godot, go to **Editor Settings → Text Editor → External** and configure:

- **Use External Editor**: `On`
- **Exec Path**: `tstogd` (or `npx --no tstogd`, or full path to the binary)
- **Exec Flags**: `open-editor -f "{file}" -l {line} -c {col} -p "{project}" -e "code --goto {tsFile}:{tsLine}:{tsCol}"`

> **Note:** Use double quotes around `{file}` and `{project}` to handle paths with spaces.

Also enable **Editor Settings → Text Editor → Behavior → Auto Reload Scripts on External Change**. When you edit TypeScript files and the converter regenerates the `.gd` output, Godot needs to pick up the changes without manually refocusing or reopening each script. With this option enabled, Godot automatically reloads any `.gd` file that was modified on disk, so your changes take effect immediately when you switch back to the editor.

### Debug with external editor

Godot has a **separate** toggle for whether runtime errors (stack traces in the Debugger panel) open in the external editor vs the built-in script editor. The "Use External Editor" setting in _Editor Settings → Text Editor → External_ only controls double-click-to-open from the FileSystem dock — it does **not** cover debugger stack-frame clicks.

To also route debugger errors to your external editor, switch to the **Script** tab at the top of the Godot editor and look for the option there — the Script workspace has its own menu bar. From [godotengine/godot#65554](https://github.com/godotengine/godot/issues/65554):

> if you select the Script tab, that has its own menu bar, where you can find the option as described.

If the toggle is off, clicking a stack frame silently does nothing — `tstogd open-editor` is never invoked, so you won't see the editor open and there'll be no entry in the debug log. See related Godot issues: [#65554](https://github.com/godotengine/godot/issues/65554), [#84294](https://github.com/godotengine/godot/issues/84294), [#95198](https://github.com/godotengine/godot/issues/95198).

### Editor command examples

| Editor  | `-e` flag                                              |
| ------- | ------------------------------------------------------ |
| VS Code | `-e "code --goto {tsFile}:{tsLine}:{tsCol}"`           |
| Rider   | `-e "rider --line {tsLine} --column {tsCol} {tsFile}"` |
| Vim     | `-e "vim +{tsLine} {tsFile}"`                          |
