---
title: 'Transform rules'
description: "detailed transform rules — every TS construct's GDScript mapping. The guides cover everyday use; the full cheat sheet below adds every advanced helper (gd.dict, gd.getset, gd.match, gd.eval, Callable rewrite, …). The sections after that drill into individual rules."
---

> Brief: detailed transform rules — every TS construct's GDScript mapping. The [guides](/typescript-to-gdscript/guide/getting-started/) cover everyday use; the [full cheat sheet](#full-cheat-sheet) below adds every advanced helper (`gd.dict`, `gd.getset`, `gd.match`, `gd.eval`, Callable rewrite, …). The sections after that drill into individual rules.

## Full cheat sheet

**Everything TS-specific** in this project, in **one Player.ts**. The TypeScript below is annotated with what each construct is for; expand the dropdown underneath to see the exact GDScript it converts to. Each section maps to a doc subsection below for the full semantics.

```typescript
// Imports — how each one maps to GDScript:
// Named class → nothing emitted
// (global in GD via `class_name Enemy`)
import { Enemy } from './Enemy';

// Type-only → erased (no GD output)
import type { DamageInfo } from './types';
// anonymous class (`_` prefix) →
//   const _Hud = preload("res://hud.gd")
import { _Hud } from './hud';

// Inner classes, class-level constants & enums (namespace merging)
// A `namespace Player { ... }` block paired with the same-named class
// lifts each `export`ed member into the class as a nested member.
// Put constants and enums INSIDE the namespace — that's how GD
// class-level `const` and nested `enum` are declared.
export namespace Player {
  export const MAX_HP = 100;

  export enum State {
    IDLE,
    RUNNING,
  }

  // A nested namespace adds class-level consts/enums to the inner class.
  export namespace Bullet {
    export const SPEED = 100;
  }
  export class Bullet extends Node2D {
    damage: int = 10;
  }
}

// Class-level annotations — bare global names, NOT `@gd.*`
// Every Godot annotation works as a decorator (declared in
// `typings/classes/_globals.d.ts`). `@exports` is the only special
// alias: `@export` is a TS reserved word, so the plural form emits @export.
@tool
@icon('res://player.svg')
export abstract class Player extends CharacterBody2D {
  // abstract → @abstract

  // Class-level statics & TS-only readonly
  // `static FOO` → `static var FOO` (mutable, shared across instances).
  // `readonly` is a TS-only contract — emits a plain `var` on GD.
  // For GD class-level `const`, use the namespace block above.
  static MAX_INSTANCES = 8;
  readonly default_speed = 200.0;
  static readonly TAG = 'player';

  // Field decorators
  @exports speed: float = 200.0;
  @export_range(0, 100) health: int = 100;
  @export_group('Stats') damage: int = 10;
  @onready sprite: Sprite2D = this.get_node('Sprite2D');

  // Signals — named tuple labels become GD arg names
  health_changed = gd.signal<[from: int, to: int]>();
  hit_at = gd.signal<[int, int]>(); // unlabelled → arg1, arg2
  died = gd.signal();

  // Abstract method (auto-translated, no decorator needed)
  abstract take_damage(amount: int): void;

  // Constructor → _init
  constructor(speed: float = 200.0) {
    this.speed = speed;
  }

  // Getters / setters — native TS accessors for simple cases
  get score(): int {
    return this.score;
  }
  set score(v: int) {
    this.score = v;
  }

  // For a default value or function-reference accessors, use gd.getset()
  hp: int = gd.getset({
    value: 100,
    get: () => this.hp,
    set: (v) => {
      this.hp = v;
    },
  });

  // Async / await — Promise<T> unwraps to T on the GD side
  async long_task(): Promise<int> {
    await this.get_tree().create_timer(1).timeout;
    return 42;
  }

  // Comments
  // single-line comment
  /** doc comment */
  /* block comment */

  _process(delta: float) {
    // Operators
    let eq = this.health === 0; // === / !== → == / !=
    let and_ = true && false; // && / || / ! → and / or / not
    let not_ = !true;
    let ternary = eq ? 1 : 2; // → `1 if eq else 2`

    // Math on value types (Vector2, Color, …) needs gd.ops
    // Available: add, sub, mul, div, rem, eq, ne, gt, gte, lt, lte, plus, minus
    let pos = gd.ops.add(this.position, Vector2(1, 0));
    let scaled = gd.ops.mul(this.position, 2.0);

    // Type casting / checking
    let body = gd.as(this.get_node('Body'), CharacterBody2D); // → `as`
    if (body instanceof CharacterBody2D) {
      /* class check → `is` */
    }
    if (gd.is(this.health, int)) {
      /* primitive check → `is int` */
    }
    // `typeof` is a TS operator, so Godot's global lives on `gd`
    if (gd.typeof(body) === Variant.Type.TYPE_OBJECT) {
      /* → `typeof(body) == Variant.Type.TYPE_OBJECT` */
    }

    // Object construction
    let bullet = new Player.Bullet(); // → Player.Bullet.new()

    // Dictionaries
    let stats = { name: 'Hero', hp: 100 }; // string keys — plain object literal
    // Non-string keys → use gd.dict():
    let key = Vector2.DOWN;
    let directions = gd.dict<Vector2, string>([[key, 'down']]); // key and value types are optional

    // Plain TS objects (interfaces, object literals) are Dictionaries
    // in GDScript, so reads convert to .get() — it returns null for a
    // missing key instead of crashing. Writes and class instances keep
    // dot access.
    let maybe: { v?: int } = {};
    let val = maybe.v; // → maybe.get("v")
    let hp = stats.hp; // → stats.get("hp")
    let raw: Dictionary = { hp: 100 }; // a plain Dictionary reads the same way
    let level = raw['level']; // → raw.get("level"), typed unknown
    stats.hp = 50; // → stats.hp = 50

    // Strings, StringName, NodePath
    let greet = `Hi ${this.name}!`; // template literal → str() concatenation
    let path = NodePath('Body/Sprite'); // the same as ^"Body/Sprite"
    let sig = StringName('died'); // the same as &"died"

    // Callables — `fn()` via variable needs `.call()` (auto)
    let cb: () => void = this.die;
    cb(); // → cb.call()
    this.die(); // direct call preserved → self.die()

    // Control flow
    for (let s of [1, 2, 3]) print(s); // for...of → for in (for...in is rejected)

    // Match — native TS switch round-trips with GD `match`
    switch (this.health) {
      case 0:
        this.died.emit();
        break;
      default:
        print('alive');
    }

    // Match — advanced patterns (arrays/dicts/bindings/guards) → gd.match
    gd.match(stats, [
      { match: { name: 'Hero', ...{} }, do: () => print('the hero') },
      (n: any) => ({ match: n, when: n > 10, do: () => print('big') }),
      { match: [1, 2, ...[]], do: () => print('starts 1,2') },
    ]);

    // Escape hatch — raw GDScript
    gd.eval('var raw = 10');
    // @gd.eval: @warning_ignore("integer_division")  ← magic comment for statements
  }

  _ready() {
    // Signals — emit and connect
    this.health_changed.emit(0, 100);
    this.health_changed.connect(this._on_health_changed);
  }

  _on_health_changed(from: int, to: int) {}
  die() {}
}
```

<details>
<summary><b>Generated GDScript (click to expand)</b></summary>

```gdscript
# Class-level annotations — bare global names, NOT `@gd.*`
# Every Godot annotation works as a decorator (declared in
# `typings/classes/_globals.d.ts`). `@exports` is the only special
# alias: `@export` is a TS reserved word, so the plural form emits @export.
@tool
@icon("res://player.svg")
@abstract
class_name Player
extends CharacterBody2D

const _Hud = preload("res://hud.gd")

# Inner classes, class-level constants & enums (namespace merging)
# A `namespace Player { ... }` block paired with the same-named class
# lifts each `export`ed member into the class as a nested member.
# Put constants and enums INSIDE the namespace — that's how GD
# class-level `const` and nested `enum` are declared.

const MAX_HP = 100

enum State { IDLE, RUNNING }

# A nested namespace adds class-level consts/enums to the inner class.
class Bullet extends Node2D:
	const SPEED = 100
	var damage: int = 10

# abstract → @abstract
# Class-level statics & TS-only readonly
# `static FOO` → `static var FOO` (mutable, shared across instances).
# `readonly` is a TS-only contract — emits a plain `var` on GD.
# For GD class-level `const`, use the namespace block above.
static var MAX_INSTANCES = 8
var default_speed = 200.0
static var TAG = "player"
# Field decorators
@export
var speed: float = 200.0
@export_range(0, 100)
var health: int = 100
@export_group("Stats")
var damage: int = 10
@onready
var sprite: Sprite2D = self.get_node("Sprite2D")
# Signals — named tuple labels become GD arg names
signal health_changed(from: int, to: int)
signal hit_at(arg1: int, arg2: int) # unlabelled → arg1, arg2
signal died

# Abstract method (auto-translated, no decorator needed)
@abstract
func take_damage(amount: int) -> void

# Constructor → _init
func _init(speed: float = 200.0):
	self.speed = speed

# Getters / setters — native TS accessors for simple cases
var score: int:
	get:
		return score
	set(v):
		score = v

# For a default value or function-reference accessors, use gd.getset()
var hp: int = 100:
	get:
		return hp
	set(v):
		hp = v

# Async / await — Promise<T> unwraps to T on the GD side
func long_task() -> int:
	await self.get_tree().create_timer(1).timeout
	return 42

# Comments
# single-line comment
## doc comment
# block comment
func _process(delta: float):
	# Operators
	var eq = self.health == 0 # === / !== → == / !=
	var and_ = true and false # && / || / ! → and / or / not
	var not_ = not true
	var ternary = 1 if eq else 2 # → `1 if eq else 2`
	# Math on value types (Vector2, Color, …) needs gd.ops
	# Available: add, sub, mul, div, rem, eq, ne, gt, gte, lt, lte, plus, minus
	var pos = (self.position + Vector2(1, 0))
	var scaled = (self.position * 2.0)
	# Type casting / checking
	var body = self.get_node("Body") as CharacterBody2D # → `as`
	if body is CharacterBody2D:
		# class check → `is`
		pass
	if self.health is int:
		# primitive check → `is int`
		pass
	# `typeof` is a TS operator, so Godot's global lives on `gd`
	if typeof(body) == Variant.Type.TYPE_OBJECT:
		# → `typeof(body) == Variant.Type.TYPE_OBJECT`
		pass
	# Object construction
	var bullet = Player.Bullet.new() # → Player.Bullet.new()
	# Dictionaries
	var stats = {
		"name": "Hero",
		"hp": 100,
	} # string keys — plain object literal
	# Non-string keys → use gd.dict():
	var key = Vector2.DOWN
	var directions: Dictionary[Vector2, String] = {
		key: "down",
	} # key and value types are optional
	# Plain TS objects (interfaces, object literals) are Dictionaries
	# in GDScript, so reads convert to .get() — it returns null for a
	# missing key instead of crashing. Writes and class instances keep
	# dot access.
	var maybe = {}
	var val = maybe.get("v") # → maybe.get("v")
	var hp = stats.get("hp") # → stats.get("hp")
	var raw: Dictionary = {
		"hp": 100,
	} # a plain Dictionary reads the same way
	var level = raw.get("level") # → raw.get("level"), typed unknown
	stats.hp = 50 # → stats.hp = 50
	# Strings, StringName, NodePath
	var greet = "Hi " + str(self.name) + "!" # template literal → str() concatenation
	var path = NodePath("Body/Sprite") # the same as ^"Body/Sprite"
	var sig = StringName("died") # the same as &"died"
	# Callables — `fn()` via variable needs `.call()` (auto)
	var cb: Callable = self.die
	cb.call() # → cb.call()
	self.die() # direct call preserved → self.die()
	# Control flow
	for s in [1, 2, 3]:
		print(s) # for...of → for in (for...in is rejected)
	# Match — native TS switch round-trips with GD `match`
	match self.health:
		0:
			self.died.emit()
		_:
			print("alive")
	# Match — advanced patterns (arrays/dicts/bindings/guards) → gd.match
	match stats:
		{"name": "Hero", ..}:
			print("the hero")
		var n when n > 10:
			print("big")
		[1, 2, ..]:
			print("starts 1,2")
	# Escape hatch — raw GDScript
	var raw = 10
	@warning_ignore("integer_division")  ← magic comment for statements

func _ready():
	# Signals — emit and connect
	self.health_changed.emit(0, 100)
	self.health_changed.connect(self._on_health_changed)

func _on_health_changed(from: int, to: int):
	pass

func die():
	pass
```

