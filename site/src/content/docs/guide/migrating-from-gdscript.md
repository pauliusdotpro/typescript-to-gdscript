---
title: 'Migrating from GDScript'
description: 'If your project already has GDScript, tstogd initial-convert-gd-to-ts converts all of it to TypeScript in one go. It gets you most of the way. Expect to fix…'
---

If your project already has GDScript, `tstogd initial-convert-gd-to-ts` converts all of it to TypeScript in one go. It gets you most of the way. Expect to fix some type errors by hand afterwards, because strict TypeScript catches things GDScript let through.

## Before you start

1. Commit your project, or back it up. After the migration, you let `tstogd convert` write new `.gd` files over your original scripts.
2. Set up tstogd as in [Getting started](/typescript-to-gdscript/guide/getting-started/). When `tstogd init` asks for the GDScript output directory, give the folder your scripts are in now, or `.` if they are spread around the project. The migration reads from that folder, and `convert` later writes back to the same paths, so your scenes keep pointing at the right scripts.

## Convert the project

```bash
npx --no tstogd initial-convert-gd-to-ts
```

Every `.gd` file under `gdDir` becomes a `.ts` file at the same relative path under `tsDir`. With the defaults, `scripts/world/level.gd` becomes `src/world/level.ts`. Scripts under `addons/` are left alone; tstogd generates [typings for addons](/typescript-to-gdscript/guide/addons/) instead.

To convert only some files, list them:

```bash
npx --no tstogd initial-convert-gd-to-ts scripts/player.gd scripts/enemies/*.gd
```

The command never overwrites an existing `.ts` file. It lists the files it skipped and exits with an error. Pass `--force` to overwrite them, and with them any edits you made.

Here is a script before the migration:

```gdscript
class_name Player
extends CharacterBody2D

signal health_changed(old_value: int, new_value: int)

const SPEED = 200.0

@export var max_health: int = 100

var health: int = 100
var target: Node2D

func _physics_process(delta):
	var direction = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	velocity = direction * SPEED
	move_and_slide()
```

And the TypeScript it becomes:

<!-- prettier-ignore -->
```ts nocheck
export namespace Player {
  export const SPEED = 200.0;
}

export class Player extends CharacterBody2D {
  health_changed = gd.signal<[old_value: int, new_value: int]>();
  @exports
  max_health: int = 100;
  health: int = 100;
  target: Node2D | null = null;

  _physics_process(delta: float) {
    let direction = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down");
    this.velocity = gd.ops.mul(direction, Player.SPEED);
    this.move_and_slide();
  }
}
```

The constant moved into a namespace, `delta` got its type from the engine's `_physics_process`, and the vector math became `gd.ops.mul`. A script without `class_name` becomes a class whose name starts with `_`, which is how tstogd marks a script with no global name.

## Check the result

1. Open the project in your editor and work through the TypeScript errors. The files are written even when they have type errors, so nothing blocks you; the errors are there for you to fix with real types.
2. Run `npx --no tstogd convert --take-ownership`. It writes the new `.gd` files over your originals and reports what is still wrong. `git diff` on your scripts shows how they changed. You need the flag once, because `convert` doesn't overwrite scripts it didn't generate; a file that wasn't written because of an error needs it again.
3. Run the game.

## What the migration fixes for you

After converting, tstogd type-checks the new files and patches the most common mismatches. These fixes always run:

