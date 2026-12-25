# typescript-to-gdscript

> This is a fork of [nnn3d/typescript-to-gdscript](https://github.com/nnn3d/typescript-to-gdscript), based on its v0.2.1. It isn't published to npm: `typescript-to-gdscript` there is the original. See [what's different](#whats-different-in-this-fork) and [how to install it](#quick-start).

Write Godot 4 scripts in TypeScript. You get autocomplete and type-checking for the whole Godot API, errors in your editor as you type, and clean `.gd` files that Godot runs as usual.

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/convert.webp)

## Why

GDScript is great for getting things on screen, but its type system and tooling stay lightweight on purpose. As a project grows, TypeScript helps where GDScript doesn't:

- **Errors before you run the game.** A misspelled property, a wrong argument, a forgotten `null` check: the type checker flags it as you type.
- **The whole Godot API, typed.** Accurate completions and docs for every class, method, property and signal, plus node paths and resource paths typed from your project.
- **Safe refactoring.** Rename a method or change a signature, and your editor updates every use.

You still write GDScript, just in TypeScript syntax: Godot's API (`append`, not `push`), Godot's semantics, and an error for any TypeScript feature GDScript can't express. [Caveats](site/src/content/docs/guide/caveats.md) lists them.

The output is ordinary GDScript you can read and ship. TypeScript is only how you write it, not something Godot runs.

## What's different in this fork

- **TypeScript 7.1.** Converting is faster: about 1.6 s instead of 2.4 s for 300 files in our measurements. tstogd brings its own TypeScript, so your project can use any version.
- **A language server instead of the TypeScript plugin.** TypeScript 7 has no such plugins. Errors in the editor come from `tstogd lsp` and a [VS Code extension](editors/vscode/README.md). If your `tsconfig.json` still lists the old plugin, `convert` tells you.
- **Fixes in both converters.** Among others: operator precedence, and whole numbers and decimals mixed up in values imported from other files. Generated scripts are also run in Godot by the tests and compared with the result the TypeScript should give.
- **Your files are safer.** tstogd remembers which `.gd` files it wrote and doesn't replace others unless you pass `--take-ownership`.
- **`tstogd map-trace`** turns the `.gd` lines of a stack trace or device log into TypeScript lines.
- **Bun 1.5** installs, checks, lints, formats and tests this repository. Your project only needs Node.js.

**Not tested yet:** exported games on iOS and Android. The output is plain GDScript, so a phone needs nothing extra, but nobody has tried this version on one. npm packages that need a JavaScript runtime can't be used in scripts. See [Caveats](site/src/content/docs/guide/caveats.md).

## Features

- **Type-safe Godot API** — engine typings generated from the official Godot 4.8 XML docs, with nullable reference types where appropriate
- **Live IDE diagnostics** — a language server and a VS Code extension show converter and Godot errors as you type, before you save
- **Watch mode** — auto-convert on save and keep typings in sync (it watches your `.tscn` scenes and assets too), then run a debounced full-project check (TypeScript + converter + Godot CLI)
- **Source maps** — Godot's script errors show your TypeScript line in the terminal and the IDE, Godot opens the `.ts` from its debugger, and `tstogd map-trace` translates stack traces and device logs
- **Scene and path typings** — `get_node()`, `get_parent()`, `get_child()`, `load()`, `preload()` and group queries typed from your project files
- **`gd` namespace** — strongly-typed helpers for GDScript-only constructs (signals, `match` patterns, getters/setters, operator overloading, raw GDScript)
- **Addons supported** — typings for third-party GDScript addons, consumable from TypeScript
- **GD → TS migration** — one-shot bulk converter for existing projects
- **AI agents** — the package ships [SYNTAX.md](SYNTAX.md), a compact guide for coding agents, and `tstogd init` can link it from your `AGENTS.md`

### Showcase

<details>
<summary>Scene and path type hints</summary>

Given this scene structure:

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/showcase_scene.png)

You get type hints for this:

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/showcase_hint_1.png)

…or this:

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/showcase_hint_2.png)

…or even this:

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/showcase_hint_3.png)

`preload()` is typed too:

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/showcase_preload.png)

</details>

<details>
<summary>GDScript and converter errors in TypeScript code</summary>

GDScript doesn't allow a static and an instance member to share the same name — though TypeScript does. Your IDE surfaces the GDScript error at the exact spot in your `.ts`:

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/showcase_gdscript_error.png)

For edge cases — like using the result of `&&` as a value — you get a converter error instead, because logical operations in GDScript always return a boolean:

