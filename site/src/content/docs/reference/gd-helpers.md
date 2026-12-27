---
title: 'gd Namespace Helpers'
description: 'complete reference for the gd namespace — every helper, its semantics, and its edge cases.'
---

> Brief: complete reference for the `gd` namespace — every helper, its semantics, and its edge cases.

## Signals

```typescript
class Player extends CharacterBody2D {
  health_changed = gd.signal<[from: int, to: int]>(); // named tuple → named args
  mana_changed = gd.signal<[int, int]>(); // unnamed → arg1, arg2
  died = gd.signal(); // no args
}
```

Tuple **element labels** (TypeScript named tuple syntax) become signal argument names in the generated GDScript. Unlabelled tuple elements fall back to `arg1`, `arg2`, …. Always prefer labelled tuples — they give readable signatures in both IDE autocomplete (via TS) and the Godot editor (via GD). Without a type argument the signal has no arguments (`T` defaults to `[]`), so `emit(42)` or a handler that expects a value is a type error, as it would be in GDScript.

Emitting and connecting:

```typescript
this.health_changed.emit(old, new);
this.health_changed.connect(this._on_health_changed);
this.health_changed.connect(this._on_health_changed, Object.CONNECT_ONE_SHOT);
```

`connect` takes optional `ConnectFlags` and returns Godot's error code, as the engine's own signature does. The callback's parameters are still checked against the signal; a callable made with `bind()` keeps its narrowed type, so it needs no cast.

## Cast functions and primitive helpers

These live at the top level (not under `gd.*`) but are part of the helper surface:

| Helper                | Behavior                                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `int(x)` / `float(x)` | GDScript primitive cast — truncates / converts to the named numeric type.                                                           |
| `bool(x)`             | Converts to GDScript `bool`. Also used to wrap `\|\|` / `&&` value-context expressions.                                             |
| `String(x)`           | Converts to a GDScript `String`. Becomes `str(x)` when `x` is no string, as `String()` doesn't take a number in GDScript.           |
| `StringName(s)`       | Constructs a GDScript `StringName`, the same as `&"..."`.                                                                           |
| `NodePath(s)`         | Constructs a GDScript `NodePath`, the same as `^"..."`.                                                                             |
| `TSOnly<T>`           | Type-level only — stripped at conversion. Use to mark types that have no GD counterpart and must not survive into the emitted code. |

## `undefined` as `null` (`gd.orNull`)

Every `undefined` is `null` in GDScript: an unset `?` field, an omitted `?` parameter, a missing key. `gd.orNull(x)` says so to TypeScript: it turns `T | undefined` into `T | null` and emits `x` itself. An argument may not be `undefined`, since a parameter default would apply in TypeScript. Where the parameter takes `null`, `gd.orNull` passes the value as `null`; otherwise narrow it first:

```typescript
target?: Node2D;
speed?: float;
move(speed: float | null = 5) {}

print(gd.orNull(this.target)); // print(self.target)
this.move(gd.orNull(this.speed)); // self.move(self.speed): null when unset, not 5
```

## Callbacks of any arity (`gd.AnyArity`)

GDScript doesn't ignore extra arguments, so a callback must [take every argument it is called with](/typescript-to-gdscript/guide/functions-and-lambdas/#every-argument-must-have-a-parameter). A library that reads `get_argument_count()` and passes that many can say so with `gd.AnyArity<F>`: a function with fewer parameters than `F` is accepted, while parameter and result types are still checked.

```typescript
export type Handler = gd.AnyArity<(damage: int, from: Node) => void>;

run(handler: Handler, damage: int, from: Node) {
  let fn = handler as Callable;
  switch (fn.get_argument_count()) {
    case 0:
      fn.call();
    case 1:
      fn.call(damage);
    default:
      fn.call(damage, from);
  }
}

this.run(() => print('hit'), 5, this);
this.run((damage) => print(damage), 5, this);
```

Calling the value directly, binding it, or passing it where a plain function type is expected is an error: nothing says how many arguments it takes. A function with a rest parameter reports only the parameters before it, so it is called with those alone.

