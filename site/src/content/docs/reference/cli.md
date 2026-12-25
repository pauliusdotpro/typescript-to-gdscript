---
title: 'CLI Reference'
description: 'full reference for every tstogd CLI command and its flags.'
---

> Brief: full reference for every `tstogd` CLI command and its flags.

The CLI binary is `tstogd`. Run it in your project with `npx --no tstogd convert`, `pnpm exec tstogd convert` or `bunx --no-install tstogd convert`, or from the `scripts` of `package.json`, where `tstogd convert` is enough. The examples here leave that out. Keep the `--no`: `tstogd` is a command of the package `typescript-to-gdscript`, not a package itself, and in a project that lacks it `npx` would otherwise install whatever has that name on npm.

A global `--debug` flag (placed before the subcommand) enables verbose info/debug messages on any command, and `-V` / `--version` prints the installed `tstogd` version.

> **You usually only need `convert` and `watch`.** Both convert your TypeScript _and_ regenerate every typing (scene, script, resource, addon) _and_ run the diagnostic check in a single pass — there is no separate "generate typings" step to remember. The remaining commands (`generate-typings`, `generate-addon-typings`, `validate-gd`, `clear-cache`, …) cover one-off setup, migration, or custom Godot builds; a typical project never runs them directly.

> **Config keys vs flags.** Names like `tsDir`, `gdDir`, `typingsDir`, `rootDir`, `scenesDir`, and `godotPath` referenced below are fields read from **`tstogd.json`** (see [Configuration](/typescript-to-gdscript/reference/configuration/#tstogdjson) for defaults and the full schema). Most commands accept matching CLI flags (`--ts-dir`, `--gd-dir`, …) that override the config value for that run. When this page says e.g. "reads from `gdDir`", it means the value resolved from `tstogd.json` (or its overriding flag).

## Command index

| Command                                                                        | Purpose                                                     |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| [`init`](#tstogd-init)                                                         | Interactive project setup                                   |
| [`convert`](#tstogd-convert)                                                   | Convert TS → GD                                             |
| [`watch`](#tstogd-watch)                                                       | Watch TS files and auto-convert                             |
| [`validate-gd`](#tstogd-validate-gd)                                           | Run Godot CLI validation on `.gd` files, remap errors to TS |
| [`map-trace`](#tstogd-map-trace)                                               | Replace `.gd` lines in a stack trace or log with `.ts` ones |
| [`clear-cache`](#tstogd-clear-cache)                                           | Clear conversion cache                                      |
| [`initial-convert-gd-to-ts`](#tstogd-initial-convert-gd-to-ts)                 | One-shot bulk GD → TS migration                             |
| [`generate-typings`](#tstogd-generate-typings)                                 | Generate scene/script typings                               |
| [`generate-gdscript-global-typings`](#tstogd-generate-gdscript-global-typings) | Generate Godot engine class typings from XML docs           |
| [`generate-addon-typings`](#tstogd-generate-addon-typings)                     | Generate typings for addon GDScript files                   |
| [`open-editor`](#tstogd-open-editor)                                           | Open `.gd` as its `.ts` source in an editor                 |
| [`lsp`](#tstogd-lsp)                                                           | Language server: errors in your editor while you type       |

## `tstogd init`

Initialize a Godot project for typescript-to-gdscript. Walks through an interactive setup:

```bash
tstogd init
```

The command will:

1. **Create `tstogd.json`** — asks for TypeScript source directory, GDScript output directory, and typings directory. Tells you when the output directory already holds `.gd` files.
2. **Create `tsconfig.json`** (optional, asks first) — from a template with proper settings for Godot development (`noLib`, strict mode, typings reference). In an existing one it only offers to remove the entry of the [old TypeScript plugin](/typescript-to-gdscript/reference/ide-integration/#coming-from-the-typescript-plugin).
3. **Install npm packages** (optional, asks first) — TypeScript as a dev dependency via `npm install --save-dev`, for your editor and `tsc`, in the version tstogd itself comes with, so that all of them report the same errors. If `package.json` doesn't exist, offers to create a minimal one.
4. **Create `node_modules/.gdignore`** (optional, asks first) — to exclude node_modules from Godot's file scanner. Only offered when `node_modules` already exists.
5. **Add `node_modules/` to `.gitignore`** (optional, asks first) — creates the file or appends to it if the rule isn't already present.
6. **Add a tstogd section to `AGENTS.md`** (optional, asks first) — tells AI agents to read `node_modules/typescript-to-gdscript/SYNTAX.md` before they touch a script. Creates the file or appends to it if the section isn't already there. The guide ships with the package, so it matches the installed version.

Each step is skipped if its target file already exists (the existing file is preserved).

## `tstogd convert`

Convert TypeScript files to GDScript. A full `tstogd convert` run is self-contained: it **regenerates all scene/script/resource/addon typings** (the same output as `generate-typings` + `generate-addon-typings`), converts, and then runs the diagnostic check described below. You do not need to call the typings commands separately. The typings come first because conversion reads types from them (an autoload, a scene's nodes), so a fresh checkout converts the same as every later run.

Before conversion, the command synchronizes shared-package links in `tstogd_modules`. See [Shared packages](/typescript-to-gdscript/reference/configuration/#shared-packages).

```bash
tstogd convert src/Player.ts --gd-dir scripts/
```

Source maps are stored in the cache directory (not alongside `.gd` files).

By default every file is converted fresh on each run. Results are still
written to the cache so `watch` can reuse them.

A file name or pattern that matches nothing is an error.

One file with a problem doesn't stop the others. A file with a syntax error, an
empty one, or one whose `.gd` is locked or read-only is reported, and its `.gd`
keeps the last good version.

### Which `.gd` files tstogd may write

`convert` and `watch` only overwrite or delete `.gd` files that tstogd generated. They keep the list in `.tstogd-manifest` in the output folder. Commit that file together with the `.gd` files; if you don't commit the `.gd` files, leave it out as well.

- **A `.gd` you wrote** (`scripts/enemy.gd`, when you add `src/enemy.ts`) is not overwritten. The file is reported and the command exits with an error. Rename one of the two, or replace the `.gd` with `tstogd convert --take-ownership src/enemy.ts`.
- **A generated `.gd` that you edited** is not overwritten either, so the edit isn't lost. Move it into the `.ts`, then run the same command.
- **A deleted `.ts`** takes its `.gd`, `.gd.uid` and typings with it. If a scene still uses the script, it is named and the command exits with an error.
- **A renamed `.ts`** moves its `.gd` together with the `.gd.uid`, so scenes keep working. This includes files that swap names, and renames that only change upper and lower case, which matter in an exported game. Paths in scenes, resources and autoloads are updated. Any other mention of the old path is reported as an error for you to change.

A rename is recognised by the same content, the same class name, or, if you renamed the class as well, by similar code. When tstogd can't tell where a script went, it says so and exits with an error instead of guessing.

#### Git

- After a merge conflict, resolve the `.ts` files and run `tstogd convert`. It writes the `.gd` files again, also those with conflict markers, and cleans up `.tstogd-manifest`.
- Git on Windows and macOS doesn't notice when only the case of a name changes. Rename with `git mv`, for the `.ts` as well as for its `.gd` and `.gd.uid`.

Projects converted with an older tstogd have no such list yet. The first run adds every `.gd` that is the same as the conversion gives, or as the cache recorded. If some are refused although tstogd generated them, run `tstogd convert --take-ownership` once.

Options:

- `--ts-dir <dir>` — TypeScript source directory (overrides `tsDir` from `tstogd.json`)
- `--gd-dir <dir>` — GDScript output directory (overrides `gdDir` from `tstogd.json`)
- `--gd-subdir <name>` — Put each `.gd` in this subfolder of its `.ts` folder (overrides `gdSubdir`; replaces the config's `gdDir`)
- `--root-dir <dir>` — Root directory (default: `.`)
- `--tsconfig <path>` — Path to tsconfig.json
- `--use-cache` — Skip files whose output can't have changed: the `.ts` and `.gd` are as they were, and so are the types in the rest of the project. Editing only the body of a function with a return type doesn't affect other files.
- `--take-ownership` — Overwrite `.gd` files that tstogd did not generate, or that were edited since. Give the files to limit it to those.
- `--allow-outside-project` — Allow `gdDir`, `typingsDir` and `cacheDir` [outside the project](/typescript-to-gdscript/reference/configuration/#folders-outside-the-project)
- `--no-cache` — Disable cache entirely (no reads, no writes)
- `--emit-on-error` — Emit output files even when conversion errors occur (errors inlined as `# ERROR:` comments)

### Diagnostic modes

After converting, `convert` runs a full three-source diagnostic check unless disabled, and also reports problems found while generating addon typings:

| Source     | Label             | Notes                                                                                                                                                                                        |
| ---------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript | `[TS:severity]`   | Semantic + syntactic errors (requires `--tsconfig`; noise codes TS2434/2435/2449 and the super-call codes TS2377/17009 suppressed)                                                           |
| Converter  | `[CONV:severity]` | Errors and warnings from the TS→GD transformer                                                                                                                                               |
| Godot      | `[GD:severity]`   | Every generated script, compiled in one headless Godot run. No scene or autoload starts, but static initialisers run (Godot from `godotPath`, `GODOT_PATH` or `PATH`; needs `project.godot`) |
| Addons     | `[ADDON:warning]` | Problems in the generated addon typings — always warnings, never fail the run                                                                                                                |

Extra flags:

- `--no-emit` — Dry-run: convert in memory, report stale `.gd` outputs and those a real run would refuse to overwrite, do not write files. Godot validates existing `.gd` files on disk. Note: for files flagged as stale, Godot errors are reported at `.gd` positions (no source-map remap to `.ts` — the in-memory map doesn't match what's on disk).
- `--no-check` — Skip the post-convert diagnostic check (write files only). Addon warnings still print: they come from typings generation, not the check.
- `--godot-path <path>` — Path to Godot executable (default: `godotPath`, then `GODOT_PATH`, then `godot` on `PATH`)
- `--project-root <dir>` — Godot project root for shared-package links and validation

When Godot can't do its part, that is an error, too, and `convert` exits with 1: the executable is missing or isn't Godot, or Godot crashes, hangs or stops before it has checked every script. Set [`disableGodotLint`](/typescript-to-gdscript/reference/configuration/#tstogdjson) to work without Godot.

Godot only knows your `class_name`s from a list in the `.godot` folder. If the check fails because that list is behind, tstogd updates it and checks again:

- In a project Godot has never opened, such as a CI checkout, it runs `godot --import` once. Like the first start of the editor, this imports the assets and creates the `.uid` and `.import` files.
- Otherwise it only adds the new or moved classes to the list. That is safe while the project is open in the editor.

```bash
# Normal convert + full check
tstogd convert

# Dry-run: see all errors without writing
tstogd convert --no-emit

# Fast: convert only, no check
tstogd convert --no-check
```

## `tstogd watch`

The long-running version of `convert`, and the only command most projects keep running. It watches not just `.ts` files but also `.tscn` scenes, `.tres`/`.res` resources, common asset files, and `project.godot` — so editing your scene tree in Godot **regenerates the affected scene typings live**. Each batch updates the affected typings first, then reconverts the changed `.ts` (with source maps), then the files whose output depends on a type that changed; after the batch settles (~1s debounce) it runs a full diagnostic check and clears the console before printing results.

The command synchronizes shared-package links before it starts the watcher. The watcher always ignores `tstogd_modules` as input.

```bash
tstogd watch --ts-dir src --gd-dir scripts
```

Source maps are stored in the cache directory.

When `tsconfig.json` or a config it extends changes, every script is converted again. After a change to `tstogd.json`, stop `watch` and start it again; it reminds you. Press Ctrl-C to stop it, and a second time to stop it at once.

On Windows, stop it before `npm ci` or before you delete `node_modules`, and close your editor or stop its `tstogd lsp`: Windows doesn't delete programs that are running, such as TypeScript's compiler. After an update of the package, start both again.

It follows the same [rules about which `.gd` files it may write](#which-gd-files-tstogd-may-write) as `convert`, and never stops because of a file: a locked `.gd`, or one that isn't tstogd's, is reported and tried again after the next change. While a file has a syntax error, the `.gd` files that depend on it keep their last good version, too.

Options:

- `--root-dir <dir>` — Root directory to watch (default: `.`)
- `--ts-dir <dir>` — TypeScript source directory (overrides `tsDir` from `tstogd.json`)
- `--gd-dir <dir>` — GDScript output directory (overrides `gdDir` from `tstogd.json`)
- `--gd-subdir <name>` — Put each `.gd` in this subfolder of its `.ts` folder (overrides `gdSubdir`; replaces the config's `gdDir`)
- `--tsconfig <path>` — Path to tsconfig.json
- `--typings-dir <path>` — Directory for all generated typings (overrides `typingsDir` from `tstogd.json`; relative to `rootDir`)
- `--godot-path <path>` — Path to Godot executable (default: `godotPath`, then `GODOT_PATH`, then `godot` on `PATH`)
- `--project-root <dir>` — Godot project root for shared-package links and validation
- `--emit-on-error` — Emit output files even when conversion errors occur
- `--allow-outside-project` — Allow `gdDir`, `typingsDir` and `cacheDir` [outside the project](/typescript-to-gdscript/reference/configuration/#folders-outside-the-project)
- `--no-check` — Disable the debounced full-project diagnostic check. Godot then checks only the scripts that were just written.

## `tstogd validate-gd`

Run Godot's `--check-only` validator on one or more `.gd` files (or `.ts` files — they auto-resolve to the corresponding `.gd`) and remap any errors back to TypeScript line/column via the cached source maps.

```bash
tstogd validate-gd scripts/Player.gd
tstogd validate-gd src/Player.ts    # auto-resolves to scripts/Player.gd
```

Options:

- `--godot-path <path>` — Path to Godot executable (otherwise resolved via `godotPath` / `GODOT_PATH`)
- `--project-root <dir>` — Godot project root, must contain `project.godot` (default: `.`)

As in every Godot check, loading a script runs its static initialisers.

Exits non-zero if any error-severity diagnostic is reported, or if Godot can't run or crashes. A class list that is behind is updated as [for `convert`](#diagnostic-modes). Output format: `[ERROR|WARN|INFO] <file>:<line>:<col> - <message>`.

## `tstogd map-trace`

Replace the `.gd` positions in a stack trace or device log with TypeScript ones. Reads a file, `--text`, or standard input, and prints everything else unchanged.

```bash
tstogd map-trace crash.log
adb logcat -d | tstogd map-trace
tstogd map-trace --text "at: _ready (res://scripts/player.gd:12)"
# at: _ready (src/player.ts:15)
```

It finds every `<path>.gd:<line>`, with or without a column, whatever surrounds it: Godot's console output and debugger, `adb logcat`, the iOS console. The path can be `res://…`, absolute, or only a file name as in the debugger. `.gdc` files of an exported game work, too. Scripts you wrote in GDScript keep their position.

Options:

- `--text <trace>` — The trace itself, instead of a file
- `--root-dir <dir>` — Root directory (default: `.`)

The source maps are in the cache and belong to the `.gd` files of the last conversion. A position stays as it is, with the reason on standard error and exit code 1, when:

- the `.gd` on disk isn't the one the source map was made for (someone edited it, or git replaced it), or there is no source map. Run `tstogd convert`;
- the line has no counterpart in the TypeScript;
- the log has only a file name and several scripts have it, the ones you wrote in GDScript included.

If only the `.ts` changed since, the lines are those of the converted version, and a note says so. The command can't know whether the game in the log was built from the `.gd` files you have now; see [Errors from an exported game](/typescript-to-gdscript/guide/exported-games/).

## `tstogd clear-cache`

Clear the conversion cache. Useful when cache becomes stale or after upgrading the converter.

```bash
tstogd clear-cache
```

Only files the cache made are deleted; anything else in the folder stays. The cache directory itself is kept, so a running `tstogd watch` picks up the clear instead of writing its own copy back.

Options:

- `--force` — also remove `cache.json.tmp-*` files. These are normally left alone because a temp file is usually another process saving right now, and deleting one can make that save write the old cache back. Use `--force` with no `tstogd` running to collect temp files a crashed process left behind — a plain run names them when it finds any.

## `tstogd initial-convert-gd-to-ts`

One-shot bulk **GD → TS** conversion for migrating an existing GDScript project. Reads `.gd` files from `gdDir` and writes mirrored `.ts` files into `tsDir` (both `tstogd.json` keys), preserving the directory structure. Refuses to overwrite existing `.ts` files unless `--force` is passed.

```bash
# Convert every .gd under gdDir → mirrored .ts under tsDir
tstogd initial-convert-gd-to-ts

# Convert specific files
tstogd initial-convert-gd-to-ts scripts/Player.gd scripts/enemies/*.gd
```

Arguments / options:

- `[files...]` — GDScript files or glob patterns to convert. Omit to convert every `.gd` under `gdDir`.
- `--gd-dir <dir>` — GDScript **source** directory to read from (overrides `gdDir` from `tstogd.json`; config default `scripts`).
- `--gd-subdir <name>` — Read each `.gd` from this subfolder of its module folder instead (overrides `gdSubdir`). Only `.gd` files inside such a folder are converted.
- `--ts-dir <dir>` — TypeScript **output** directory to write to (overrides `tsDir` from `tstogd.json`; config default `src`).
- `--root-dir <dir>` — Root directory, base for the two dirs above (default: `.`).
- `--registry <path>` — Path to `godot-class-registry.json` (overrides `tstogd.json` and the bundled registry).
- `--unsafe-use-any` — Use `any` instead of `unknown` for unresolvable types. Less strict, more error-prone.
- `--emit-on-error` — Write output files even when conversion errors occur (errors inlined as comments). Without it, a file with an error is left out, listed at the end, and the command exits non-zero.
- `-f, --force` — Overwrite existing `.ts` outputs. Without it, files whose `.ts` already exists are skipped and the command exits non-zero.

**Where files come from and go:** input is resolved relative to `gdDir`; each `<gdDir>/path/to/x.gd` is written to `<tsDir>/path/to/x.ts`. With `gdSubdir`, `<dir>/gd/x.gd` is written to `<dir>/x.ts`. A `.gd` with no place in the layout (outside `gdDir`, or outside a `gdSubdir` folder) is skipped with a warning, and is an error when passed as an argument. Full details + the post-conversion helpers in [GD-to-TS migration](/typescript-to-gdscript/guide/migrating-from-gdscript/).

## `tstogd generate-typings`

> **Usually automatic.** `convert` and `watch` run this on every conversion, so you normally never call it directly. Reach for it standalone only to regenerate typings _without_ converting — e.g. a CI step, or after editing scenes outside a running watcher.

Generate scene/script typings — per-file `.gd.d.ts` / `.tscn.d.ts`, `_resources.d.ts`, and `_index.d.ts` — so `get_node()`, `get_parent()`, group queries, autoloads, and `res://` paths are typed from your `.tscn` / `.gd` / `.tres` files. Scans `tsDir` (the `tstogd.json` key) when no files are given.

```bash
tstogd generate-typings
```

Options:

- `[files...]` — TypeScript source files or glob patterns (default: all `.ts` under `tsDir` from `tstogd.json`).
- `-o, --output <path>` — Output `.d.ts` directory (overrides the resolved `typingsDir` from `tstogd.json`).
- `--typings-dir <path>` — Directory for generated typings (overrides `typingsDir` from `tstogd.json`; relative to `rootDir`).
- `--root-dir <dir>` — Root directory (default: `.`).
- `--tsconfig <path>` — Path to `tsconfig.json`.

Full output-tree layout and the global project types in [Typings](/typescript-to-gdscript/reference/typings/#tstogd-generate-typings).

## `tstogd generate-gdscript-global-typings`

Generate the bundled Godot **engine class** typings (`classes/` + `godot-class-registry.json`) from Godot's XML docs. Needed only when regenerating typings for a new Godot version — the package ships pre-generated typings.

```bash
tstogd generate-gdscript-global-typings \
  --output-dir typings \
  --godot-source vendor/godot
```

Options:

- `--godot-source <dir>` — A Godot source tree. Reads its whole class reference, as Godot's own documentation build does: `doc/classes/`, every `modules/<module>/doc_classes/` (where much of the API lives — `RegEx`, CSG, `GridMap`, the multiplayer nodes, …) and every `platform/<platform>/doc_classes/`.
- `--docs-dir <dirs...>` — Extra Godot XML doc directories, for a layout `--godot-source` doesn't describe. Later dirs override earlier ones for same-named classes. Place this flag **last** (variadic — it consumes following positionals).
- One of the two is required.
- `--output-dir <dir>` — Root typings output directory (default: `typings`).
- `--override-dir <dir>` — User override directory for `.d.ts` files + `non-nullable.json` (combined with bundled defaults).
- `--no-default-overrides` — Disable the bundled default overrides.

Details in [Typings](/typescript-to-gdscript/reference/typings/#tstogd-generate-gdscript-global-typings).

## `tstogd generate-addon-typings`

Generate typings for third-party GDScript addons under `addons/`. Writes a declaration (`.d.ts`) for each addon `.gd`, plus a `.gd.d.ts` with global class declarations so addon classes are usable from your TypeScript. Details in [Typings](/typescript-to-gdscript/reference/typings/#tstogd-generate-addon-typings).

```bash
tstogd generate-addon-typings
```

Options:

- `-o, --output <path>` — Output directory for generated typings.
- `--root-dir <dir>` — Root directory (default: `.`).

Run automatically by `convert` (every run), `watch` (first run), and `initial-convert-gd-to-ts` — you rarely need it standalone. Details in [Typings](/typescript-to-gdscript/reference/typings/#tstogd-generate-addon-typings).

## `tstogd open-editor`

Open a `.gd` file in an external editor as its corresponding `.ts` source, remapping the GD line/column to TS via the cached source map. Designed for Godot's external-editor integration (double-click a script → opens the `.ts`).

```bash
tstogd open-editor -f "{file}" -l {line} -c {col} -p "{project}" -e "code --goto {tsFile}:{tsLine}:{tsCol}"
```

Options:

- `-f, --file <path>` — **Required.** GDScript file path (absolute or `res://`).
- `-e, --editor-cmd <cmd>` — **Required.** Editor command template. Placeholders: `{tsFile}`, `{tsLine}`, `{tsCol}` (remapped via source map).
- `-l, --line <n>` — GDScript line number from Godot (default: `1`).
- `-c, --col <n>` — GDScript column number from Godot (default: `1`).
- `-p, --project <dir>` — Godot project directory (where `tstogd.json` lives).

Godot editor-settings configuration and per-editor command examples in [IDE integration](/typescript-to-gdscript/reference/ide-integration/#tstogd-open-editor).

## `tstogd lsp`

A language server for editors, over standard input and output. It reports converter and Godot errors for open scripts, unsaved text included. Your editor starts it; see [Editor setup](/typescript-to-gdscript/guide/editor-setup/) and [what it reports](/typescript-to-gdscript/reference/ide-integration/#tstogd-lsp).

```bash
tstogd lsp
```

Options:

- `--typescript-errors` — Report TypeScript's own errors as well, for an editor without a TypeScript server. Leaves out [those that mean nothing here](/typescript-to-gdscript/reference/ide-integration/#errors-of-typescript-that-mean-nothing-here).
- `--no-godot` — Don't run Godot, whatever `disableGodotLint` says.
- `--godot` — Run Godot although `disableGodotLint` is set. Only in projects where you [ran the CLI](/typescript-to-gdscript/reference/ide-integration/#when-it-runs-godot).

It takes project settings from the `tstogd.json` nearest to each file and notices when that changes.

## See also

- [GD-to-TS migration](/typescript-to-gdscript/guide/migrating-from-gdscript/) — `initial-convert-gd-to-ts` and the post-conversion helpers
- [Typings](/typescript-to-gdscript/reference/typings/) — `generate-typings`, `generate-gdscript-global-typings`, `generate-addon-typings`
- [IDE integration](/typescript-to-gdscript/reference/ide-integration/) — `lsp`, `open-editor` and editor configuration
