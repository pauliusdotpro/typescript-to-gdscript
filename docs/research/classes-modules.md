# Classes and modules: what TypeScript is unsupported, and how to add it

Area `classes-modules`. Tested against REPO commit 52460e2, Godot 4.8-stable, Node 24 and Bun 1.5.
"Tested yes" means the proposed GDScript ran in Godot and gave the same JSON as the TypeScript in Bun.
No converter prototype was built: the `.gd` in the proofs is hand-written in the form the converter would emit.
Everything can be rerun, see [Files](#files).

## Summary

Effort: S under a day, M days, L weeks. "Today": **silent** = wrong result without an error, TS / CONV / GD = who reports the error, ok = works.

### A. Wrong or broken today, fix first

| #   | Feature                                                                               | Today                                            | Verdict                     | Effort | Tested         |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------- | ------ | -------------- |
| A1  | Child field initializers run before the parent's constructor                          | **silent**                                       | do it                       | M      | yes            |
| A2  | `_Anon.staticMethod()` in an instance method runs a subclass's static                 | **silent**                                       | do it                       | S      | yes            |
| A3  | Static field written through a subclass (`Child.n = 5`, inherited `this.n += 1`)      | **silent**                                       | make it an error            | S      | divergence yes |
| A4  | `export default <expr>` is dropped; `import { default as x }` gives the script object | **silent** (or a confusing GD error)             | do it, with default imports | S      | yes            |
| A5  | `toString()` on a class is not used by `str()` / templates                            | **silent**                                       | do it: `_to_string`         | S      | yes            |
| A6  | Explicit `this` parameter `f(this: T, a = 1)` goes out as a real parameter            | **silent** with optional arguments, otherwise GD | do it: drop it              | S      | divergence yes |
| A7  | Optional method `cb?(): void` becomes an empty function, so it is never `null`        | **silent**                                       | do it: `var cb = null`      | S      | yes            |
| A8  | Parent and child class import the same module or `_Class`                             | GD "member `_Mu` already exists in parent class" | do it                       | S      | yes            |
| A9  | `super()` under an engine class (standard TS requires it)                             | GD                                               | do it: leave it out         | S      | yes            |
| A10 | `declare x: T` in a class (narrowing an inherited field)                              | GD                                               | do it: erase it             | S      | erasure only   |
| A11 | Arrow-function field in a `RefCounted` class leaks the object                         | **silent** leak                                  | warn, or emit a method      | S      | yes            |

### B. Missing features

| #   | Feature                                                                                                    | Today                                                       | Verdict                                                        | Effort          | Tested        |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- | --------------- | ------------- |
| B1  | `x instanceof C` with `C` a variable or parameter (generics)                                               | GD                                                          | do it: `is_instance_of(x, C)`                                  | S               | yes           |
| B2  | Parameter properties                                                                                       | CONV                                                        | do it                                                          | S               | yes           |
| B3  | String and mixed enums                                                                                     | CONV                                                        | do it: constant dictionary                                     | S-M             | yes           |
| B4  | Reverse enum mapping `Dir[d]`                                                                              | GD                                                          | do it: `Dir.find_key(d)`                                       | S               | yes           |
| B5  | `#private`                                                                                                 | CONV only for `#x in o`, else GD                            | do it                                                          | S-M             | yes           |
| B6  | Top-level `const` / `let` / `function` / `enum` beside a class                                             | CONV                                                        | do it                                                          | M               | yes           |
| B7  | Top-level statements                                                                                       | CONV                                                        | do it: `_static_init`                                          | S after B6      | yes           |
| B8  | Non-exported extra classes, classes in a module, local classes                                             | CONV                                                        | do it: inner classes                                           | M with B6       | yes           |
| B9  | Several exported classes per file                                                                          | CONV                                                        | do it as inner classes, with a warning for nodes and resources | M               | yes           |
| B10 | Class without `extends`                                                                                    | CONV type-error, `.gd` is right                             | do it: accept, write `extends RefCounted`                      | S               | yes           |
| B11 | Default import / export, `export { Foo }`, `import * as ns` of a class file                                | CONV                                                        | do it                                                          | S-M             | yes           |
| B12 | Re-exports, barrels, circular imports                                                                      | ok                                                          | one bug: `extends ns.Foo` (GD)                                 | S               | yes           |
| B13 | `await import('./x')`                                                                                      | CONV                                                        | opt-in: `load()`                                               | S               | yes           |
| B14 | `namespace` with functions and variables                                                                   | CONV                                                        | do it: inner class of statics                                  | S-M             | yes           |
| B15 | Overriding a plain field with a new default                                                                | GD                                                          | do it, but an error for `@export`                              | M (with A1)     | yes           |
| B16 | Overriding accessors, `abstract` properties, `super.prop`                                                  | CONV / TS / GD                                              | do it                                                          | M               | yes           |
| B17 | Overriding a method with fewer parameters or narrower types                                                | GD                                                          | do it: pad the signature                                       | S-M             | yes           |
| B18 | `this` / `new this()` in a static with subclasses                                                          | CONV                                                        | later, low value                                               | M               | yes           |
| B19 | Class expressions                                                                                          | CONV                                                        | hoist if nothing is captured, else impossible                  | S after B8      | yes           |
| B20 | Mixins                                                                                                     | CONV + GD                                                   | opt-in, later: one class per use                               | L               | yes           |
| B21 | Own decorators                                                                                             | GD "Unrecognized annotation"                                | not worth it; give a CONV error                                | S for the error | yes, partly   |
| B22 | Index signature on a class                                                                                 | ok for real fields, else runtime error                      | not worth it: use a `Dictionary` field                         | -               | yes           |
| B23 | Symbols                                                                                                    | TS / GD                                                     | not worth it, except `Symbol.iterator` with generators         | -               | `_iter_*` yes |
| B24 | Overloads, type guards, `asserts`, generics, getters on interfaces, `this` types, `const enum`, `accessor` | ok                                                          | nothing to do                                                  | -               | yes           |
| B25 | `instanceof` with an interface                                                                             | TS                                                          | impossible, as in TypeScript                                   | -               | -             |
| B26 | Declaration merging                                                                                        | class + interface ok, enum + enum GD, enum + namespace CONV | merge enums; rest with B14                                     | S               | no            |
| B27 | Renamed type import (`import type { Foo as Bar }`)                                                         | GD "Could not find type Bar"                                | do it: use the real name                                       | S               | no            |
| B28 | Enum values from an imported constant, `0o17`, `E.A + 5`                                                   | GD                                                          | do it: write the computed value                                | S               | no            |

### Order by value for effort

1. **The small fixes, roughly a week together:** A8, A9, A2, A3, A4, A5, A6, A7, A10, B1, B2, B4, B10, B27, B28.
   A8 and A9 hit ordinary code: any class hierarchy that shares a helper module, and any constructor written the standard way.
2. **A1**, together with **B15**, because both need the same generated `_init`. A1 is the worst silent bug found here.
3. **B3** string enums, **B5** `#private`, **B11** default imports, **B17** method signatures.
4. **B6 + B7 + B8 + B14** as one piece of work: "everything at the top level of a file becomes a member of its script". This removes most of the `namespace Player { ... }` ceremony.
5. **B16** accessors and abstract properties. **B9** several exported classes.
6. On demand: B13, B18, B19, B20.

## Engine facts these designs rest on

All verified in 4.8 (`gd1` to `gd4`):

- All field initializers of the whole chain run first, then the `_init` bodies. JavaScript runs parent fields, parent constructor, child fields, child constructor.
- A child can't redeclare a parent's `var`, `static var` or `const`: "already exists in parent class". It may redeclare an **inner class** or a `static func`.
- A **static function called by its bare name or through `self` dispatches to the subclass** (`H9B.new().callit()` gave `"B"`). `ClassName.f()` doesn't.
- An underscore-named method is overridden like any other. Nothing is private.
- An inner class sees the constants, enums and classes of its outer script by bare name, but **not its functions or `static var`s**. Those need the script's name or `const X = preload("res://own/path.gd")`; a script may preload itself.
- `super` works only in front of a call, also inside a lambda and after an `await`. There is no spread, so `func _init(...args)` can't forward to `super`.
- `extends "res://file.gd".Inner` works, also for a script attached to a node.
- `const K = {A = "a"}` is a constant expression: `K.A` works in `const`, `match`, defaults, dictionary keys and `@export` defaults. It is read-only and can't be used as a type.
- `is_instance_of(x, C)` takes script, inner and engine classes, and gives `false` for `null` and numbers.
- An inner class saves badly. A `Resource` of one lost its type when reloaded from `.tres`, and a node of one couldn't be loaded from a saved `.tscn`. In memory (`new()`, `add_child`, `PackedScene.pack`) it is fine.
- There are no traits. Both PRs, [#97657](https://github.com/godotengine/godot/pull/97657) and [#107608](https://github.com/godotengine/godot/pull/107608), were closed unmerged, and `trait` is a parse error in 4.8.

Speed on this PC, ns per loop iteration, the empty loop costs 11: enum value 12, constant dictionary value 13, `is` 38, `is_instance_of` 45, `find_key` 40, inline getter 85, getter function 85. None of the lowerings costs anything noticeable.

---

# A. Wrong or broken today

## A1. Order of field initializers and constructors

**Today: silent.** `today2/t_ctororder`, `t_ctornone`:

```ts
export class A extends RefCounted {
  base: int = 1;
  constructor() {
    this.base = 10;
    this.setup();
  }
  setup() {}
}
export class B extends A {
  n: int = 0;
  twice: int = this.base * 2;
  setup() {
    this.n = 7;
  }
}
// new B(): JavaScript n = 0, twice = 20      Godot n = 7, twice = 2
```

Two failures: an initializer reads what the parent's constructor sets (`twice`), and an initializer should overwrite what the constructor stored through an overridden method (`n`). The caveats page mentions only a missing `super()`.

**Lowering.** Move such an initializer behind `super(...)`. TypeScriptToLua does the same for every class: it generates a constructor that calls the parent's and then sets the fields ([source](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/transformation/visitors/class/index.ts)).

```gdscript
class_name B
extends A

var n: int
var twice: int

func _init():
	super()
	self.n = 0
	self.twice = self.base * 2
```

**When.** Only if a script class above has a constructor, so most scripts keep their shape:

- an initializer that is not a constant is moved;
- a constant is moved only if a constructor above lets `this` escape (calls a method on it, passes it on, assigns through an accessor);
- `@onready` stays. `@export` must stay, since the inspector reads the default from the declaration; report an `@export` whose initializer would have to move.

**A class without its own constructor** gets a generated `_init` with the parent's parameters: `func _init(n = 1): super(n)`. Defaults that are constants are copied; any other default is an error asking for an explicit constructor.

**Left over.** Code before `super()` runs after the parent's field initializers in Godot, and before them in JavaScript. That shows only if those initializers have side effects. `prop/p05_order` differs in exactly that log line; all values agree. Document it. A parent constructor also sees `0` / `null` in the child's fields where JavaScript has `undefined`.

**Where.** `class-members.ts` (`visitPropertyDeclaration`, `visitConstructor`), `class-body.ts` (synthesize the constructor), and a new `field-order.ts` for the analysis. Source maps: a moved line maps to its field. The output depends on parent files, which the whole-program cache key covers, but constructor bodies must stay in that key (they do today).

**Risk.** Medium: it changes existing output. A project that relies on Godot's order changes behaviour, so it needs a changelog entry.

## A2. Static calls in an anonymous class

**Today: silent.** `today3/t_anonstatic`:

```ts
export class _Base extends RefCounted {
  static tag(): string {
    return 'A';
  }
  m(): string {
    return _Base.tag();
  }
}
export class _Child extends _Base {
  static tag(): string {
    return 'B';
  }
} // in its own file
// new _Child().m(): JavaScript 'A', Godot 'B', since `_Base.tag()` goes out as `self.tag()`
```

**Lowering.** Give the script a constant for itself: `const _Base = preload("res://scripts/base.gd")`, then `_Base.tag()`. Run in `gd4/d02`. It also makes the two "unsupported" cases in `own-class-ref.ts` expressible: a static `this` as a value, and an inner class reaching the outer script. Emit it only when needed. Where: `own-class-ref.ts`, `class-body.ts`.

## A3. Static fields through a subclass

**Today: silent.** `today2/t_staticinherit`, `today3/t_statwrite`:

```ts
StatB.count = 5;
StatA.count; // JavaScript 0 (StatB got its own), Godot 5 (one shared variable)
```

GDScript has one variable for the hierarchy, and a subclass can't declare its own. There is no direct mapping, so make a **write** an error: "`count` belongs to `StatA`; write `StatA.count`". The same for `this.count += 1` in a static member when a subclass exists; `static-this.ts` already has the subclass index but only looks for redeclared members. Reads are the same in both languages until someone writes.

## A4. Default exports are dropped

**Today: silent.** `isErasedFileStatement` treats `export default expr` as erased. `today2/t_defimportconst`:

```ts
export const zz = 1;
export default 4; // the .gd holds only zz
import { default as cfg } from './m';
cfg; // JavaScript 4, Godot the GDScript object
```

Lowering in B11. At the very least, reject the statement.

## A5. `toString()`

**Today: silent.** `today3/t_tostring`: `` `${t}` `` gives `<RefCounted#-922...>` where JavaScript gives `custom`. Emit a class method `toString()` without parameters as `func _to_string() -> String`, and calls of it likewise (`gd3/c03`). S. If renaming goes too far, make it an error naming `_to_string`.

## A6. `this` parameter

**Today: silent with optional arguments.** `today5/t_optthis`:

```ts
export function mk(this: any, s: string = 'x') {
  return s;
}
mk('q'); // JavaScript 'q', Godot 'x': 'q' lands in a real parameter named `this`
```

`this` parameters are types. Skip them in `emitParameters` and in the arity counts of `callback-arity.ts`. S.

## A7. Optional methods

**Today: silent.** `cb?(): void` in a class emits `func cb() -> void: pass`, so `this.cb != null` is `true` (`today4/t_optm`). Emit `var cb = null` (`gd4/d06`). A child that implements it as a method then clashes with the variable, so report that case. S.

## A8. The same import in parent and child

**Today: Godot refuses correct code.** `today5/t_samemod`, `t_samehud`: a class and its parent both `import { half } from './mu'`. Both files get `const _Mu = preload(...)`, and Godot says "The member `_Mu` already exists in parent class PaA".

**Lowering.** Leave the constant out if a script ancestor already has the same name for the same path; the inherited one works (`gd4/d03`). If the paths differ, number the name, as `module-imports.ts` does for names taken in the file. Where: the `taken` check there and `processImports`; both need the constants of the ancestors. For aliased class imports (`import { Foo as Bar }`) the same applies. S.

## A9. `super()` under an engine class

**Today: Godot error** "Cannot call the parent class' virtual function `_init()`". Every TypeScript user, linter and code generator writes that `super()`, and standard TypeScript demands it. Leave it out when no script ancestor defines a constructor **and** the chain ends in the engine. Keep it when an ancestor comes from a hand-written `.gd` declared in a `.d.ts`. This bends "emitted as written", but dropping a call that has nothing to run can't change meaning. If its arguments are not constants, keep the error. S, in the `super` call path of `calls.ts`.

## A10. `declare` fields

`declare target: Sprite2D` is TypeScript's way to narrow an inherited field. It goes out as a second `var`, which Godot refuses (`today3/t_declare`). Skip members with `declare`. S.

## A11. Arrow-function fields leak

`cb = () => this.n` in a `RefCounted` class makes the object keep itself alive: the lambda holds `self`. `weakref` still finds it after the last reference is gone, while a method reference does not leak (`gd3/c05`, `today3/t_leak`). JavaScript collects the cycle.

If the field is never reassigned, emit `var cb = _cb` plus `func _cb()`. Otherwise warn. Nodes are unaffected, since they are freed by hand. Belongs together with the closures area.

---

# B. Missing features

## B1. `instanceof` with a class held in a variable

**Today:** Godot error "Local parameter C cannot be used as a type". This blocks object pools, component lookups and the like:

```ts
function find<T>(list: any[], C: new () => T): T | null {
  for (const x of list) if (x instanceof C) return x as T;
  return null;
}
```

```gdscript
	if is_instance_of(x, C):
```

Use `is` when the right side resolves to a class declaration (import aliases included) and `is_instance_of` otherwise. Where: `binary-expression.ts:156`, one branch. The same for `gd.is` and an error for `gd.as` with a variable. `new C()`, `new this.C()` and `new list[0]()` already work, for engine classes too. Proof: `prop/p10_generic`, `gd2/b18`. S.

## B2. Parameter properties

```ts
constructor(public x: int, private readonly y: int = 2, plain: int = 3) { super(); ... }
```

```gdscript
var x: int
var y: int

func _init(x: int, y: int = 2, plain: int = 3):
	self.x = x
	self.y = y
```

The assignments go directly behind `super(...)`, before the rest of the body. The `var`s go in front of the constructor, with the annotations of the parameter. Field initializers that read `this.x` are TypeScript error TS2729 with the project's settings, so no silent case is left. Where: `visitConstructor`, `emitClassMembers`, and the field-conflict check, which must see these names. Proof: `prop/p04_parprop`. S.

## B3. String and mixed enums

```ts
export enum Kind { SWORD = 'sword', BOW = 'bow' }
@exports kind: Kind = Kind.SWORD;
```

```gdscript
const Kind = { SWORD = "sword", BOW = "bow" }

@export_enum("sword", "bow") var kind: String = Kind.SWORD
```

- **Why a dictionary** and not an inner class with constants: both are constant expressions, but only the dictionary has `values()` and `keys()`. A member called `size` or `keys` still wins over the method (`gd3/c02`).
- **As a type** a string enum is `String`; a mixed enum is untyped. `match`, dictionary keys, defaults and `===` need nothing extra.
- **Exports.** `@exports` on a field of that type becomes `@export_enum(...)`, which gives a drop-down in the inspector.
- **Where.** `emitFileScopeEnum` in `file-scope.ts`; `literalBaseGdType` in `common/index.ts`, which excludes string enums on purpose; `classifyTypeReferenceName`, which now answers with the enum's name; `annotations.ts`; `nullableGdType`; `script-scan.ts`, whose `EnumMemberInfo.value` is a number.
- **Risk.** An annotation path that is missed emits the enum name as a type; Godot rejects that, so it is loud.
- **Migration.** GDScript to TypeScript is unchanged: such a dictionary comes back as a `const` object.

Proof: `prop/p01_strenum`, `gd1/a01`, `gd2/b21`. Godot has an open request for the same thing, [proposal #12954](https://github.com/godotengine/godot-proposals/issues/12954). S-M.

## B4. Reverse enum mapping

`Dir[d]` becomes `Dir.find_key(d)`, when the object is an enum and the key is not a string. A missing value gives `null`. Two details:

- `find_key(5.0)` finds nothing, so a `float` key needs `int(...)` around it;
- with duplicate values JavaScript gives the last name and `find_key` the first. Report enums with duplicates that are read this way.

Today Godot rejects it at parse time, or at runtime if the key is `any` (`today2/t_enumrev2`). An engine enum can't be read like this and stays an error. Where: the element access branch in `expressions.ts`. roblox-ts builds an inverse table for this; `find_key` is simpler. Proof: `prop/p02_revenum`. S.

## B5. `#private`

**Today.** The names go out verbatim. `var #secret` is a comment for GDScript, so Godot reports "Expected identifier" with no hint at the cause. No case was found that Godot accepts.

```ts
#secret = 1; #bump() { this.#secret += 1; }  has(o: any) { return #secret in o; }
```

```gdscript
var _secret = 1
func _bump():
	self._secret += 1
func has(o):
	return is_instance_of(o, Main)
```

**The trap is the name.** Parent and child may both have `#bump` in TypeScript. With `_bump` for both, the child's would silently override the parent's (`gd1/a17`). So:

- `_name` if no own or inherited member has it;
- `_ClassName_name` otherwise, decided in the child;
- an ordinary member `_bump` in the child that meets the parent's `#bump` is an error, since it can't be renamed.

Where: one `privateName()` helper used by `class-members.ts`, `property-access.ts`, `calls.ts` and `expressions.ts` (`#x in o`). Every `name.getText()` in those files must go through it; that is the risk. Proof: `prop/p03_private`.

roblox-ts rejects `#private` ([diagnostics](https://github.com/roblox-ts/roblox-ts/blob/master/src/Shared/diagnostics.ts)); in TypeScriptToLua it is an open issue ([#925](https://github.com/TypeScriptToLua/TypeScriptToLua/issues/925)). S-M.

## B6, B7. Code beside a class

```ts
const SPEED = 5;
let counter = 0;
function register(k: string) {
  counter++;
}
register('a');
const after = counter * 10;
export class Main extends Node {
  counter = 100;
  m() {
    counter += this.counter;
  }
}
```

```gdscript
class_name Main
extends Node

const SPEED = 5
static var counter_ = 0
static func register(k: String):
	Main.counter_ += 1
static var after

static func _static_init():
	Main.register("a")
	Main.after = Main.counter_ * 10
```

This is what plain modules already do, applied to a file with a class. Rules:

- **Qualify** variables and functions with the class name (an anonymous class uses the constant of A2). Bare names would dispatch to a subclass's function of the same name, silently, and don't work in inner classes. Constants can stay bare.
- **Collisions.** The members share one scope with the class, its ancestors and the engine base: `const position = 4` on a `Node2D` is refused. TypeScript keeps them apart, so rename the top-level one (`counter_`). This matters for the common `const SPEED` in both a parent's and a child's file, where Godot otherwise refuses the child.
- **Exports.** Importers reach them through the script, `Main.SPEED`; `module-imports.ts` does that for modules already.
- **Statements** go into `_static_init`. As soon as one exists, every non-constant initializer after the first statement moves there as well, to keep the order. Static initializers run first and `_static_init` after them.
- **When it runs.** On first load of the script, not at program start, and in the editor only for `@tool` scripts. A file nobody loads never runs. A bare `import './x'` emits nothing today; it would need a `preload`.
- `await` at the top level stays an error.

Where: `transformer.ts` (`visitSourceFile`), `modules.ts` (`hasOnlyMembers`, `moduleDeclaration` must accept class files), `file-scope.ts` (`collectLiftedNames`). Files near 500 lines need a split. Proof: `prop/p09_toplevel`. M. Module initialization across files, cycles included, already matches JavaScript in the cases tried (`t_modorder`, `t_modorder2`, `t_cycmod`).

## B8, B9. Several classes per file

**Not exported** (also in a module, or inside a function): an inner class. A class in a function is hoisted under a made-up name if it uses no local of that function; otherwise it is an error, since GDScript can't create a class at runtime.

**Exported.** The script class is the one named like the file, else the `default` one, else the only one; if that is unclear, report it. The others become inner classes. Importers get `const B2 = preload("res://multi.gd").B2`, which also works as a type, in both directions of a cycle and as a base class (`gd1/a20`, `gd2/b13*`).

**Limits of an inner class**, to be reported as a warning when an exported one extends `Node` or `Resource`:

- it can't be attached to a node in the editor and has no `class_name`;
- saved to disk it loses its type (`gd2/b14`).

Writing each class to its own `.gd` avoids that, but breaks the rule "one `.ts`, one `.gd`" on which the manifest, renames, scene updates, source maps and `res://` paths are built. That is L. Don't start with it.

An inner class needs qualified access to the script's functions and variables, see B6. M together with B6. Proof: `prop/p12_ns`, `gd1/a20`, `gd1/a07`.

## B10. A class without `extends`

The output is already right; only the type-error stands in the way. Write `extends RefCounted` explicitly and drop the error. In exchange document two things: cycles between such objects leak in Godot, and TypeScript doesn't know the `RefCounted` methods on them. S. `gd1/a30`.

## B11, B12, B13. Imports and exports

| TypeScript                                           | GDScript                                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `export default class Foo` + `import Foo from`       | as a named import: nothing                                                             |
| the same + `import Bar from`                         | `const Bar = preload("res://foo.gd")` (already works as `{ default as Bar }`)          |
| `export default class extends Node {}`               | an anonymous script (already works)                                                    |
| `export default function f`                          | `static func f`, resolved by declaration (already works)                               |
| `export default <expr>`                              | `const` or `static var _default = <expr>`, importers use `_Mod._default`               |
| `class Foo {}  export { Foo }`, `export default Foo` | as `export class Foo`                                                                  |
| `import * as NS from './foo'`, `new NS.Foo()`        | `Foo.new()`; already works through a barrel, only the check in `imports.ts` forbids it |
| `class A extends NS.Foo`                             | today `extends NS.Foo`, which Godot rejects; `gdHeritageText` must resolve it          |
| `await import('./foo')`                              | `load("res://foo.gd")`, literal paths only                                             |

Barrels, `export * as`, renames and circular imports of named classes, anonymous classes and modules all work today (`usebarrel*`, `t_cycanon`, `t_cycmod`, `t_exportas`).

**Dynamic import** as `load()` blocks, so nothing is gained over a normal import except laziness. Loading in the background needs `ResourceLoader.load_threaded_request` and polling (`gd2/b28`); a `gd` helper is a better place for that. Opt-in.

Where: `imports.ts`, `erased-statements.ts`, `transformer.ts`, `modules.ts`. Proof: `prop/p13_modules`. S-M.

## B14. Namespaces with code

`namespace Utils { export function inc() {} }` becomes `class Utils:` with static members, nested ones too. Next to a class or enum of the same name, functions become static members of that class; for an enum it stays an error. Unqualified references to a variable or function of the namespace from a nested class need the qualified name. Where: `file-scope.ts`. Proof: `prop/p12_ns`. S-M.

## B15. A child gives a field a new default

```ts
class Boss extends Enemy {
  hp = 100;
} // Enemy has hp = 1
```

```gdscript
func _init():
	super()
	self.hp = 100
```

The same mechanism as A1, with the `var` left out. The parent's constructor still sees `1`, as in JavaScript (`prop/p06_overprop`). A child type that differs in the GDScript annotation is an error.

**Exported fields are a trap** and must be an error:

- the inspector shows the parent's default, `1`;
- if the user sets the field to `1` on purpose, Godot doesn't save it, because it equals that default, and the game runs with `100` (`gd3/c01`);
- any other inspector value works (`gd2/b02`).

Godot's own request for this is [#338](https://github.com/godotengine/godot-proposals/issues/338) / [#10060](https://github.com/godotengine/godot-proposals/issues/10060); PR [#93787](https://github.com/godotengine/godot/pull/93787) was closed unmerged. See also [godot#98342](https://github.com/godotengine/godot/issues/98342).

## B16. Accessors, abstract properties, `super.prop`

GDScript calls a named getter virtually, so the converter can write by itself what its error message recommends today:

```ts
abstract class S extends RefCounted {
  abstract get kind(): string;
  get w(): number {
    return this._w;
  }
}
class T extends S {
  get kind() {
    return 't';
  }
  get w() {
    return super.w * 10;
  }
}
```

```gdscript
var kind: String: get = _get_kind, set = _set_kind
var w: float: get = _get_w, set = _set_w
# T:
func _get_kind() -> String:
	return "t"
func _get_w() -> float:
	return super._get_w() * 10
```

- **When.** Only for a property that some class of the program overrides, or that is abstract. Others keep the inline `get:` / `set(v):`. `static-this.ts` already builds the subclass index.
- **`abstract x: T`** without accessors: a plain `var x: T`, and the child's initializer is a B15 assignment. If some child implements it with a getter, use the function form with a passthrough `_get_x`. `@abstract func _get_x()` also works, but only if every child has a getter.
- **`super.x`** becomes `super._get_x()`, `super.x = v` becomes `super._set_x(v)`. For a plain field TypeScript itself refuses it (TS2855), and so do a getter over a field and a field over a getter (TS2611, TS2610).
- **Names** `_get_x` / `_set_x` can clash with members of the user: number them.
- **Shared packages.** A parent from a prebuilt library has the inline form, so overriding it must stay an error there.
- **New dependency.** The parent's `.gd` now depends on its subclasses. The whole-program cache key covers that; `watch` must reconvert the parent when a child changes, which today only affects diagnostics. This is the main risk.

Where: `class-members.ts` (`visitAccessorPair`, `reportPropertyOverride`), `accessor-field.ts` (already allows the bare field in functions named by `get =`), `property-access.ts`, `assignment.ts`. Proof: `prop/p07_overacc`, `gd1/a05`, `gd3/c07`. M. An open Godot proposal for abstract variables is [#13218](https://github.com/godotengine/godot-proposals/issues/13218).

## B17. Overriding with another signature

TypeScript lets `m()` override `m(a, b)`, and `m(a: Dog)` override `m(a: Animal)`. Godot rejects both: "The function signature doesn't match the parent" (`today4/ovc`, `bivar2`). Pad and widen in the child:

```gdscript
func m(_a = null, _b = null) -> int:
```

Missing parameters are added as optional, extra ones need a default, and a parameter whose type is narrower than the parent's loses its annotation. A return type may be narrower already. For engine virtuals (`_process()` without `delta`) the registry has the signature. Where: `emitFunction`. Proof: `gd4/d01`. S-M.

## B18. `this` in a static with subclasses

GDScript has no receiver in a static function. It can be passed along:

```gdscript
# A
static func _make_on(cls, s: String):
	cls.n += 1
	return cls.new()
static func make(s: String):
	return _make_on(A, s)
# B, generated although B doesn't mention make
static func make(s: String):
	return A._make_on(B, s)
```

It works (`prop/p08_staticthis`; the counter `n` is one shared variable, see A3), but every subclass gets generated functions. The error of today names a simple way out. Later, if someone asks.

## B19, B20. Class expressions and mixins

A class expression is B8 with a generated name. `const K = class {...}` at the top level becomes `class K`. One that uses a local or a parameter is **impossible**: GDScript has no closures over classes.

Mixins are the exception, because the captured value is the base class and every use is known at compile time:

```ts
class Unit extends Named(Damageable(Node2D)) {}
```

```gdscript
# mixins.gd
class Damageable_Node2D extends Node2D: ...
class Named_Damageable_Node2D extends Damageable_Node2D: ...
# unit.gd
extends "res://mixins.gd".Named_Damageable_Node2D
```

One copy per base class used in the program. It works for scripts on nodes, with exported fields surviving `pack` and `instantiate` (`prop/p11_mixin`, `gd1/a24`), and with signals (`gd4/d05`). Costs: a mixin function may contain only `return class ...`, the mixin's file depends on all its users, types must be erased or substituted per copy, and source maps go from many places to one. L. Composition with nodes is what Godot recommends; do it only on request. Libraries can't export mixins this way.

## B21. Own decorators

A method decorator can be emulated: a static `Callable` holding the decorated function, plus a renamed original (`prop/p14_deco`). That needs a varargs forwarder, loses parameter types, a decorator evaluates at class load, and `this` must be passed as an argument. Hard to read, slow, and easy to get wrong. Field and class decorators have no counterpart at all. **Not worth it.** Do replace Godot's "Unrecognized annotation: @logged" by a converter error, for every decorator that resolves to a function of the user. S.

## B22. Index signatures on classes

Reading a real field by name works (`i['a']`, `this[k]`). An unknown key fails at runtime where TypeScript gives `undefined`. `_get` / `_set` with a dictionary behind them can emulate it (`gd1/a11`), but a missing key still fails unless read with `.get()`. Recommend a `Dictionary` field, and say so in the docs.

## B23. Symbols

GDScript has no symbols, and the typings have no callable `Symbol`. `unique symbol` brands in types are erased and work. The one useful member is `[Symbol.iterator]`, for which GDScript has `_iter_init` / `_iter_next` / `_iter_get` (`gd3/c04`); that belongs to generators in the control-flow area.

## B24. What works today

Checked against Bun: overloads for functions, type guards, `asserts`, `this` types, generic classes and functions, `Ctor` interfaces, `const enum`, `enum` keys and constant expressions, getters on interfaces for dictionaries, methods called through object types, calling a method through `super` in a lambda, static accessors, singletons in a static field, classes in arrays. `accessor x` goes out as a plain `var`, which means the same.

Generics that need a type at runtime can't be written in TypeScript either; passing the class works, with B1 for checks.

## B25. `instanceof` with an interface

A TypeScript error, since interfaces don't exist at runtime. `x.has_method('hit')` in a type guard is the way. GDScript traits would have helped, but were not merged.

## B26, B27, B28. Small ones

- Two `enum E` declarations merge in TypeScript; Godot reports a duplicate. Merge the member lists.
- `import type { Foo as Bar }` leaves `Bar` as an annotation that names nothing. `classifyTypeReferenceName` should answer with the resolved class; `import { Foo as Bar }` with a preload constant is fine.
- Enum initializers go out as source text (`init.getText()`). An imported constant, `0o17` or `E.A + 5` then fails in Godot, and `7 / 2` silently gives `3` instead of `3.5`, `1 << 31` a positive number instead of a negative one (`today2/t_enumarith`). `checker.getConstantValue` gives the TypeScript value: write that when the text is no plain literal or simple expression, and report a fraction.

---

## Effects on the rest of the project

- **GD to TS migration** is not affected by any proposal. The new output comes back as ordinary fields, functions and constants, not as the original syntax.
- **Typings.** `script-scan.ts` reads one script class per file and only numeric enums; B3, B6, B8 and B9 need it extended. `gd` helpers and engine typings stay as they are.
- **Source maps.** Every generated line has an obvious source node: the field, the parameter or the accessor.
- **Docs.** `caveats.md` lacks A1, A3 and A11. `SYNTAX.md` says a missing `super()` is the only constructor trap.

## Not verified

- No proposal was built into the converter, so effort figures are estimates.
- Exported builds and mobile devices: everything ran headless on Windows.
- The inspector itself. The export trap in B15 was shown with `PackedScene.pack` in code.
- `watch` and the language server with B16's dependency of a parent on its children.
- B26, B27 and B28 as lowerings; only the failures were reproduced.

## Files

Under `research/classes-modules/`:

- `today*/cases.txt`: what the converter does now, with `today*.log`.
- `prop/ts` and `prop/gd`: each proposal in TypeScript and in GDScript. `bash tools/prop.sh` compares them: 14 of 15 equal, `p05_order` differs as described in A1.
- `gd1` to `gd4`: single questions about GDScript. `bash tools/rungd.sh <folder>`.
- `bash tools/both.sh <absolute path of today2..5>`: converter output against Bun. `/*super*/` in a source is replaced by `super()` for Bun, because of A9.