## Typed dictionary literals (`gd.dict`)

A normal TypeScript object literal `{ "key": value }` converts to a GDScript dictionary literal — but TS object-literal keys are always string-coerced, so non-string keys (variables holding `StringName`, `Vector2`, an object reference, …) lose their identity.

`gd.dict()` accepts an array of `[key, value]` tuples and preserves the key expression exactly:

```typescript
const key1 = 'key';
const key2 = Vector2.DOWN;
const key3 = new Node2D();

let dict = gd.dict([
  [key1, 'value'],
  [key2, 'value'],
  [key3, 'value'],
  ['string-key', 'value'],
]);
```

```gdscript
var dict = {
    key1: "value",
    key2: "value",
    key3: "value",
    "string-key": "value",
}
```

The key and value types come from where the result goes, whatever the key type, and the entries are checked against them. `let d: Dictionary<Node, int> = gd.dict([[node, 1]])` is typed, and a string value there is an error; `Dictionary<string, int>` and `Dictionary<int, V>` destinations work the same way. That also makes `gd.dict([])` the empty dictionary for a class key, where `{}` does not type-check: an object literal only fits a dictionary whose keys are strings or numbers. Where nothing typed receives it, the result is an untyped `Dictionary`, so mixed keys work as before.

The key and value types can also be given in the call: `gd.dict<Vector2, int>([[Vector2.ZERO, 1]])` is a `Dictionary<Vector2, int>` wherever it goes, and a key or value of another type is an error. A variable or field that starts with it gets the GDScript type `Dictionary[Vector2, int]`. For an empty dictionary, `Dictionary<Vector2, int>()` does the same and becomes `{}`.

Constraints (enforced by the converter):

- Exactly one argument, which must be an **array literal**.
- Each entry is a 2-tuple `[key, value]`.
- Keys must be names, string or number literals, or member access — not other expressions like `key + 1`, `-1` or function calls. Compute them into a variable first.

## Math operations

For operator overloading on value types (Vector2, Color, etc.):

```typescript
let result = gd.ops.add(Vector2(1, 1), Vector2(2, 3));
let scaled = gd.ops.mul(position, 2.0);
let remainder = gd.ops.rem(Vector2i(10, 20), Vector2i(3, 7));
let concat = gd.ops.add([1, 2], [3, 4]); // Array concatenation
```

`Vector2i * int` is a `Vector2i` and `Vector2i * float` a `Vector2` (the same for `/`, `Vector3i` and `Vector4i`), and the type of the number decides which one you get. A literal does, too (`2.5` gives a `Vector2`; `2.0` looks like `2`). A plain `number` leaves `Vector2 | Vector2i`: the result then takes the type of the place it goes to, `const v: Vector2i = gd.ops.mul(cell, n)`.

`gd.ops.div(a, b)` of two numbers is GDScript's own `a / b`, which drops the fraction of two ints. A plain `a / b` keeps it. GD → TS writes it where it can't tell the kinds.

`eq` and `ne` also compare with an `unknown` value.

Available operators: `add`, `sub`, `mul`, `div`, `rem`, `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `plus` (unary), `minus` (unary).

## Type casting (`as`)

```typescript
// Class cast (returns Type | null)
let sprite = gd.as(get_node('Sprite'), Sprite2D);

// Variant conversion between primitive value types (Vector2 ↔ Vector2i, Rect2 ↔ Rect2i, etc.)
let v2: Vector2 = Vector2(1, 2);
let v2i: Vector2i = gd.as(v2, Vector2i); // Vector2 → Vector2i

// A value of unknown type, out of a plain Dictionary for example
let pos: Vector2 = gd.as(data['pos'], Vector2);

// Array conversion (PackedColorArray ↔ Array, etc.)
let packed: PackedColorArray = PackedColorArray();
let arr: Array<Color> = gd.as(packed, Array); // element type inferred from iterator