</details>

The remaining sections cover the same rules in tables / prose form so individual features can be looked up by name.

## Object literals → Dictionary

Object literals become GDScript dictionaries. Shorthand properties keep the same key and value as their explicit form.
`{ foo }` and `{ foo: foo }` both become `{"foo": foo}`.

Spread, methods and accessors are errors: a dictionary has no form for them, and dropping one would leave it short of keys. To merge, call `merged()` on a `Dictionary`. To store a function, write `{ m: () => 1 }`.

Dictionary methods (`keys()`, `values()`, `clear()`, ...) work on any object literal or `Dictionary`, but calling one on a Godot object is a type error: in GDScript a `Node` has no `keys()`. Your own classes can still declare members with those names, such as a `values()` method or a `keys` field.

## Dictionary keys

A TypeScript object has only string keys: `{ 1: v }`, `d[1]` and `d['1']` mean the same one. A GDScript Dictionary keeps `1` and `"1"` apart, so the type of the dictionary decides. With number keys (`Dictionary<int, V>`, `Record<number, V>`, `{ 1: V }`) a number key stays a number, `d['1']` included. With string keys (`Record<string, V>`) it becomes a string, so `d[1]` reads `"1"`.

```typescript
let price: Dictionary<int, int> = { 10: 5 }; // → { 10: 5 }
let names: Record<string, int> = { 1: 5 }; // → { "1": 5 }
```

A number known only at runtime becomes text on the way into a dictionary with string keys: `d[i]` is `d[str(i)]`. With number keys, a number that may be a float goes through a small function `_key` at the end of the script, as `2.0` would not find the key `2`. A string where number keys are expected is an error, and so is passing a dictionary with number keys where one with string keys is expected. A plain `Dictionary` takes keys as written, as in GDScript.

Writing to a key that may be missing, `d.b = 1`, becomes `d["b"] = 1`: with a dot, GDScript would add a `StringName` key, which sorts apart from strings.

## Primitive types — case mapping

Lowercase TypeScript primitive names map to GDScript's PascalCase value-type names. The aliases live in the `gd` global typings — you just write the lowercase form in TS.

| TS        | GD       |
| --------- | -------- |
| `number`  | `float`  |
| `int`     | `int`    |
| `float`   | `float`  |
| `boolean` | `bool`   |
| `bool`    | `bool`   |
| `string`  | `String` |
| `String`  | `String` |