![](https://raw.githubusercontent.com/nnn3d/typescript-to-gdscript/HEAD/site/src/assets/showcase_converter_error.png)

You also get all of these errors (along with the TypeScript errors themselves) from the `convert` CLI command.

</details>

## A taste

```ts
export class Player extends CharacterBody2D {
  health_changed = gd.signal<[health: int]>();

  @exports speed: float = 200.0;
  health: int = 100;

  _physics_process(delta: float) {
    let direction = Input.get_vector('ui_left', 'ui_right', 'ui_up', 'ui_down');
    this.velocity = gd.ops.mul(direction, this.speed);
    this.move_and_slide();
  }

  async take_damage(amount: int) {
    this.health -= amount;
    this.health_changed.emit(this.health);
    this.modulate = Color.RED;
    await this.get_tree().create_timer(0.2).timeout;
    this.modulate = Color.WHITE;
  }
}
```

```gdscript
class_name Player
extends CharacterBody2D

signal health_changed(health: int)
@export
var speed: float = 200.0
var health: int = 100

func _physics_process(delta: float):
	var direction = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	self.velocity = (direction * self.speed)
	self.move_and_slide()

func take_damage(amount: int):
	self.health -= amount
	self.health_changed.emit(self.health)
	self.modulate = Color.RED
	await self.get_tree().create_timer(0.2).timeout
	self.modulate = Color.WHITE
```

Try more in the original's [playground](https://nnn3d.github.io/typescript-to-gdscript/playground/).

## Quick start

You need Node.js 22.12+ and Godot 4. Use Godot 4.8 to match the bundled engine typings. To build this fork you also need Git and [Bun](https://bun.sh) 1.5.

Build the package once:

```bash
git clone --depth 1 https://github.com/pauliusdotpro/typescript-to-gdscript.git
cd typescript-to-gdscript
bun install
bun pm pack --filename tstogd.tgz
```

Then install it from your Godot project folder, with the path to the file you just built:

```bash
npm install --save-dev ../typescript-to-gdscript/tstogd.tgz
npx --no tstogd init
```

Write `.ts` files in `src/`, run `npx --no tstogd watch`, and attach the generated `.gd` files from `scripts/` in Godot. The [Getting started](site/src/content/docs/guide/getting-started.md) guide walks through it step by step; skip its `npm install` step, which gets the original.

Keep the `--no`: without it, `npx` may download an unrelated package named `tstogd` when this one isn't installed.

## Documentation

These pages describe this fork. The [original's website](https://nnn3d.github.io/typescript-to-gdscript/) is easier to browse, but describes the npm version, and its playground runs that one. To read this fork's website, build the package as above, then run `bun install` and `bun run dev` in `site/`.

**Basics:** [Getting started](site/src/content/docs/guide/getting-started.md) · [How it works](site/src/content/docs/guide/how-it-works.md) · [Editor setup](site/src/content/docs/guide/editor-setup.md)

**Writing scripts:** [Scripts and classes](site/src/content/docs/guide/scripts-and-classes.md) · [Variables and types](site/src/content/docs/guide/variables-and-types.md) · [Functions and lambdas](site/src/content/docs/guide/functions-and-lambdas.md) · [Signals](site/src/content/docs/guide/signals.md) · [Nodes and scenes](site/src/content/docs/guide/nodes-and-scenes.md) · [Exports and annotations](site/src/content/docs/guide/exports-and-annotations.md) · [Coroutines](site/src/content/docs/guide/coroutines.md) · [Math and value types](site/src/content/docs/guide/math-and-value-types.md) · [Arrays and dictionaries](site/src/content/docs/guide/arrays-and-dictionaries.md) · [Enums, constants and inner classes](site/src/content/docs/guide/enums-constants-inner-classes.md)

**Going further:** [Migrating from GDScript](site/src/content/docs/guide/migrating-from-gdscript.md) · [Shared packages](site/src/content/docs/guide/shared-packages.md) · [Addons](site/src/content/docs/guide/addons.md) · [Exported games](site/src/content/docs/guide/exported-games.md) · [Custom Godot builds](site/src/content/docs/guide/custom-godot-builds.md) · [Escape hatches](site/src/content/docs/guide/escape-hatches.md) · [Caveats](site/src/content/docs/guide/caveats.md) · [FAQ](site/src/content/docs/guide/faq.md)

**Reference:** [Conversion rules](site/src/content/docs/reference/transform-rules.md) · [`gd` namespace](site/src/content/docs/reference/gd-helpers.md) · [CLI](site/src/content/docs/reference/cli.md) · [Configuration](site/src/content/docs/reference/configuration.md) · [Typings](site/src/content/docs/reference/typings.md) · [IDE integration](site/src/content/docs/reference/ide-integration.md)

## Contributing

Pull requests are welcome. If a bug is in the npm version too, report it in the [original's issues](https://github.com/nnn3d/typescript-to-gdscript/issues). To set up a development environment, see [Development](site/src/content/docs/development.md).

## License

MIT