// Scalar cast
let ratio = count / gd.as(total, float); // count / (total as float)
```

The target can be a scalar (`int`, `float`, `bool`, `String`, `StringName`) or an abstract class of your own. The converter adds parentheses wherever GDScript would otherwise read the cast differently — `as` binds looser than almost everything, so `count / total as float` would cast the quotient.

Variant conversion is enabled via `[__variant_converts]` symbol on each value-type interface. The symbol's type is a union of types that the target's constructor accepts as single "from" parameters. For `Array`-like conversions, the element type is inferred via `[Symbol.iterator]: IterableIterator<T>` on the source interface.

## Raw GDScript (`eval`)

Emit raw GDScript code that can't be expressed in TypeScript. The string content is inserted as-is, with indentation automatically adjusted to the current level.

```typescript
class Player extends CharacterBody2D {
  _ready() {
    gd.eval('var a = 10');
    gd.eval(`
var b = 20
if b > 10:
\tb = 30
    `);
  }
}
```

Space-based indentation is automatically converted to tabs. Mixed tabs and spaces produce a conversion error.

`gd.eval()` can also be used as a variable initializer for inline expressions or multiline constructs (e.g. GDScript lambdas). A generic type parameter `gd.eval<T>(...)` provides the TS type:

```typescript
// Simple inline expression
const v = gd.eval<string>('c');
// becomes: var v = c

// Multiline lambda
const fun1 = gd.eval<(x: string) => void>(`func (x: string):
  print(x)
`);
// becomes:
// var fun1 = func (x: string):
//     print(x)
```

The first non-empty line becomes the RHS of the variable declaration; subsequent lines are emitted as the body with their relative indentation preserved.

Anywhere else in an expression, `gd.eval()` takes one line, and is put in parentheses next to an operator:

```typescript
print(gd.eval<int>('a if b else c') + 1);
// becomes: print((a if b else c) + 1)
```

The argument must be a string literal or a template without `${}`.

For contexts where `gd.eval()` can't be used directly (e.g., before the class declaration or between members), use `// @gd.eval:` magic comments:

```typescript
// @gd.eval: @tool
export class Player extends CharacterBody2D {
  // @gd.eval: @icon("res://icon.svg")
  speed: float = 100.0;

  // @gd.eval: signal custom_signal(value: int)
  health: int = 100;

  _ready() {
    // @gd.eval: var special := preload("res://special.tscn")
    let x: int = 1;
  }
}
```

Spaces after `@gd.eval:` are ignored, but tab characters are preserved as additional indentation.

## Match statement

**Simple matches** (literal/expression patterns + wildcard) use the native TS `switch` statement. GD→TS emits `switch` for these and TS→GD converts `switch` back to `match`:

```typescript
switch (this.state) {
  case 1:
    print('one');
  case 2:
    print('two');
  default:
    print('other');
}
// ↔ match self.state:
//       1:
//         print("one")
//       2:
//         print("two")
//       _:
//         print("other")
```