- **Parameter types** of overridden engine methods (`_process(delta)` becomes `_process(delta: float)`) and of signal handlers connected in `.tscn` files.
- **Math on value types** becomes `gd.ops` calls, because TypeScript can't add two `Vector2`s with `+`, and takes `-velocity` for a number.
- **Inferred types:** `var speed := 5.0` becomes `speed: float = 5.0`. TypeScript has one `number` for `int` and `float`, so the type has to be written for `speed = 3` to still store `3.0`. If the typings don't tell which one it is, you get a warning with the line.
- **Implicit downcasts:** where GDScript checks a value when the line runs, as in `var hp: int = data["hp"]` or `var body: Node2D = node`, the value gets an `as int` or `as Node2D`. The assertion disappears again in the `.gd`.
- **`in` and `for`:** `x in array` becomes `array.has(x)`, because TypeScript's `in` looks for a key. `for i in 10` becomes `range(10)`, and a loop over a dictionary goes over its `keys()`.
- **Conditions:** an empty array or dictionary and a zero vector are false in GDScript only, so `if list:` becomes `if (!list.is_empty())` and `if offset:` becomes `if (offset !== Vector2.ZERO)`.
- **Implicit conversions**, such as a `Vector2` passed where a `Vector2i` is expected, become explicit `gd.as(value, Vector2i)`.
- **Nullable types:** object-typed fields, parameters and return values become `T | null` where `null` can get in. An object field with no value gets `= null`. One set in `_ready()`, or by the editor through `@export`, gets a `!`.
- **Untyped defaults:** a field or parameter with no type that starts as `null` is typed `unknown`, because it can hold anything later. A variable that starts as an empty `[]` or `{}` becomes an `Array` or `Dictionary`, since TypeScript would otherwise allow nothing to be added to it. A `Variant` annotation becomes `unknown` (`any` with `--unsafe-use-any`).
- **Imports** are added for the other classes of yours that a file uses.

For a looser first pass, add `--unsafe-use-any`. It uses `any` for types it can't work out and adds `!` wherever TypeScript says a value may be `null`. You get fewer errors, but also fewer checks, so fixing the types is the better long-term choice.

## Order of evaluation

GDScript runs the arguments of a call before the object in front of the dot, and reads `n` in `n + bump()` only after `bump()` has run. TypeScript goes from left to right, and the converter makes the `.gd` do the same. A script that relied on Godot's order, by a call that changes what the same line reads, behaves differently after the migration. Lines where the converter can't rule that out get a variable in front of them (`var _n = self.n`), so `git diff` shows them. In Godot's demos that is about one line in 500.

It is the same with `_init`: Godot gives the variables of a class their values before the `_init` of its parent runs, TypeScript after it. Where that shows, the value moves into `_init`, behind `super()`. tstogd warns when a function that the parent's `_init` calls uses such a variable.

## Comments

Comments and `##` documentation stay with the member they belong to. A `##` comment behind a line of code moves to the line above it, and a comment behind the `:` of a block becomes the first line of the block.

## What the converter refuses

A line the converter can't read is reported with its number, and so is a dictionary pattern in `match` with a key that isn't a string. A `break` inside a `match` branch is an error too. In GDScript it leaves the surrounding loop; inside the `switch` that the branch becomes, it would only leave the branch. Restructure the loop by hand, with an early `return` or a flag that the loop condition checks.

> **Note:** Any file with a conversion error is skipped, and listed at the end of the run. Pass `--emit-on-error` to write it anyway, with the errors as comments in place, so you can fix it in the `.ts`.

## `match` becomes `switch`

The generated `switch` ends its cases with `break`, because a `match` branch never runs into the next one. [`switch` on an enum](/typescript-to-gdscript/guide/enums-constants-inner-classes/#switch-on-an-enum) shows how it converts, and the [reference](/typescript-to-gdscript/reference/transform-rules/#switch--match) covers empty branches and a `_` that isn't the last one.

## Custom engine classes

If your Godot build has classes the bundled typings don't know, pass the `godot-class-registry.json` you generated for it with `--registry`. See [Custom Godot builds](/typescript-to-gdscript/guide/custom-godot-builds/#migrating-with-custom-classes).

## Details

The [`initial-convert-gd-to-ts` reference](/typescript-to-gdscript/reference/cli/#tstogd-initial-convert-gd-to-ts) lists every flag, and [`switch` → `match`](/typescript-to-gdscript/reference/transform-rules/#switch--match) covers how `switch` converts.
