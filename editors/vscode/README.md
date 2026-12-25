# TypeScript to GDScript for VS Code

For Godot projects written in TypeScript with [typescript-to-gdscript](https://nnn3d.github.io/typescript-to-gdscript/). While you type, unsaved changes included, it shows:

- **Converter errors:** code that GDScript can't express.
- **Godot errors:** what Godot says about the generated script, on the matching TypeScript line. They start once you have run `tstogd convert` or `tstogd watch` in the project, since Godot runs some code of the scripts it checks.

It also hides a few errors of TypeScript that mean nothing in Godot scripts, such as a missing `super()` call. That needs Microsoft's [TypeScript 7](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) extension, version 1.1 or newer.

## Requirements

- `typescript-to-gdscript` newer than 0.2.1 in the project: `npm install --save-dev typescript-to-gdscript`. The extension runs that one.
- A `tstogd.json`, which `npx --no tstogd init` creates.
- A trusted workspace: the extension runs a program of the project.

## Settings

| Setting              | Default     | Description                                                                        |
| -------------------- | ----------- | ---------------------------------------------------------------------------------- |
| `tstogd.godotErrors` | `"project"` | `"on"` or `"off"` to overrule `disableGodotLint` of `tstogd.json` in this editor   |
| `tstogd.path`        | `""`        | Folder of the `typescript-to-gdscript` package to run instead of the project's own |
| `tstogd.node`        | `""`        | Node.js 22.12 or newer to run it with, instead of the one in VS Code               |

Commands: **tstogd: Restart Language Server** and **tstogd: Show Log**.

## Development

```bash
bun install
bun run check && bun run test
bun run package      # tstogd.vsix, to install with "Install from VSIX…"
bun run test:vscode  # in a real VS Code, downloaded to the temp folder
```