`int`, `float`, and `bool` are also **cast functions**: `int(x)`, `float(x)` and `bool(x)` transpile verbatim. `String(x)` does for a string; anything else becomes [text as in a template](#strings-and-template-literals).

A type hint also converts a value that TypeScript didn't see: with `const on: boolean = data.on` for an `any`, a `5` becomes `true`.

### `Object` and `GodotObject`

TypeScript already owns the name `Object`, so the typings call Godot's base class `GodotObject`. Write `GodotObject` as a type (`node: GodotObject`); it goes out as `Object`. As a value, `Object` is the engine class in TS too, so `Object.CONNECT_ONE_SHOT` reads the same in both languages. TypeScript's own `Object` type is the plain-object interface, which has no GDScript type, so an annotation with it is dropped.

`extends` names a class, so it takes `GodotObject` as well: `extends Object` is an error. It would type-check, since the value `Object` is aliased to the engine class, but it reads as the JS object. One name per role: `GodotObject` wherever a class is named, `Object` only as a value.

Converting GDScript to TypeScript does the reverse: every `Object` in a type position (annotations, returns, signal arguments, `Array[Object]`) and in `extends Object` becomes `GodotObject`, while `Object.new()`, `is Object` and `as Object` keep `Object`.

## Type annotations — what gets emitted

A type annotation (`x: T`, `func f() -> T`, `var x: T`) is only emitted when `T` is something GDScript actually has. The converter classifies the referenced type and **drops the annotation** (emitting the bare, untyped `var x` / `func f(x)` form) for anything without a GD equivalent:

| TS type                                                                                                 | GD annotation      | Notes                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Godot class (`Node`, `Node2D`, …)                                                                       | emitted            | Recognised by name from the class registry.                                                                                                                                                                                                                                                                                                   |
| Godot value type (`Vector2`, `Color`, …)                                                                | emitted            | Registry constructor / global-enum names.                                                                                                                                                                                                                                                                                                     |
| User `class_name` class (`class Foo`)                                                                   | emitted            | Resolved via the TS checker — incl. classes imported from another file.                                                                                                                                                                                                                                                                       |
| `T[]` / `Array<T>`                                                                                      | `Array[T]`         | Both spellings are the same type. When `T` has no GD type of its own, a plain `Array`. GDScript has no nested typed arrays, so `T[][]` becomes `Array[Array]`.                                                                                                                                                                                |
| `Dictionary<K, V>`                                                                                      | `Dictionary[K, V]` | When both types have a GDScript name, else a plain `Dictionary`. See [Typed dictionaries](#typed-dictionaries).                                                                                                                                                                                                                               |
| `enum` that resolves to an enum decl                                                                    | emitted            | TS `enum E`, Godot global enums (`Key`), and inner enums the checker resolves to a declaration.                                                                                                                                                                                                                                               |
| String or boolean literal type (`'a' \| 'b'`, `` `id_${string}` ``, `keyof T`, `true`, an alias of one) | `String` / `bool`  | Typed as its base type. Number literals (`1 \| 2`) are omitted: they don't say whether they are an `int` or a `float`, and a `float` hint would stop `match` from hitting integer cases. With `null` in the union the hint is dropped, as for any value type.                                                                                 |
| `object`, an `interface`, a `type` alias                                                                | **omitted**        | No GDScript equivalent — these became bogus `: object` / `: MyInterface` annotations before. A name the typings declare is the exception: `bool`, `Callable` and `StringName` are aliases on the TS side but real GD types, so they are emitted. Your own `type Color = …` still drops, unless it stands for strings or booleans (row above). |
| Engine class enum (`Node.ProcessMode`, `Engine.ConnectFlags`)                                           | emitted            | Resolves to the enum on its declaring Godot class, for example `Object.ConnectFlags`. Direct references to `_GDNativeEnums` are errors.                                                                                                                                                                                                       |
| Dotted ref that doesn't resolve (`Outer.UnknownType`)                                                   | **omitted**        | The checker could not verify the type.                                                                                                                                                                                                                                                                                                        |
| Unknown / unresolved name (typo, bad import)                                                            | **omitted**        | Names that don't resolve to any declaration are no longer leaked into the `.gd` output.                                                                                                                                                                                                                                                       |
| `T \| null` where `T` is not a class (`int`, `String`, `Vector2`, a typed array, an enum)               | **omitted**        | Only an object-typed GDScript variable accepts `null` (verified with Godot 4.7: `var a: int = null` is a parse error). `Node \| null` keeps `: Node`.                                                                                                                                                                                         |
| `any`, `unknown`                                                                                        | **omitted**        | The bare untyped form is the idiomatic GD equivalent.                                                                                                                                                                                                                                                                                         |
| `TSOnly<T>`                                                                                             | **omitted**        | Explicit opt-out — keeps the type on the TS side and out of the `.gd`.                                                                                                                                                                                                                                                                        |

### Typed arrays at runtime

Godot only accepts an array in an `Array[int]` when the array itself was created with that type, and the same goes for a `Dictionary[K, V]`. A literal gets the type of the declaration it stands in. Everywhere else your code calls an array an `int[]` (a property of an object type, an element, an argument of a signal or a lambda, a branch of a conditional), the output says it:

```typescript
type Wave = { ids: int[] };
let wave: Wave = { ids: [1, 2] }; // → { "ids": Array([1, 2], TYPE_INT, "", null) }
```

The same conversion goes around calls that make an untyped array: `range()`, `map()`, `keys()` and `values()` of an untyped dictionary, `Array(packed)`, and `filter()` / `slice()` / `duplicate()` / `gd.ops.add()` of an untyped array. It copies, so only what the expression has just made is converted. An array from a variable that was never given a type (`const ids = [1, 2]; this.ids = ids;`) is a `type-error` where it goes into a typed place: annotate the variable. So is one read from `JSON.parse_string()`, which never has element types: copy it in with `this.ids.assign(data.ids)`.

### Whole numbers in a `float`

A type hint converts what is assigned: `speed: float = 200` holds `200.0`. Where GDScript has no hint, but your type says `float` or `number`, the output makes it a float: a property of an object type, a tuple, a rest or optional parameter, an argument of a signal or a lambda.

```typescript
type Wave = { interval: float };
let wave: Wave = { interval: 1 }; // → { "interval": 1.0 }
wave.interval = this.count; // → wave.interval = float(self.count)
```

Without a type, `[0.5, 1]` holds the int `1`. Dividing it still gives `0.5`, and `has(1.0)` finds it.

### Numbers in a list without a type

`this.speeds = [0.5, 1.0]` has no element type, and Godot's `has`, `find`, `rfind`, `count`, `erase` and a dictionary's `find_key` tell `1` from `1.0`. So a number goes through a small function that gives it the kind it has in the list: `this.speeds.has(1)` becomes `self.speeds.has(_as_in(self.speeds, 1))`. With a type, `speeds: float[]`, Godot does that itself.

### Division, remainder and power

| TypeScript                   | GDScript                      |
| ---------------------------- | ----------------------------- |
| `n / 2`, `a / b` of ints     | `n / 2.0`, `float(a) / b`     |
| `const half: int = n / 2`    | `var half: int = n / 2`       |
| `int(a / b)`, `list[n / 2]`  | `a / b`, `list[n / 2]`        |
| `(a / b) \| 0`               | `(a / b) \| 0`                |
| `x % 2` of a float           | `fmod(x, 2)`                  |
| `10 ** -2`, `a ** b` of ints | `10.0 ** -2`, `float(a) ** b` |
| `x \| 0`, `x & 7` of a float | `int(x) \| 0`, `int(x) & 7`   |

A division whose operands are surely floats stays as written. Where the result goes into an `int`, all of it is counted with ints, so `const p: int = a / b * 100` cuts off the fraction before it multiplies.

### Fractions in an `int`

A number that isn't surely an int is converted where the place has no hint: `{ level: x }` becomes `{"level": int(x)}`. A warning tells about a float that may have a fraction: `hp -= 12.5`, `const n: int = x * 0.5`, `list[x * 2]`, a function that takes an `int` where its type passes a `float`. `int(...)`, `floor`, `ceil`, `round` and the like silence it.

TypeScript tests `T extends object` as true for an `int` or a `float`. In a type of your own such as `Deep<T>`, test `T extends number` first. An index signature `{ [id: int]: T }` refuses the literal `{ 1: v }`: write `Record<int, T>`.

The guiding principle: GD type hints are **optional**, so the converter only emits a type it can prove is valid GDScript and drops anything it can't — dropping a type is always safe, emitting a wrong one breaks the `.gd`. Godot built-ins are matched by **name** against the class registry (so they keep their annotation even when the Godot `.d.ts` typings aren't loaded); user types are classified by resolving their declaration through the TS checker.

## Fields without an initializer

GDScript gives every `var` a value up front — `null` for an object, `0` / `false` / `Vector2()` for a value type. The recommended `strict` config flags a TS field with no initializer (`TS2564`), and for an object type it has a point: `target: Node2D` promises a node where GDScript starts with `null`. Write the form that says what actually happens:

```typescript
@onready sprite: Sprite2D = this.get_node('Sprite2D'); // @onready exists to defer an initializer
@exports target!: Node2D; // set before use — by the editor, or in _ready()
hp: int = 0; // a value type: write the default GDScript uses anyway
cached: Node | null = null; // may really be absent
```

A function type, `on_hit!: () => void`, starts at `null` and goes out without a type, since a GDScript `Callable` is never `null`.

An optional field (`x?: T`) starts unset, which GDScript says with `null`, so it is typed like `x: T | null`: `target?: Node2D` becomes `var target: Node2D`, and `count?: int` becomes an untyped `var count`, since an `int` can't hold `null`. So every `undefined` the dialect can produce is `null` in GDScript: an unset `?` field, an omitted `?` parameter, a missing key. There `x === null` is `true` for an unset `x?:`. To narrow such a value, test `== null` / `!= null`: TypeScript drops both `null` and `undefined` then, while `=== null` leaves `undefined` in the type. For a field that keeps its type, drop the `?`: `speed: float = 5`, or `target!: Node2D`. An `@export` needs that too: untyped, it gets a `Variant` editor in the inspector.

An optional parameter defaults to `null` and keeps its type only for objects. For example, `mode?: Node.ProcessMode` becomes `mode = null`, while `target?: Node` becomes `target: Node = null`.

An argument that may be `undefined` is an error. A parameter may have a default, which TypeScript would use for `undefined` while GDScript passes `null`, and the call can't always tell which function gets the value (`bind`, `emit_signal`, an override). Narrow the value first, or pass `gd.orNull(x)` where the parameter takes `null`: it turns `T | undefined` into `T | null` and emits `x` itself, so `print(gd.orNull(this.target))` becomes `print(self.target)`.

The `!` is TypeScript-only and disappears from the `.gd`. The `@onready` line type-checks as written only with [scene typings](/typescript-to-gdscript/reference/typings/), which type `get_node('Sprite2D')` from the scene as a `Sprite2D`. Without them `get_node` returns `Node | null`, which a `Sprite2D` field rejects under `strict`. These are the forms [GD → TS migration](/typescript-to-gdscript/guide/migrating-from-gdscript/) produces too, so hand-written and migrated code read alike.

## Operators

| TS                                                               | GD                      | Notes                                                                                                                                                                    |
| ---------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `===` / `!==`                                                    | `==` / `!=`             | `==` / `!=` do the same. For values that may have different types, and for arrays and dictionaries, see [Equality](#equality).                                           |
| `&&` / `\|\|` / `!`                                              | `and` / `or` / `not`    | As a value they become a ternary, see [Logical operators](#logical-operators---).                                                                                        |
| `**`                                                             | `**`                    | GDScript groups `2 ** 3 ** 2` to the left, so it is written `2 ** (3 ** 2)`. Of two ints it goes out with a float, `2.0 ** -1`, so the result is `0.5` as in TypeScript. |
| `\|=` `&=` `^=` `<<=` `>>=` `**=`                                | the same                | Every compound assignment GDScript has converts as written.                                                                                                              |
| `x++` / `++x` / `x--` / `--x`                                    | `x += 1` / `x -= 1`     | As a value, in a line of its own before the one that uses it: `list[i++] = v` → `var _i = i`, `i = _i + 1`, `list[_i] = v`.                                              |
| `>>>`                                                            | `(a & 0xFFFFFFFF) >> n` | 32 bits, unsigned, as in TypeScript.                                                                                                                                     |
| `??`, `?.`, `\|\|=` `&&=` `??=`, `,`, `void`, `typeof`, `delete` |                         | See [Operators GDScript lacks](#operators-gdscript-lacks).                                                                                                               |
| `a = b`                                                          | the same                | As a value (`a = b = 1`, `if ((a = b))`), in a line of its own before the one that uses it.                                                                              |
| `gd.ops.add(a, b)`                                               | `(a + b)`               | Wraps in parentheses to preserve precedence. Same for `sub`, `mul`, `div`, `rem`, `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `plus` (unary), `minus` (unary).                 |
| `cond ? a : b`                                                   | `a if cond else b`      | TS ternary order (cond/then/else) inverts to GD's value-first form.                                                                                                      |
| `instanceof Type`                                                | `is Type`               | For class types. Use `gd.is(x, int)` for primitives.                                                                                                                     |
| `!(x instanceof Type)`                                           | `not (x is Type)`       | Negation parenthesizes the `is` to keep precedence.                                                                                                                      |
| `new Foo(args)`                                                  | `Foo.new(args)`         | GDScript constructs Objects via `.new()`.                                                                                                                                |

GDScript's precedence is not TypeScript's: `not a == b` is `not (a == b)`, `==` and `<` share a level, `is` binds tighter than `+`. The converter adds parentheses wherever GDScript would group an expression differently, and keeps the ones you wrote.

### Operators GDScript lacks

What such an operator needs goes in front of the line it is in.

| TS                                | GD                                                                                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `a ?? b`                          | `a if a != null else b`                                                                                                                                   |
| `a?.b`, `a?.[i]`, `f?.()`         | `a.b if a != null else null`; as a statement `if a != null:`. A freed object counts as `null`                                                             |
| `a ??= b`, `a \|\|= b`, `a &&= b` | `if a == null:` / `if not a:` / `if a:` with `a = b` in it                                                                                                |
| `a, b`                            | `a` as a line of its own, then `b`                                                                                                                        |
| `void f()`                        | `f()` as a line of its own, `null` as its value                                                                                                           |
| `typeof x === 'number'`           | `typeof(x) == TYPE_INT or typeof(x) == TYPE_FLOAT`. Any other use gives the name as text. `null` is `'object'`, or `'undefined'` when `x` can't be `null` |
| `delete d.x`                      | `d.erase("x")`                                                                                                                                            |

`a` is evaluated once: anything but a plain variable or field is kept in a variable (`var _find = self.find()`).

### Order of evaluation

TypeScript evaluates from left to right. GDScript runs the arguments of a call before what is in front of the dot, and reads a variable or a field of the script only when the operator or call around it runs. Where that gives another result, the earlier part is kept in a variable first:

```ts
export class Order extends RefCounted {
  n: int = 1;
  log: int[] = [];

  next(): int {
    this.n += 1;
    return this.n;
  }

  add(value: int): Order {
    this.log.append(value);
    return this;
  }

  run(): void {
    this.add(this.next()).add(this.next());
    this.n += this.next();
  }
}
```

```gdscript
class_name Order
extends RefCounted

var n: int = 1
var log: Array[int] = []

func next() -> int:
	self.n += 1
	return self.n

func add(value: int) -> Order:
	self.log.append(value)
	return self

func run() -> void:
	var _add = self.add(self.next())
	_add.add(self.next())
	var _n = self.n
	self.n = _n + self.next()
```

The converter looks at what your functions change, so a line where nothing can tell the difference stays as written. Where no line can go in front (the initializer of a field, a default value), it is a function that is called in place.

### Equality

`===` becomes `==`, except where the two differ:

- **Different types.** Godot stops at `"auto" == 3`, and an exported game goes on with a wrong result. When the types say this can happen (`mode: 'auto' | int`), or say nothing (`any`), the comparison becomes `is_same(mode, "auto")`, which looks at the type first. A number or a text that can meet another type is compared by a small function `_equal` at the end of the script, because `is_same` tells `1` from `1.0`. TypeScript's `==` would convert one of them (`5 == '5'`), and Godot doesn't: write `===`.
- **Arrays and dictionaries.** `===` asks whether both are the same one, `==` compares what is in them. That is an error: write `is_same(a, b)` or `gd.ops.eq(a, b)`. `<` and the like on arrays are errors, too; `gd.ops.lt(a, b)` compares them as Godot does.

## Parsed JSON

`JSON.parse_string()` and the `data` of a `JSON` object hold floats only, and arrays and dictionaries without element types. Where such a value gets a type, by a cast (`raw as Save`) or by its place (`const save: Save = raw`), it goes through a function that gives it the types:

- An `int`, an enum member and a whole number such as the `1` of `v: 1` become ints.
- `int[]`, `string[]` and `Dictionary<string, int>` become typed. The keys of `Record<int, V>` become ints.
- Nested types, optional and nullable parts, tuples and types that contain themselves work. The members of a union are told apart by a property with a different text or number in each.

There is one function per type, `_json_save` for `Save`, at the end of the script that has the cast. It changes the value it is given, and leaves alone what has the right type already. Only an array or a dictionary that becomes typed is a new one: after `const ids = raw.ids as int[]`, changes to `ids` don't show in `raw`.

The converter follows a value through variables, fields, parameters and results, also into other files. It warns when the type doesn't tell what is an int, as in `raw as T` with a type parameter. A value that never gets a type stays as Godot parsed it.

## `switch` → `match`

A TS `switch` becomes a GDScript `match`. Stacked cases — an empty `case` sitting above another — merge into a single branch, because `match` takes a comma-separated pattern list:

```ts
switch (dir) {
  case Dir.Up:
  case Dir.Left:
    return 0;
}
```

```gdscript
match dir:
	Dir.Up, Dir.Left:
		return 0
```

A `match` branch never runs into the next one:

- A `break` at the end of a case is dropped.
- A `break` in the middle skips the rest of the case, so the rest moves into the other side of its `if`: `if (done) break; more();` becomes `if not done: more()`. When several ways lead to the rest, that is not possible, and the `break` is an error.
- A case that has a body and no `break`, `return` or `continue` at its end gets a warning, because TypeScript goes on with the next case. `noFallthroughCasesInSwitch` in `tsconfig.json` reports the same.

`default` becomes the `_` pattern, which matches everything, so it is always emitted **last** — write it wherever you like and the converter moves it. TypeScript tests every `case` label before falling back to `default`, so nothing changes. Comments attached to the branch move with it. A `switch` with no cases is dropped, but a call in it still runs.

A comment sitting between two cases is kept, above the branch it was written above; one after the last case stays in that branch, and travels with it if the branch moves.

**Numbers.** GDScript's `match` compares a number's type as well as its value. Where a type hint tells the kind, the pattern is written in it: `case 1:` becomes `1:` for an `int` and `1.0:` for a `float`. Where the value can be either (`any`, a key of a dictionary), both are listed: `1, 1.0:`, and `LIMIT, float(LIMIT):` for a constant or an enum member.

**Cases that are no constants.** Godot takes only constants and names as patterns. A call, an element or a dictionary key becomes a guard, `var _value when _value == list[0]:`, and `switch (true)` becomes `_ when hp > 10:`. Arrays and dictionaries are compared with `is_same`, as TypeScript does; a literal such as `case [1]:` can never match and is an error.

A `switch` that returns for every value of an enum needs no `default` in TypeScript, while Godot says "Not all code paths return a value". The output ends such a function, and one that ends in `while (true)`, with a `return` that is never reached.

`case undefined:` is an error, like `undefined` anywhere else — write `case null:`. (`gd.match` spells its wildcard `undefined`; a `switch` label does not, or the branch would quietly become a catch-all.)

A `match` pattern can't start with `self`, so `case this.limit:` becomes `limit:` and `case this.config.limit:` becomes `config.limit:`. When a local, a parameter or a loop variable has the field's name, the pattern would name that one, so the case becomes a guard. In `gd.match` it is an error: rename the local.

For patterns `switch` cannot express — arrays, dictionaries, bindings, guards — use [`gd.match()`](/typescript-to-gdscript/reference/gd-helpers/).

## `for` loops

`for (let x of list)` becomes `for x in list:`. GDScript has no C-style `for`, so that one becomes a `while` with the step at the end of its body. A `continue` would skip the step there, so the step is repeated before it:

```ts
for (let i = 0; i < 10; i++) {
  if (i === 5) continue;
  print(i);
}
```

```gdscript
var i = 0
while i < 10:
	if i == 5:
		i += 1
		continue
	print(i)
	i += 1
```

A `const` loop variable gets a type hint where Godot can't tell its type and it is certain: `for (const name of this.scores.keys())` becomes `for name: String in self.scores.keys():`.

`for await (let x of list)` waits for each element: `x = await x` is the first line of the body. The loop must declare its variable, because GDScript's `for` always makes a new one.

The variable of a C-style `for` belongs to the block around the loop, so two such loops in one block can't both declare `i`. `for (let i of range(10))` has no such limit.

## Comments

| TS                    | GD                      | Notes                                                                                                                                      |
| --------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `// line`             | `# line`                |                                                                                                                                            |
| `/** doc */`          | `## doc`                | TypeScript JSDoc → GDScript doc comment. A multi-line one gets a `##` per line, blank lines included — GDScript has no multi-line comment. |
| `x = 1; // same line` | `var x = 1 # same line` | On fields, signals, constants and enum values, `/** */` as `##`. After a function it gets a line of its own.                               |
| `/* block */`         | `# block`               | GDScript has no block comments, so each line gets a `#`. A `"""` string would run what stands after a `"""` inside the comment.            |

## Constructor

TypeScript `constructor()` maps to GDScript `_init()`.

## Async / await

The `async` keyword is stripped — GDScript coroutines use `await` without an `async` marker on the function. The `await` expression itself is preserved.

A return type of `Promise<T>` is unwrapped to a plain `T` annotation on the generated `func` (`Promise<void>` drops the annotation entirely). The return type may also be left out, and TypeScript infers it. Writing `Promise<T>` is only meaningful as the **return type of an `async` method**, or of a function type, a method signature or an abstract method:

```typescript
async long_task(): Promise<int> { return 42; }
async void_task(): Promise<void> { /* ... */ }
```

```gdscript
func long_task() -> int:
    return 42

func void_task():
    pass
```

Using `Promise<T>` anywhere else (a field, a parameter, a `let` annotation) is a converter error — there's no GDScript runtime type to map it to. The runtime "promise" is just an unresolved coroutine, and treating it as a value (passing it around, calling `.then` / `.catch` / `.finally`, returning it without `await`) is rejected.

`await` on a signal returns what the signal was emitted with, and the typings say so: `null` for a signal with no arguments, the value itself for one argument, and an `Array` (typed as a tuple) for more. Godot counts the arguments the emit actually passed, so optional ones give a union: `gd.signal<[when?: int]>()` awaits to `int | null`. A `gd.signal()` without a type argument has no arguments and awaits to `null`; only an array type such as `gd.signal<unknown[]>()`, whose arguments aren't known, gives `unknown`.

```typescript
damaged = gd.signal<[amount: int]>();

async wait_for_damage(): Promise<int> {
  let amount = await this.damaged; // int
  return amount;
}
```

An `async` method of a class that Godot counts references for (`RefCounted`, `Resource`), and an async arrow function in one that uses `this`, starts with `var _keep_self = self`. Godot drops a waiting coroutine when its object is freed, and the coroutine itself doesn't keep it.

`await` on a number, a string or `null` gives a warning: it doesn't pause in Godot. An object with a `then` method of its own is an error, Godot doesn't call it.

One case the types get wrong: a coroutine that **returns** a signal. `await` on it is typed as the signal's value, but if the coroutine paused before returning, Godot gives the `Signal` object itself. TypeScript can't express the difference. If you need the `Signal` itself, store it in a field instead of returning it.

## Arrow functions → lambdas

An arrow function becomes a GDScript lambda, and carries its body wherever it appears — a call argument, an array element, a dictionary value, a `return`, a default parameter value, another lambda's body. A `{ … }` body keeps its statements on lines of their own, and whatever followed the arrow moves to the line after them:

```typescript
tween.tween_method(
  (progress: float) => {
    this.apply(progress);
  },
  0.0,
  1.0,
  1.0,
);
```

```gdscript
tween.tween_method(func(progress: float):
	self.apply(progress)
	, 0.0, 1.0, 1.0)
```

An arrow whose body **returns nothing** converts without a `return` — GDScript refuses to take the value of a call to a `void` function, so `(p) => this.apply(p)` emits `func(p): self.apply(p)`. The same rewrite applies to a `return this.apply(p);` statement, which becomes the call followed by a bare `return`. Where there is no such rewrite — a call that returns nothing used as a value, like `const x = this.apply(p)` — the call is emitted as written and GDScript rejects it (`Cannot get return value of call to "apply()" because it returns "void"`). Note TypeScript allows it, so Godot is the check that catches it: call it as a statement, or give the function a return type.

A lambda used as an **operand** of a larger expression is wrapped in parentheses. A GDScript lambda body runs to the end of the expression, so `func(): f() if c else g` would be one lambda whose body is the conditional rather than a conditional choosing between two callables.

An immediately-invoked arrow (`(() => 1)()`) becomes `(func(): return 1).call()` — see [Callables and function references](#callables-and-function-references). A lambda written as a whole statement (`() => {};`) converts as written, and GDScript then rejects it ("Standalone lambdas cannot be accessed") — assign it, pass it, or call it.

### Shared variables

GDScript copies the local variables a lambda uses when it makes the lambda. That is as good as sharing them while nothing is written afterwards. A local, a parameter or a loop variable that is written inside the lambda, or after it was made, goes into an array of one element, which the copy shares:

```typescript
counter(from: int): () => int {
  return () => {
    from += 1;
    return from;
  };
}
```

```gdscript
func counter(from: int) -> Callable:
	var from_box: Array[int] = [from]
	return func():
		from_box[0] += 1
		return from_box[0]
```

- Each round of a `for` loop has its own variable, as in TypeScript: `i = [i[0]]` in front of the step.
- Raw GDScript (`gd.eval`) can't use such a variable. That is an error: copy it into a `const` first.
- A function in the default value of a parameter can't share another parameter that changes. That is an error, too.

An arrow function that uses its own variable, or several that call each other, get themselves as arguments. That way nothing keeps itself alive:

```typescript
const fact = (n: int): int => (n < 2 ? 1 : n * fact(n - 1));
```

```gdscript
var fact_rec = func(n: int, fact_rec: Callable) -> int: return (1 if n < 2 else n * fact_rec.call(n - 1, fact_rec))
var fact = fact_rec.bind(fact_rec)
```

Where a variable has to hold a function that uses the variable, and may get another one later, Godot never frees the function. The converter warns about that.

GD → TS writes the copy out where it matters: `const speed2 = speed;` in front of a lambda when `speed` changes later, `let count2 = count;` in the lambda when it changes its copy.

## Callables and function references

GDScript treats a function held in a value as a `Callable`, which must be invoked through `.call(...)` rather than direct parentheses. The converter applies this wherever the callee _holds_ a function instead of _naming_ one — a variable, a parameter, a field, the result of a call, an array element, a lambda invoked on the spot:

```typescript
call(fn: () => void) {
  fn();                       // → fn.call()
  fn.call_deferred();         // direct method on Callable, preserved
  fn.callv();                 // ditto
  this.say_hello();           // direct method call, preserved as self.say_hello()
  let saved = this.say_hello;
  saved();                    // → saved.call()
  this.make_cb()();           // → self.make_cb().call()
  this.handlers[0]();         // → self.handlers[0].call()
}
```

```gdscript
func call(fn: Callable):
    fn.call()
    fn.call_deferred()
    fn.callv()
    self.say_hello()
    var saved = self.say_hello
    saved.call()
    self.make_cb().call()
    self.handlers[0].call()
```

A method in an object type (`type Handlers = { go(x: int): int }`) is a function in a dictionary too, so `h.go(1)` becomes `h.go.call(1)`.

Direct method calls (`this.method()`) are not rewritten — a method is a name GDScript can call. Neither are engine globals: a value-type constructor (`Vector2(x, y)`, `Color(r, g, b)`) and a global function (`randf()`) name something Godot already answers to, so they keep their plain parentheses. A Callable held behind a `get` accessor is still a value, so `this.handler()` becomes `self.handler.call()`. Property access on a Callable (`fn.bind(...)`, `fn.call_deferred(...)`) is preserved verbatim. With no standard TS lib loaded, these are Godot's methods, not JavaScript's: `fn.call(x)` passes `x` as an argument, and on a function-typed value it is checked against the function's own signature, as long as `strictBindCallApply` is on (see [configuration](/typescript-to-gdscript/reference/configuration/)). A callee that is not a name at all — `(x as any)()`, `d["fn"]()` — always goes through `.call()`: calling something that isn't a name is calling a value, and there is no other reading.

## `this` / `self`

- `this.property` → `self.property` — the explicit form is always preserved.
- Inside a `static` member, `this` is the class itself: `this.property` → `ClassName.property`. GDScript has no `self` in a `static func`, so routing through the class name is the only valid form. In TypeScript `this` can also be a subclass the member was called on, which GDScript can't tell: `this.member` is an error when a subclass has a static `member` of its own, and `this` as a value (`new this()`) when there is any subclass. Write the class name.
- A static field exists once, in GDScript also for the subclasses. TypeScript gives a subclass a field of its own when you assign through it, so `Boss.count = 5` is an error when `count` belongs to `Enemy`: write `Enemy.count`. The same goes for `this.count += 1` in a static function that something calls on a subclass.
- A static field needs a first value. Without one it is `undefined` in TypeScript, which only checks the fields of an instance, and `0` or empty in Godot: a warning.
- A static member can't have the name of a member of Godot's `GDScript` class (`duplicate`, `reload`, `source_code`, …). `Foo.duplicate()` would copy the script `Foo` instead, so the converter reports the name.
- Godot 4.8 rejects `self.free()`, the result of converting `this.free()`. To remove the current node, call `this.queue_free()`.

## Local variables

`let x` becomes `var x`. A local `const` becomes a GDScript `const` when its value is certain to be a constant there: number, string and boolean literals, operators on them, and other such constants. Any other `const` becomes `var`. That includes arrays and dictionaries, which a GDScript `const` makes read-only.

The type hint is the one you wrote. One is added: a variable, field or parameter that starts with a float is a `float` (`let x = 1.0` becomes `var x: float = 1.0`), so that after `x = 3` it still divides as a fraction. A `let x = 0` stays untyped, since TypeScript can't tell an `int` from a `float`.

GDScript has one scope per function, so a variable that repeats a name around it goes out under a new one: the second `for (let i = 0; …)` of a function uses `i2`. So does one in a `for` or a bare block that has the name of a variable of the file the function uses. `_` isn't a name in GDScript and becomes `_unused`.

`debugger` becomes `breakpoint`.

## Constants and static fields

GDScript has two kinds of class-level storage — **constants** (immutable, `const`) and **statics** (mutable, `static var`). Each has its own TS-side mapping:

| GDScript                  | TS source                                                  | Notes                                                                                                 |
| ------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `const MAX_HP = 100`      | `export const MAX_HP = 100;` inside the paired `namespace` | Class-level constants are declared via the namespace block (same place enums and inner classes live). |
| `static var HEALTH = 100` | `static HEALTH = 100;` on the class                        | Per-class mutable static, shared across instances.                                                    |

A namespace constant goes out as a `static var` when GDScript can't take it as a `const`: it is an array or a dictionary that the project changes (`Player.names.append('x')`; a GDScript `const` makes it read-only), or its value is computed when the game runs (`new Foo()`, a function).

The `readonly` keyword on a class field is a **TS-only contract** — the TypeScript compiler prevents reassignment, but on the GD side it emits a regular `var` (or `static var` when combined with `static`). Use it to express intent in TS without changing the runtime shape:

```typescript
export namespace ConstClass {
  export const MAX_HP = 100; // → const MAX_HP = 100     (on the class)
}

export class ConstClass extends Node {
  readonly default_speed = 50; // → var default_speed = 50  (no GD `const` — readonly is TS-only)
  static HEALTH = 100; // → static var HEALTH = 100

  get_health() {
    return ConstClass.HEALTH; // → ConstClass.HEALTH
  }
}
```

Referring to the class's own members by class name is emitted as written — `ConstClass.HEALTH` stays `ConstClass.HEALTH`. For an **anonymous** class (the `_FileName` convention, which emits no `class_name`) there is no name to use, so it falls back to `self.HEALTH`, or to a bare `HEALTH` inside a `static` member where GDScript has no `self`.

Where those two would mean something else, the script gets a constant for itself, `const _HudScript = preload("res://hud.gd")`, and the member goes through it: in an inner class, and for a static function that a subclass has as well (`self.f()` would run that one).

## Enums

**Declare enums inside the paired `namespace` block** — that's the supported pattern and what every fixture uses:

```typescript
export namespace MyClass {
  export enum Direction {
    UP,
    DOWN,
    LEFT,
    RIGHT,
  }
  export enum State {
    IDLE,
    WALKING,
    RUNNING = 5,
  }
}

export class MyClass extends Node {
  state: MyClass.State = MyClass.State.IDLE;
}
```

```gdscript
class_name MyClass
extends Node

enum Direction { UP, DOWN, LEFT, RIGHT }

enum State { IDLE, WALKING, RUNNING = 5 }

var state: State = MyClass.State.IDLE
```

The enum lifts into the class as a nested enum, accessible from outside as `MyClass.Direction.LEFT` on the TS side and `MyClass.Direction.LEFT` in GDScript too.

### Restrictions

- Values are integers, as in GDScript: a literal, or an expression of constants such as `1 << 2`. String enums are rejected.
- A value goes out as written where GDScript computes the same (`1 << 3`, `A | B`), and as the resulting number otherwise (`1 << 31`, a constant of another file). A fraction such as `7 / 2` is an error.
- The legacy `static X = gd.enum('A', 'B')` form is no longer supported — use native `enum`.

### Godot's own enums

Engine enums keep their GDScript spelling on both sides, including the dot in `Variant.Type`:

```typescript
let kind: Variant.Type = gd.typeof(value);
// ↔ var kind: Variant.Type = typeof(value)
```

Going the other way, a bare global enum constant is qualified: GDScript `TYPE_INT` comes back as `Variant.Type.TYPE_INT`, and `KEY_A` as `Key.KEY_A`.

Engine class enum members can be qualified with the enum name (`Node.ProcessMode.PROCESS_MODE_INHERIT`) or read directly (`Node.PROCESS_MODE_INHERIT`). Use the flat form through an object instance (`node.PROCESS_MODE_INHERIT`) or a runtime class reference (`const C = Node; C.PROCESS_MODE_INHERIT`). Use dots for both parts of `Class.Enum.MEMBER`. The converter rejects `C.ProcessMode.PROCESS_MODE_INHERIT`, `Node["ProcessMode"].PROCESS_MODE_INHERIT` and `Node.ProcessMode["PROCESS_MODE_INHERIT"]` because Godot cannot look up the enum group at runtime. When migrating GDScript to TypeScript, `var mode: Node.ProcessMode` becomes an `int` annotation. An inherited value read bare (`PROCESS_MODE_INHERIT`) comes back as `this.PROCESS_MODE_INHERIT`.

A bracket access such as `Node[key]` also produces an error when the type of `key` includes the name of a native enum group.

### Enums without a name

TypeScript has no `enum { A, B }`. Its values are plain integer constants, so write those in the namespace: `export const A = 0; export const B = 1;`. GDScript code can't tell the difference.

## Inner classes (via namespace merging)

GDScript nested classes are modelled using TypeScript's [declaration merging](https://www.typescriptlang.org/docs/handbook/declaration-merging.html). A `namespace ClassName { ... }` block paired with `class ClassName { ... }` adds the namespace's `export`ed members as static / nested members on the class side:

```typescript
export namespace MyClass {
  export const MAX = 100;
  export enum State {
    IDLE,
    RUNNING,
  }
  export class Inner extends Node {
    value: int = 0;
  }
}

export class MyClass extends Node {
  state: MyClass.State = MyClass.State.IDLE;
}
```

```gdscript
class_name MyClass
extends Node

const MAX = 100

enum State { IDLE, RUNNING }

class Inner extends Node:
    var value: int = 0

var state: State = MyClass.State.IDLE
```

### Merging rules

- The namespace and class **must share a name**. Mismatched names are a converter error.
- Multiple `namespace ClassName { ... }` blocks for the same name **are merged** (TS declaration merging). All `export`ed members from all blocks lift into the class.
- Nested namespaces inside the outer one (e.g. `namespace MyClass { namespace Inner { ... } }`) are flattened: `Inner.TAG` becomes a constant on the inner class.
- Namespace members must be `export`ed — non-exported declarations don't reach the class side and produce a converter error.

### What can go in the namespace

- `export const X = ...` → `const X = ...` on the class
- `export enum Foo { ... }` → nested `enum Foo { ... }` on the class
- `export class Inner { ... }` → nested `class Inner: ... ` on the class
- `export abstract class Inner { ... }` → nested `@abstract class Inner:`

Type aliases and interfaces in the namespace are TS-only (erased) — there's no GDScript counterpart. A function there is an error: write a `static` method.

`type` aliases and `interface` declarations are erased **wherever they appear** — file scope, inside a namespace, or inside a function body. They declare no value and run no code, so there's nothing to emit and nothing is reported. A block left empty by the erasure gets a `pass`.

Anything written with `declare` is erased the same way: `declare global { … }`, `declare const` / `function` / `class` / `enum` / `namespace` at file scope, and any `declare` member of the paired namespace. TypeScript emits nothing for them either. A `declare` only promises that a name exists, so GDScript has to provide it (an engine or GDExtension class, say), or Godot reports the unknown name. A function value declared this way is called by name, without `.call()`. Declarations shared across scripts usually read better in a `.d.ts`.

## Overloads

Overload signatures are types and are erased, like any other type. The implementation goes out with its own signature, and the comments of the signatures above it.

## Overriding a method

TypeScript lets a method take fewer or narrower parameters than the one it overrides, Godot doesn't. The missing ones are added, and a type that is too narrow is left out:

```ts
export class Boss extends Enemy {
  // `Enemy` has `hit(damage: int, by: Unit)`
  hit(): void {}
}
```

```gdscript
func hit(_damage = null, _by = null) -> void:
	pass
```

## Optional methods, `declare` fields and merged interfaces

An optional method, `on_hit?(): void`, is `null` until something is there. If a subclass writes it, every use asks the object: `if (this.on_hit) this.on_hit()` becomes `if self.get("on_hit"): self.call("on_hit")`. Otherwise it goes out as a variable, `var on_hit = null`.

`declare target: Enemy` gives a field of the parent class a narrower type and emits nothing. For a field that no parent has it is an error.

A field that only an interface of the same name declares (`interface Player { mark: string }` beside `class Player`) becomes a variable that starts at `null`. A method declared that way is an error, since nothing gives it a body.

An index signature in a class adds nothing in GDScript, which reaches only declared members by name. `this['x'] = 1` for an undeclared `x` is an error, and `this[key] = 1` a warning. Keep such values in a `Dictionary`.

## Abstract methods

`abstract take_damage(amount: int): void;` → `@abstract func take_damage(amount: int) -> void` — the signature alone, with no `:` and no body. Godot rejects both a body and a bare trailing colon after an abstract function.

## Members that clash with the Godot base class

GDScript cannot redefine an inherited property, so `name: string` on a class extending `Node` produces a `.gd` Godot refuses to load (`Member "name" redefined`). The converter emits it as written and lets Godot say so — rename the property. Methods are unaffected: overriding `_ready`, `free` and friends is ordinary GDScript.

That holds for a parent class of your own as well. A property with accessors is reported by the converter, because the intent there is usually an override: see [Getters and setters](/typescript-to-gdscript/reference/gd-helpers/#getters-and-setters).

## Decorators and annotations

GDScript annotations (`@tool`, `@export`, `@onready`, `@export_range(...)`, `@icon(...)`, `@warning_ignore(...)`, `@abstract`, `@static_unload`, etc.) are written as TypeScript decorators on the class, fields, or methods. The list of bare annotations is derived from the Godot class registry — any annotation Godot recognises is accepted. A decorator function of your own is an error, also one with the name of an annotation: Godot runs none. They also work on signals (`@warning_ignore('unused_signal')`), accessors and inner classes.

### Bare form

Decorators are written as bare global names declared in `typings/classes/_globals.d.ts`:

```typescript
@tool
@icon('res://icon.svg')
export class Player extends Node {
  @exports speed: float = 200.0; // ← note plural; see below
  @export_range(0, 100) health: int = 100;
  @onready sprite: Sprite2D = this.get_node('Sprite2D');
}
```

A type the converter cannot prove is left off the GDScript `var`, which is always safe — except under a bare `@export`, where Godot needs the type spelled out. There the converter fills in `Variant`, which is what an untyped GDScript variable already is. An `@export` with an initializer, and the typed forms like `@export_range`, need nothing.

### Why `@exports` (plural)?

`export` is a TypeScript reserved word — `@export` is a parse error. The converter accepts **`@exports`** (plural) as an alias and emits GDScript `@export`. All other annotations use their normal Godot names (no plural).

> **No `@gd.*` decorator form.** The `gd` namespace holds helpers like `gd.signal`, `gd.getset`, `gd.match`, but **never decorators**. Use the bare names above.

The same collision shows up among Godot's global _functions_, and is resolved the other way: `typeof` is a TypeScript operator, so it has no global declaration at all and is called as [`gd.typeof(value)`](/typescript-to-gdscript/reference/gd-helpers/#variant-type-gdtypeof). GD → TS converts `typeof(x)` to `gd.typeof(x)` for you.

### Class-level annotations

`@tool`, `@icon(...)`, and `@abstract` apply to the class. The converter emits them above `class_name` / `extends`, following Godot's style guide, which orders the header `@tool` / `@icon` → `class_name` → `extends`. `abstract class Foo` (the TS keyword) is auto-translated to `@abstract` — you don't need to write the decorator yourself for abstractness:

```typescript
@tool
@icon('res://icon.svg')
export abstract class EdgeAnnotations extends Node {
  abstract process_item(item: string): string;
}
```

```gdscript
@tool
@icon("res://icon.svg")
@abstract
class_name EdgeAnnotations
extends Node

@abstract
func process_item(item: String) -> String
```

### Inline annotations in function bodies

Annotations inside function bodies (e.g. `@warning_ignore`) can't be expressed as TS decorators on a statement. Use the `// @gd.eval:` magic comment:

```typescript
test() {
  // @gd.eval: @warning_ignore("integer_division")
  let a = 11 / 2;
}
```

See [`gd.eval`](/typescript-to-gdscript/reference/gd-helpers/#raw-gdscript-eval) for full magic-comment semantics.

## Abstract classes

TS `abstract class Foo` → `@abstract` annotation on the class. Abstract methods (`abstract foo(): void`) become `@abstract func foo() -> void`, without a body. Both class-level and method-level abstractness round-trip cleanly.

## Signals — argument names from named tuples

`gd.signal<T>()` declares a typed signal. The tuple **element labels** (TypeScript named tuple syntax) become signal argument names in GDScript:

```typescript
health_changed = gd.signal<[from: int, to: int]>(); // named labels
mana_changed = gd.signal<[int, int]>(); // unnamed
game_over = gd.signal(); // no args
```

```gdscript
signal health_changed(from: int, to: int)
signal mana_changed(arg1: int, arg2: int)
signal game_over
```

When the tuple elements are unlabelled, GDScript args fall back to `arg1`, `arg2`, …. Always prefer named tuples — they give readable signal signatures both in IDE autocomplete (via TS) and in the Godot editor (via GD).

GD → TS writes the labels from the GDScript argument names, so a signal keeps them through a round trip. A name TypeScript reserves (`default`, `in`) gets a trailing `_`, the same as a parameter.

## Logical operators (`||` / `&&`)

GDScript `or` / `and` always return `bool`, unlike JS/TS where `||` / `&&` return one of the operands. The converter handles this asymmetry in both directions.

### TS → GD

In a condition, and where both sides are booleans, they are `or` and `and`. Used as a value they become a ternary:

```ts
export class Label2 extends Node {
  title: string = '';

  text(fallback: string): string {
    return this.title || fallback;
  }
}
```

```gdscript
class_name Label2
extends Node

var title: String = ""

func text(fallback: String) -> String:
	return self.title if self.title else fallback
```

### Conditions

An empty array or dictionary and a zero vector are false in GDScript, while in TypeScript every object is true. So `if (x)` with `x: Vector2 | null` or `T[] | null` becomes `if x != null:`. When the type has no `null`, the condition would always be true and is an error: say what you mean with `!list.is_empty()` or `offset !== Vector2.ZERO`. Numbers, strings, booleans and nodes mean the same in both languages and stay as written. GD → TS writes such conditions out: `if list:` becomes `if (!list.is_empty())`.

### GD → TS

When `or` / `and` is used as a value in GDScript, the converter auto-wraps the expression in `bool()` to preserve correct semantics:

```gdscript
# GDScript
var x = a or b
```

```typescript
// TypeScript
let x = bool(a || b);
```

The `bool()` wrapper is skipped when the expression is already boolean (composed of comparisons, logical operators, or boolean literals).

## Anonymous classes (`_FilenameClass` convention)

A `.gd` file with no `class_name` declaration has no global identifier in Godot. On the TS side this project models such files with a class whose name starts with `_` and matches the file's basename in UpperCamelCase:

- `some_class.gd` → `_SomeClass`
- `Anonym.gd` → `_Anonym`

The leading underscore is the marker. A TS class named `_Foo` produces a `.gd` file with no `class_name`.

Addon typings use the `_$CLASS$_` placeholder name instead. When migrating, a GDScript file that already declares `class_name _Foo` gets the TypeScript name `G_Foo`, so the leading underscore keeps meaning "anonymous".

## Strings and template literals

Single quotes, double quotes, and template literals all map to GDScript double-quoted strings. Escapes both languages have stay as written. `\x41` and `\u{1F600}` become `\u0041` and `\U01f600`, and an escape TypeScript doesn't know loses its backslash: `"\a"` is an `a` in TypeScript, but a bell in GDScript. `\0` is an error, since a GDScript string can't hold it.

Template literals are flattened into `str()`-wrapped concatenation:

```typescript
let s = `${name}! has ${count} items`;
```

```gdscript
var s = "" + str(name) + "! has " + str(count) + " items"
```

Inside a larger expression the template is put in parentheses, so that a method or an operator applies to the whole string: `` `a${x}`.to_upper() `` becomes `("a" + str(x)).to_upper()`.

Verbose, but GDScript has no native f-strings.

`str` is what TypeScript gives for strings, booleans and ints. A value that can be a float or `null` goes through a small function `_text` at the end of the script, so that `3.0` is written as `3` and `null` as `null`. `String(x)` and a `+` next to a string do the same: `'hp ' + this.hp` becomes `"hp " + str(self.hp)`. [`str(x)` stays Godot's](/typescript-to-gdscript/guide/caveats/#text-of-a-value).

Numbers go out as written. An octal (`0o17`) becomes a decimal, `1e3` becomes `1000` where an `int` is meant, a fraction with more digits than Godot reads gets an exponent, and a whole number above GDScript's 64-bit limit becomes a float, which it is in TypeScript.

## GD-side shorthand literals (GD → TS only)

GDScript has shorthand literal syntax for common node-tree and string types. These are normalized to explicit calls when converting GD → TS:

| GDScript              | TypeScript                                  |
| --------------------- | ------------------------------------------- |
| `&"name"`             | `StringName('name')`                        |
| `^"path/to/node"`     | `NodePath('path/to/node')`                  |
| `get_node(^"A/B")`    | `this.get_node("A/B")` (typed by the scene) |
| `$Sprite`             | `this.get_node("Sprite")`                   |
| `$"Path/To/Node"`     | `this.get_node("Path/To/Node")`             |
| `%UniqueNode`         | `this.get_node("%UniqueNode")`              |
| `%"UniqueNode"/Child` | `this.get_node("%UniqueNode/Child")`        |
| `$Sprite as Sprite2D` | `gd.as(this.get_node("Sprite"), Sprite2D)`  |
| `r"C:\new"`           | `"C:\\new"`                                 |
| `"""…"""`             | a template literal                          |
| `var x := 42`         | `let x: int = 42`                           |
| `breakpoint`          | `debugger;`                                 |

(TS → GD prefers `this.get_node(...)` over `$` so source-map columns stay meaningful.)

### Inferred types (`:=`)

`:=` fixes a variable's type, and what is assigned later converts to it. TypeScript's own inference makes a plain `number` of `42`, so GD → TS writes the type out: for value types from the source, for the rest from the typings. It is left out for non-empty arrays and dictionaries, where TypeScript infers the element types, and for `get_node()`, whose scene type is narrower than what GDScript would infer. A number the typings don't tell the kind of is reported as a warning.

### Divisions

GDScript drops the fraction of two ints. GD → TS keeps that: `a / b` of ints becomes `int(a / b)` unless it goes straight into an `int`, and `gd.ops.div(a, b)` where the kinds aren't known.

### Dictionary keys

An object literal has string keys only: `{0: "a"}` is `{"0": "a"}` in TypeScript. GD → TS uses one for string keys, [`gd.dict([[0, "a"]])`](/typescript-to-gdscript/reference/gd-helpers/) for numbers, constants and variables, and computed names (`{[a + b]: …}`) for other expressions. TypeScript only takes strings and numbers as computed names, so a key like `true` or `Vector2i(0, 1)` leaves a type error.

### Loops and `in`

| GDScript                 | TypeScript                                                  |
| ------------------------ | ----------------------------------------------------------- |
| `x in array`             | `array.has(x)`                                              |
| `"a" in text`            | `text.contains("a")`                                        |
| `key in dictionary`      | `key in dictionary`                                         |
| `for i in 10`            | `for (let i of range(10))`                                  |
| `for key in dictionary`  | `for (let key of dictionary.keys())`                        |
| `for letter in text`     | `for (let letter of text.split("", false))`                 |
| `for x: float in [1, 2]` | `for (let x_value of [1, 2]) { let x: float = x_value; … }` |

The last one keeps the conversion GDScript does for a typed loop variable. It is only written where the elements aren't known to have that type, and only for builtin types: on an object the type is a hint, and is dropped.

### Enums and constants

A named enum goes into the paired `namespace`. An anonymous one has no TypeScript form, so its members become the constants they are: `enum { A = 1 << 2, B }` gives `export const A: int = 1 << 2;` and `export const B: int = A + 1;`.

### Operator grouping

GDScript and TypeScript rank some operators differently. GD → TS reads each expression as Godot does and adds parentheses where TypeScript would group it another way: `flags & 1 == 1` becomes `(flags & 1) === 1`, and `2 ** 3 ** 2` becomes `(2 ** 3) ** 2`.

## `super` calls

| GDScript         | TypeScript         | Notes                                                                                           |
| ---------------- | ------------------ | ----------------------------------------------------------------------------------------------- |
| `super()`        | `super.<method>()` | GD's bare `super()` calls the same-named method on the parent; the TS side names it explicitly. |
| `super.method()` | `super.method()`   | Direct parent-method invocation, identical syntax.                                              |

**`super()` in a constructor.** Write it as TypeScript wants it. GDScript refuses it where no class of yours above has a constructor, so it is left out there. A constructor without it is fine as well, except when a parent has a constructor that does something: GDScript never runs a parent's `_init` on its own, so that is an error.

**Fields and constructors.** TypeScript sets the fields of a class after the constructor of its parent has run. Godot sets the fields of all classes first. Where something can tell the difference, the value moves into `_init`, behind `super()`. A class without a constructor gets one:

```ts
export class Boss extends Enemy {
  speed: int = 3;
  max_hp: int = this.hp * 2; // `Enemy` sets `hp` in its constructor
}
```

```gdscript
var speed: int = 3
var max_hp: int

func _init():
	super()
	self.max_hp = self.hp * 2
```

An `@exports` field keeps a constant value in its declaration too, so that the inspector shows it; values from a scene are set after `_init`. `@onready` fields wait for `_ready`, as always. A field without a value (`hp!: int`) keeps what the parent's constructor stored in it; JavaScript sets it back to `undefined`, unless `useDefineForClassFields` is off.

Other uses of `super` are emitted as written, and Godot reports what it can't reach: an engine **virtual** has no implementation to call (`super._ready()` works only if a base class of yours defines `_ready`), and `super` may only stand in front of a call (`super.some_property` — write `this.some_property`, it's the same storage).

## GD → TS implicit `this.`

GDScript reaches own/inherited members via a bare identifier (`speed`, `move_and_slide()`); TypeScript needs `this.`. When converting GD → TS, the converter resolves each bare identifier against:

1. Global functions and builtin types, for a bare call: `load("…")` is the global even in a class that has a `load` method, as in Godot.
2. The class's own members (fields, methods, signals, constants).
3. The inherited member list from the registered base class (Godot built-ins or a user `class_name` chain). For an engine base this includes its constants and enum values: `CONNECT_ONE_SHOT` becomes `this.CONNECT_ONE_SHOT`, which TypeScript reads through the generated typings' statics and which converts back to `self.CONNECT_ONE_SHOT` (the class name inside a `static func`).

If the name matches a member, `this.` is prefixed. A static one gets the name of the class that declares it instead, such as `Enemy.State`. Inside the paired `namespace` the constants, enums and inner classes keep their bare name, also in the inner classes declared there. Globals (Godot global functions like `print`, `tanh`, `move_toward`; autoload singletons like `TextServerManager`) stay bare. Unknown identifiers are also left bare — usually a sign of a missing typings file.

## Member ordering

The TS → GD converter preserves source order for class members (fields, methods, signals, constants, static vars). Members lifted from a paired `namespace` block (enums, inner classes, namespace-scoped consts) are emitted first, in their own declaration order, followed by the class body in source order. This keeps generated GD files easy to read against their TS source.

## Imports → preload

| TS                                       | GD                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| `import { Foo } from './foo'`            | _(skipped — `Foo` is global via `class_name Foo`)_                        |
| `import { Foo as Bar } from './foo'`     | `const Bar = preload("res://foo.gd")`                                     |
| `import { _Anon } from './anon'`         | `const _Anon = preload("res://anon.gd")`                                  |
| `extends _Anon` (after the import above) | `extends "res://anon.gd"`                                                 |
| `extends preload("res://some.gd")`       | `extends "res://some.gd"`                                                 |
| `import type { ... } from '...'`         | _(erased — type-only)_                                                    |
| `import './setup'`                       | `const _Setup = preload("res://setup.gd")` if loading it runs any code    |
| `import Foo from '...'` (default)        | **error** — no GD equivalent                                              |
| `import * as ns from '...'` (namespace)  | **error** — no GD equivalent, except for a [plain module](#plain-modules) |

A field name that collides with an imported local is a hard error (the emitted `const` would shadow the field).

The constants stand in the order of the imports, since Godot runs the static variables of a script when it loads it, as TypeScript runs the imported files. It does so when the importing script is loaded, not when the game starts, and a class with a `class_name` runs when it is first used. A subclass that imports the same thing as its parent uses the constant of the parent, or gets one with another name.

Projects use absolute `res://` paths by default. A project with `lib: true` uses relative paths for imports inside its own source tree:

```gdscript
const _Anon = preload("./anon.gd")
```

Imports from a linked library use its fixed consumer mount:

```gdscript
const _Anon = preload("res://tstogd_modules/@scope/shared/scripts/anon.gd")
```

The same rule applies when a library imports another shared library. Only imports inside the same library use relative paths.

The consumer must keep the dependency at its expected mount name. A custom mount name does not rewrite paths in prebuilt GDScript.

The linked library maps its TypeScript target through its own `tsDir` and `gdDir`. tstogd reports an error when an import that needs `preload()` has no valid source mapping.

## Plain modules

A file that exports top-level functions, variables or enums, and has no `export class`, becomes a script of static members. It extends `RefCounted` and has no `class_name`.

| TS                                                  | GD                        |
| --------------------------------------------------- | ------------------------- |
| `export function f(a: int) {}`                      | `static func f(a: int):`  |
| `export const N = 5`, `Vector2(1, 2)`, `1 << 3`, …  | `const N = 5`             |
| `export const list = []`, `() => 1`, `new Foo()`, … | `static var list = []`    |
| `export let count = 0`                              | `static var count = 0`    |
| `export enum Mode { A }`                            | `enum Mode { A }`         |
| `export default { hp: 4 }`                          | `static var _default = …` |

A `const` GDScript can't compute while parsing goes out as a `static var`, set once when the script loads. So does an array or a dictionary, which a GDScript `const` would make read-only. Names that aren't exported go out the same way; TypeScript keeps other files from using them.

In the importing file, every reference goes through the script that declares the name:

| TS                                              | GD                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `import { f as g } from './math_utils'`, `g(1)` | `const _MathUtils = preload("res://math_utils.gd")`, `_MathUtils.f(1)` |
| `import * as M from './math_utils'`, `M.f(1)`   | `const M = preload("res://math_utils.gd")`, `M.f(1)`                   |
| `import { Mode } from './math_utils'`           | `const Mode = preload("res://math_utils.gd").Mode`                     |
| `list.map(f)`                                   | `list.map(_MathUtils.f)`                                               |

Re-exports (`export { f } from './math_utils'`, `export * from`) lead to the declaring file as well, and two modules may import each other. The constant is named after the file, with a number added when the name is taken.

Import a default value by name, `import { default as config } from './config'`. `export default count` of a `let` is a copy, as in TypeScript.

Errors: a class or a statement at the top level, an `await` there that has to wait (Godot loads a script at once), `import defer` of a file that runs code, a module used as a value (`let m = M`), a function named like a global function or a type of Godot that its own file calls (`clamp`, `Vector2i`: the call would run Godot's), and a name that Godot's `GDScript` class has as well (`duplicate`).

## Elements that may be missing

TypeScript gives `undefined` for an index outside of a list. Godot takes `-1` for the last element and stops at one past the end. Where your code asks whether the element is there, it goes through a small function that gives `null`:

```typescript
const before = this.path[i - 1] ?? this.start; // → _item_at(self.path, i - 1)
this.units[i]?.hit(1);
const first = this.units[0];
if (!first) return; // first → _item_at(self.units, 0)
```

That is `??`, `||` and `?.` behind the element, a number or text compared with `null`, and a condition with a computed or written index. Every other `list[i]` stays as it is.

## Typed dictionaries

`Dictionary<K, V>` becomes `Dictionary[K, V]` when GDScript has a name for both types, and a plain `Dictionary` otherwise (`Dictionary<string, unknown>`). GDScript has no nested typed collections, so `Dictionary<string, int[]>` becomes `Dictionary[String, Array]`. `Record<K, V>` and object types stay untyped.

Godot refuses, at runtime, a dictionary that wasn't created with the same types. A literal gets them from its place, wherever that is (see [Typed arrays at runtime](#typed-arrays-at-runtime)). A variable or field keeps the types only if its initializer has them, and a lambda's parameter never does. A value that certainly has none is a `type-error` where it goes into a typed variable, field, parameter or return value:

```typescript
let plain = { a: 1 };
this.scores = plain; // error: `plain` is an untyped dictionary
this.scores = { a: 1 }; // fine: the literal gets the types of its place
this.score_changed.emit({ a: 1 }); // fine, too: Dictionary({"a": 1}, TYPE_STRING, …)
this.scores.assign(plain); // fine: `assign` converts
```

A `Record<K, V>` counts as untyped. `TSOnly<Dictionary<K, V>>` on a declaration keeps it untyped in GDScript, and `as any` turns the check off.

## Restrictions — unsupported TypeScript features

The converter rejects TS features that have no faithful GDScript equivalent. Each appears as a converter error (TS → GD) and a squiggle [in your editor](/typescript-to-gdscript/guide/editor-setup/).

### Syntax-level restrictions (errors)

| TS feature                                                                                                        | Why it's rejected                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Destructuring** — `let [a, b] = ...` / `[a, b] = arr` / `({a} = obj)` / `f({ a }: T)` / `for (let [a] of list)` | GDScript has no destructuring. Assign each binding manually.                                                                                                                             |
| **An array, dictionary or value type as a condition** — `if (list)`, `!offset`, `stats ? a : b`                   | Always true in TypeScript, false when empty or zero in GDScript. Write `!list.is_empty()` or `offset !== Vector2.ZERO`. Fine when the type has `\| null`. See [Conditions](#conditions). |
| **`=== null` / `!== null`** on a value that may be `undefined`                                                    | `undefined` and `null` are the same `null` in GDScript, so it would be true for an unset `x?: T`. Write `== null` / `!= null`.                                                           |
| **`delete`** of anything but a dictionary's key                                                                   | An object keeps its fields in Godot, and an array its length. Assign `null`, or use `remove_at`.                                                                                         |
| **Parameter properties** — `constructor(public x: int)`                                                           | GDScript has no parameter properties. Declare `x` as a class field and assign it in the constructor (`this.x = x;`).                                                                     |
| **`for...in`**                                                                                                    | GDScript `for in` always iterates **values** (TS `for...of` semantics). Use `for...of` to avoid confusion.                                                                               |
| **`for (x of list)`** with an existing variable                                                                   | GDScript's `for` always makes a new variable. Declare it: `for (let x of list)`.                                                                                                         |
| **Generators** — `*items() {}`, `yield`                                                                           | GDScript has none, and dropping the `*` would leave an ordinary function. Return an array, or use a signal or a coroutine.                                                               |
| **Static blocks** — `static { ... }`                                                                              | GDScript has `static func _static_init()` for this. Write a `static _static_init()` method.                                                                                              |
| **Accessor with a computed or quoted name** — `get 'x'()`                                                         | The accessor becomes a `var`, which needs a plain name.                                                                                                                                  |
| **Labels** — `outer:` and `break`/`continue` naming one                                                           | GDScript has no labels, and a labelled jump emitted bare would bind to the nearest loop instead. Use an early `return`, or a flag the loop condition checks.                             |
| **Spread** — `f(...args)` / `[...arr]` / `{ ...obj }`                                                             | Variadic call sites can't be desugared to GDScript. Function declarations may use `...rest` (rest parameters).                                                                           |
| **Methods and accessors in an object literal** — `{ m() {} }` / `{ get g() {} }`                                  | A dictionary only holds `key: value` entries. Store a function as `{ m: () => 1 }`.                                                                                                      |
| **`using`** / **`await using`**                                                                                   | Nothing disposes of a value when a GDScript block ends. Use `const`, and free or close the value yourself.                                                                               |
| **`this` in a `static` member** that a subclass gives another meaning                                             | A `static func` can't know the subclass it was called on. Write the class name. See [`this` / `self`](#this--self).                                                                      |
| **Overriding a property or accessor**, and `abstract` ones                                                        | GDScript only overrides functions. See [Getters and setters](/typescript-to-gdscript/reference/gd-helpers/#getters-and-setters).                                                         |
| **`case this.x`** with a local named `x`                                                                          | A pattern can't say `self.x`, and `x` is the local. Rename the local.                                                                                                                    |
| **`\0` in a string**                                                                                              | A GDScript string can't hold a NUL character. Use a `PackedByteArray`.                                                                                                                   |
| **`var` keyword** — function-scoped `var x`                                                                       | Warning (not error). Use `let` or `const`. GD `var` ≈ TS `let`.                                                                                                                          |
| **File-scope `const`/`let`/`var`** (no `declare`)                                                                 | Next to an `export class`. Put them in the class or its namespace, or in a [plain module](#plain-modules).                                                                               |
| **Multiple `export class` per file**                                                                              | Each `.gd` is one class. Split additional classes into separate files, or use inner classes via namespace merging.                                                                       |
| **Code in a file without `export class`**                                                                         | Nothing in it becomes the script, so the code would be dropped, unless the file is a [plain module](#plain-modules). Otherwise it may hold only imports, types and `declare`.            |
| **Missing `extends` clause**                                                                                      | GDScript defaults to `RefCounted` — declare the base explicitly (`RefCounted`, `Node`, `Resource`, ...).                                                                                 |
| **`extends Object`**                                                                                              | TypeScript's `Object` is its own name; the typings call Godot's class `GodotObject`. Write `extends GodotObject` — it goes out as `extends Object`.                                      |
| **`import Foo from '...'`** (default import)                                                                      | GDScript has no default-export concept.                                                                                                                                                  |
| **`import * as ns from '...'`** (namespace)                                                                       | Same reason. Works for a [plain module](#plain-modules).                                                                                                                                 |
| **A change to a copy** — `this.get_pos().x = 5`, `let p = this.position; p.x = 1;` with `p` never read            | GDScript copies value types, so nothing keeps the change. Change a variable and assign it back.                                                                                          |
| **A result that nothing uses** — `v.normalized();`, `s.to_upper();`                                               | The method returns a new value and leaves the old one as it is. Assign the result.                                                                                                       |
| **A method without `()`** — `s.length`, `` `${list.size}` ``                                                      | It is the method itself, a `Callable`. Write `s.length()`.                                                                                                                               |
| **JavaScript's meaning of a shared name** — `list.find(callback)`, `s.split()`, `const b = a.sort()`              | The name means Godot's method. See [Names JavaScript has, too](/typescript-to-gdscript/reference/javascript-names/).                                                                     |
| **Using a variable after `free()`**                                                                               | The object is gone, and a released game crashes.                                                                                                                                         |
| **A sign in front of a text or a boolean** — `+text`, `-flag`                                                     | GDScript has no such operator, and the function ends there. Write `float(text)` or `int(flag)`.                                                                                          |
| **A callback that changes the list it runs over** — `list.map((x) => { list.append(x); … })`                      | It can crash Godot. Change the list afterwards.                                                                                                                                          |
| **Namespace member without `export`**                                                                             | The paired class can only see `export`ed members from the namespace.                                                                                                                     |
| **Field name conflicts with a file-scope declaration**                                                            | The emitted `preload` const would shadow the field — name them differently.                                                                                                              |
| **`this` in a `function`** — `{ n: 1, get: function () { return this.n } }`                                       | A lambda has the `self` of the class around it, not the object it is called on. Use an arrow function, and the variable for the object.                                                  |
| **A `map`, `filter` or `reduce` callback that changes its array**                                                 | Godot leaves holes or crashes. Use a `for...of` loop over `list.duplicate()`.                                                                                                            |

### Type-system restrictions

| Pattern                                                                                                           | Rejected because                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`undefined` type or value** — `x: undefined`, `let x = undefined`                                               | GDScript has only `null`. Use `null` everywhere.                                                                                                 |
| **An argument that may be `undefined`** — `print(this.target)` with `target?: Node2D`                             | A parameter default would apply in TypeScript, GDScript passes `null`. Narrow it first, or pass `gd.orNull(x)` where the parameter takes `null`. |
| **A callback that takes fewer arguments than it is called with** — `signal.connect(() => …)` on a `Signal<[int]>` | GDScript fails such a call at runtime, where TypeScript ignores the extra argument. Use `(_x) => …`, or drop it: `(() => …).unbind(1)`.          |
| **String-valued enum members** — `enum E { A = "alpha" }`                                                         | GDScript enums are integers.                                                                                                                     |
| **Explicit `Promise<T>` annotation outside an `async` return**                                                    | GDScript has no `Promise` runtime — the type can only describe an `async` method's return.                                                       |
| **A list of promises** — `list.map(async (x) => …)` used as a value, `await job` of a variable                    | An `await` on a coroutine that has ended waits forever. Await the call where you make it.                                                        |
| **Promise value used without `await`**                                                                            | Storing or passing a coroutine result as a value has no GDScript equivalent.                                                                     |
| **`Promise.then` / `.catch` / `.finally`**                                                                        | No GDScript equivalent. Use `await`; GDScript has no exceptions either, so return an error value and check it.                                   |
| **An engine value where an object type is expected** — a `Vector2` for `{ x: float; y: float }`                   | An object type is a `Dictionary`, and a `Vector2` or an `Array` has no `.get("x")`. Pass `{ x: v.x, y: v.y }`, or type it as `Vector2`.          |
| **Mixing number and string keys** — `d[i]` on a `Record<string, V>`                                               | `1` and `'1'` are different keys in GDScript. See [Dictionary keys](#dictionary-keys).                                                           |

### Warnings

These convert, and are most likely not what you mean:

- **A callback name with other capitals or underscores**, such as `_Ready` or `_enterTree`: Godot never calls it.
- **`assert(...)` that does something**, such as `assert(this.load())`: a released game leaves out the whole line. Do it before, and assert the result.
- **`v.x === 0.7`** on a part of a vector or a color: it has 32 bits, so it is never equal. Use `is_equal_approx`.
- **`if (list.find(x))`**: `find` gives an index, and `-1` counts as true.
- **JavaScript's methods on a value typed `any`**, such as `x.push(1)` or `x.length`: they don't exist in Godot, and a released game goes on without a word.

### `in` operator

`in` is allowed on a dictionary (an object literal, an object type, `Dictionary`): it checks for a key in TypeScript and in GDScript alike. Everywhere else it is flagged:

- **Arrays** (`Array<T>`, `T[]`, tuples) — a converter **error**. TypeScript's `in` checks for an index or a property, GDScript's checks for an element, so the same line would silently mean something else. Use `.has(value)` to check for an element.
- **Value types** like `Vector2`, `Color`, `Transform2D` — components are accessed by name (`.x`, `.r`).
- **`Packed*Array` types** (e.g. `PackedColorArray`, `PackedByteArray`) — use `.has(value)` instead.

The language server shows these in your editor; Godot rejects the value-type and `Packed*Array` cases too.

### `gd.dict([...])` constraints

Use `gd.dict()` when you need a Dictionary with non-string keys (variables, computed values). See [`gd.dict`](/typescript-to-gdscript/reference/gd-helpers/#typed-dictionary-literals-gddict). Restrictions:

- Must take **exactly one** argument.
- The argument must be an array literal (`gd.dict([...])`).
- Each entry must be a 2-tuple `[key, value]`.
- Keys may be names, string or number literals, or member access — **not** other expressions (`key + 1`, `-1`, function calls). Compute the key into a variable first.

### `gd.getset({...})` constraints

- Must include **both** `get` and `set` keys (set either to `null` to fall back to GDScript's default backing-field accessor). At least one must be non-null.
- **Cannot mix** inline arrow-function bodies with the function-reference form (`get: this.get_x`) in a single call. GDScript itself rejects mixing `get:` bodies with `get = fn_name`.
- A `value:` default works with both forms. The setter does not run for it.

Full helper reference: [`gd` namespace](/typescript-to-gdscript/reference/gd-helpers/#getters-and-setters).