Cases are written without a trailing `break` — `match` branches never fall through, so each case ends on its own. Stacked `case` labels map to multi-pattern `1, 2, 3:` on the GDScript side. See [`switch` → `match`](/typescript-to-gdscript/reference/transform-rules/#switch--match).

**Advanced patterns** (arrays, dicts, pattern bindings, guards) use `gd.match()` with arrow-function `do: () => {}` cases to preserve `this` context:

```typescript
gd.match(this.x, [
  // Multiple patterns
  {
    matchMany: [1, 2, 3],
    do: () => {
      print('1-3');
    },
  },
  // Pattern binding with guard
  (x, y) => ({
    match: [x, y],
    when: y === x,
    do: () => {
      print('y = x');
    },
  }),
  // Array open-ending
  {
    match: [42, ...[]],
    do: () => {
      print('starts with 42');
    },
  },
  // Dictionary pattern
  (age) => ({
    match: { name: 'Dennis', age: age },
    do: () => {
      print(age);
    },
  }),
  // Dictionary open-ending
  {
    match: { key: 'val', ...{} },
    do: () => {
      print('has key');
    },
  },
]);
```

`do` is written inline, as an arrow function or a method, because its body becomes the branch. `do: () => print('x')` is `print("x")`, and what `do` returns is discarded. A callback is an error, since a branch has nowhere to keep one: wrap it as `do: () => handler()`.

`when` also works without bindings: `{ match: 1, when: this.ready, do: () => {} }` is `1 when self.ready:`.

A case that can't go out whole is an error rather than a smaller branch: a shorthand or spread in the case, an unknown key, or a `matchMany` that isn't an array literal.

Referring to one of your own fields as a pattern (`match: this.TYPE_FLOAT`) emits the bare name — Godot accepts a plain identifier as a pattern but only accepts `self.X` / `MyClass.X` when it resolves to a constant. Enum members and `const`s keep their qualified form.

## Getters and setters

Simple GDScript setget clauses map to native TypeScript `get`/`set` accessors. If only one of `get` or `set` is defined in GDScript, the converter synthesizes a default for the other.

```typescript
class GetsetExample extends Node {
  // ↔ var a: int:
  //       get: return a
  //       set(value): a = value
  get a(): int {
    return this.a;
  }
  set a(value: int) {
    this.a = value;
  }
}
```

A getter that reads `this.<propName>` and a setter that writes it reach the backing field: both go out as the bare name. GDScript has no other spelling for it: it refuses `self.x` there, and `ClassName.x` runs the accessor again. The same goes for a function named by `gd.getset({ set: this.set_x })`, and for an override of it in a subclass.

- **A parameter or local named like the property** would hide the bare name, so it goes out renamed: `set hp(hp) { this.hp = hp; }` becomes `set(hp_local): hp = hp_local`.
- **A setter alone.** A property without a getter reads as `null`, as it does in TypeScript (`undefined`). One whose setter stores under its own name reads as what is stored.
- **The other accessor.** A read in the setter runs the getter, and a write in the getter runs the setter, as in TypeScript. When that one uses the backing field too and does more than return or store it, this is an error (`get hp() { return this.hp * 2; }` with `set hp(v) { this.hp = this.hp + v; }`): keep the value in a separate field.
- **A lambda** inside the accessor has no access to the field in GDScript and would run the accessor again. That is an error, unless it only reads a property without a getter of its own (or writes one without a setter). Copy the value into a local before the lambda.
- **Decorators** can be on either accessor (TypeScript wants them on the first one), and on a `gd.getset` property. They go above the `var`, and so does the comment of the accessor written first. `static` accessors become a `static var`.
- **Overriding** a property is an error, and so is an `abstract` one: GDScript overrides only functions. Use the function-reference form below in the parent and override the function. `speed: int = gd.getset({ get: this.get_speed, set: null })` calls the `get_speed()` of the child.

For cases that TS accessors can't express — a default value, or the `get = fn_name, set = fn_name` function-reference syntax — use the `gd.getset()` helper. An explicit **property type annotation** (`b: int = gd.getset({...})`) is **required**: the inline arrow functions reference `this.b` inside the initializer, which fires `TS7022: 'b' implicitly has type 'any' because it does not have a type annotation and is referenced directly or indirectly in its own initializer`. The annotation breaks the binding-resolution cycle and also supplies the contextual type for `gd.getset`, so the generic `<T>` is inferred and can be omitted. The GD→TS converter emits the annotation automatically.

```typescript
class GetsetExample extends Node {
  //   var b: int = 10:
  //       get: return b
  //       set(value): b = value
  b: int = gd.getset({
    value: 10,
    get: () => {
      return this.b;
    },
    set: (value) => {
      this.b = value;
    },
  });

  //   var c: int:
  //       get = get_c, set = set_c
  c: int = gd.getset({
    get: this.get_c,
    set: this.set_c,
  });

  get_c(): int {
    return 10;
  }
  set_c(v: int) {}
}
```

Rules:

- `gd.getset()` requires **both** `get` and `set` keys (a converter error is raised otherwise). Either may be set to `null` to fall back to GDScript's default backing-field read/write — at least one must be non-null.
- You **cannot mix** inline arrow-function bodies with function-reference form in a single `gd.getset()` call. Same restriction applies to GDScript — mixing inline `get:` bodies with `get = fn_name` is rejected.
- A `value` default works with both forms (`var c: int = 5: get = get_c`). The setter does not run for it.
- The GDScript type is the written one, and `unknown` or `any` leaves the `var` untyped. With no written type, it comes from the setter's parameter, or from `value` when the getter returns the property itself: any other getter may return something else.

```typescript
// `set: null` — only a custom getter; GDScript uses its default setter.
// No explicit GDScript type → converter emits `typeof this.e` as the
// property annotation (derived from the value expression).
f: typeof this.e = gd.getset({
  value: this.e,
  get: () => { return this.f; },
  set: null,
});
// ↔ var f: float = self.e:
//       get:
//           return f
```

When the type comes from the value expression rather than from a written annotation, only a primitive or an engine type survives — and a plain `number` yields `float`. Anything else is dropped, leaving a plain `var`: your own types, and arrays of any kind (Godot's `Array[T]` is invariant, so a guessed element type would be rejected outright rather than converted). Annotate the property (or pass `gd.getset<T>`) when you want a specific type. Exported without a type and a value, it goes out as `Variant`, since Godot can't export a property without a type.

Without a GDScript type annotation, a `get = fn` getter gives its function's return type. The value's type is taken only when reading the property gives the value back: with no getter, or one that just returns the property; any other getter may return something else. When the value expression is not typeof-able either (a literal like `10`, a call, an operator expression, etc.), the fallback is `unknown` by default, or `any` when `--unsafe-use-any` is passed to `initial-convert-gd-to-ts`, also as the type argument: `gd.getset<unknown>({ … })`.

## Type checking (`is`)

For class types, use standard `instanceof`:

```typescript
if (x instanceof Node2D) { ... }
// ↔ if x is Node2D:
```

For primitive types (`int`, `float`, `bool`, `String`), use `gd.is()`:

```typescript
if (gd.is(x, int)) { ... }
// ↔ if x is int:

if (!gd.is(x, int)) { ... }
// ↔ if x is not int:
```

Negation of `not x is Y` in GDScript converts to `!(gd.is(x, Y))` or `!(x instanceof Y)` with correct parenthesization.

## Variant type (`gd.typeof`)

```typescript
if (gd.typeof(value) === Variant.Type.TYPE_INT) { ... }
// ↔ if typeof(value) == Variant.Type.TYPE_INT:
```

`typeof` is a TypeScript operator, so Godot's global of that name can only be reached through `gd`. Everything else about it is unchanged — the result is a `Variant.Type`, which is a numeric enum and so still fits `int` parameters like `type_string()`.

## StringName / NodePath

`StringName` is a type alias for `String` (identical API in GDScript). `NodePath` is its own variant type with a dedicated interface and constructor.

```typescript
let sn = StringName('my_signal');
let np = NodePath('Path/To/Node');
```

## Promise — GDScript coroutine rules

GDScript has no `Promise` type. `async` / `await` map directly to GDScript's coroutine `await`, but the chained-callback API has no equivalent. The bundled typings mark `Promise.then`, `Promise.catch`, and `Promise.finally` as **`@deprecated`** so your IDE shows a strikethrough as you type, and the converter raises a `type-error` if you call them. There is no `Promise` object either: `new Promise(...)` and `Promise.all(...)` are TypeScript errors.

```typescript
async load(): Promise<int> { return 42; }

run() {
  // ✅ OK — awaited
  const value = await this.load();

  // ❌ Error — Promise used as value
  const promise = this.load();        // type-error
  somewhere(this.load());             // type-error
  return this.load();                 // type-error (when caller isn't awaiting)

  // ❌ Error — chained-callback API
  this.load().then((v) => v + 1);     // @deprecated + converter error
  this.load().catch((e) => e);        // @deprecated + converter error
  this.load().finally(() => {});      // @deprecated + converter error
}
```

The IDE warns immediately (via `@deprecated`); the converter catches the same cases on save. See [`transform-rules.md` § Async / await](/typescript-to-gdscript/reference/transform-rules/#async--await) for the return-type unwrapping rules and [`transform-rules.md` § Restrictions](/typescript-to-gdscript/reference/transform-rules/#restrictions--unsupported-typescript-features) for the full Promise restriction table.
