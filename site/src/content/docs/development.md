---
title: 'Development'
description: 'for contributors — building, testing, and regenerating Godot typings from source.'
---

> Brief: for contributors — building, testing, and regenerating Godot typings from source.

```bash
bun install
(cd site && bun install)
bun run build
bun run test
```

`bun install` already builds `dist/` through the `prepare` script, which is what makes an install from a git URL work; `bun run build` rebuilds it after an edit.

Before a commit, the git hooks lint and format the staged files. To check everything yourself:

```bash
bun run check         # types
bun run lint
bun run fmt           # or fmt:check, which only reports
```

## Prerequisites

- **Bun 1.5** — installs packages, checks types, lints, formats and runs the tests.
- **Node.js 24** — the converter runs under Node for its users, so the CLI tests start it with `node` too, straight from `src/`. The published package supports Node.js 22.12+.
- **Godot** on `PATH`, or reachable via `godotPath` / `GODOT_PATH` — required to run the test suite. Tests that exercise the Godot CLI integration (converter-round-trip validation, Godot errors of the language server, etc.) fail loudly when Godot is not resolvable; they are **not** skipped. If you need to develop without Godot installed, run just the subset of scripts that don't touch it (`bun run test:tstogd`, `test:gdtots`, `test:diag`, `test:sourcemap`, `test:godot-registry`, `test:typecheck`) — the rest will fail with a spawn error.
- **Site dependencies** (`cd site && bun install`) — `tests/site` also tests code from the site, whose `tsconfig.json` extends a config from the site's packages.

## Test scripts

`bun run test` runs every test file, each in its own worker. For some of them, run `bun run test <paths>`; the main suites have a script:

| Script                        | Description                       |
| ----------------------------- | --------------------------------- |
| `bun run test:tstogd`         | TS-to-GD converter fixtures       |
| `bun run test:gdtots`         | GD-to-TS converter fixtures       |
| `bun run test:diag`           | Converter diagnostics             |
| `bun run test:lsp`            | Language server (`tstogd lsp`)    |
| `bun run test:scene-typings`  | Scene typings generation          |
| `bun run test:type-checks`    | Type check tests                  |
| `bun run test:godot-docs`     | Godot docs typings generation     |
| `bun run test:godot-registry` | Godot class registry              |
| `bun run test:godot-validate` | Godot validation                  |
| `bun run test:sourcemap`      | Source map position tests         |
| `bun run test:gd-registry`    | GD-to-TS registry tests           |
| `bun run test:typecheck`      | Type check of `src/` and `tests/` |
| `bun run test:cli`            | CLI integration tests             |
| `bun run test:conformance`    | Every TypeScript feature in Godot |

## VS Code extension

`editors/vscode` is a package of its own, which isn't part of the npm package:

```bash
cd editors/vscode && bun install
bun run check && bun run test
bun run package       # tstogd.vsix
bun run test:vscode   # in a real VS Code with a profile of its own; opens a window
```

`test:vscode` runs the `dist/` of the repository, so build that first.

## Regenerating Godot typings

```bash
git submodule update --init
bun run generate:godot-typings
```

## Docs site and playground

The site in `site/` is the documentation, built with Astro Starlight, and hosts the in-browser playground. It has its own dependencies:

```bash
bun install           # the converter, once
cd site && bun install
bun run dev           # http://localhost:4321/typescript-to-gdscript/
```

The pages are Markdown files in `site/src/content/docs/`, with a `title` and a `description` in their frontmatter; `bun run dev` shows an edit as soon as you save it. Link between pages by site path, like `/typescript-to-gdscript/guide/signals/`. Images go in `site/src/assets/`. `bun run dev` and `bun run build` first bundle `typings/` and the compiler for the playground. A new page shows up in the sidebar under its folder's group in `site/sidebar.ts`, or under "More" until you list it there.

The playground converts in the browser, with TypeScript's WebAssembly build. That is about 13 MB to download, once, and only on the playground page. `@typescript/typescript-wasip1-wasm` in the root `package.json` must have the same version as `typescript`, so update both together.

Pushes to `master` deploy the site to GitHub Pages.

## Testing the package

The tests run the sources. To install the packed package in an empty project and run it, as CI does on several Node versions, with and without another TypeScript in the project:

```bash
bun run build
node scripts/smoke-package.mjs
```

## Version requirements

- Node.js >= 22.12 for users, 24 for development (see Prerequisites above for the reason)
- TypeScript 7.1 is a dependency of the package. A project may have any version of its own, which tstogd doesn't use; the typings work from TypeScript 5.6 on.
- Godot 4.8-stable (engine used in CI). Bundled engine typings are generated from the matching `vendor/godot` source checkout.
