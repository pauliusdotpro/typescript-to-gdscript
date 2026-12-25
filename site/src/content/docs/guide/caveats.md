---
title: 'Caveats'
description: 'Your TypeScript becomes GDScript, so it can only do what GDScript can. Some TypeScript syntax has no GDScript counterpart, and some behaves differently once…'
---

Your TypeScript becomes GDScript, so it can only do what GDScript can. Some TypeScript syntax has no GDScript counterpart, and some behaves differently once converted. This page lists both.

The converter reports everything under "Unsupported syntax" as an error, in your editor as you type and from `tstogd convert`, so none of it slips into a `.gd` unnoticed. The differences further down convert fine, so they are worth knowing before they surprise you.

## Unsupported syntax

- **Destructuring**, such as `let [a, b] = pair` or `let { x } = point`. GDScript has none, not for parameters either. Assign each value on its own line.
- **`for...in`**. It walks keys in TypeScript, while GDScript's `for x in` walks values. Use `for...of`, and `dict.keys()` for a dictionary's keys.
- **`x in array`**. It checks for an index in TypeScript, while GDScript's `in` checks for an element. Use `array.has(x)`. `in` on a dictionary checks for a key in both and is fine.
- **`??` and `??=`**. GDScript has no such operator. Use a ternary: `x != null ? x : fallback`.
- **Optional chaining `?.`**. GDScript has no short-circuiting member access. Check for `null` first; a dictionary read already gives `null` for a missing key.
- **Spread**, `f(...args)` and `[...list]`. A call can't take a variable number of arguments in GDScript. Pass the values one by one, and join arrays with `gd.ops.add(a, b)`. A rest parameter in a declaration (`f(...args: int[])`) is fine.
- **Top-level `let` and `const` next to a class**. GDScript has no variables outside a class. Put constants in the class's [namespace](/typescript-to-gdscript/guide/enums-constants-inner-classes/) and variables in the class, or move them to a [file of their own](/typescript-to-gdscript/guide/scripts-and-classes/#files-without-a-class).
- **More than one class per file**. A `.gd` file is one class. Move the others to files of their own, or make them [inner classes](/typescript-to-gdscript/guide/enums-constants-inner-classes/#inner-classes).
- **A class without `extends`**. GDScript would pick `RefCounted` for you. Write the base class, even when it is `RefCounted`.
- **String enums**, `enum E { A = 'a' }`. GDScript enum values are integers. Use integer values, or string constants.
- **`undefined`**. GDScript has only `null`. Write `null`, and write an optional parameter as `x: int | null = null` rather than `x?: int`.
- **`var`**. This one is a warning: it converts to GDScript `var`, but TypeScript's `var` is scoped to the function. Use `let`, which matches GDScript's `var`, or `const`.
- **Operators GDScript lacks**: `>>>`, `&&=`, `||=`, the comma operator, `void`, and `x++` or `x = 1` used as a value, as in `a = b = 1` or `() => (this.n = 1)`. Rewrite with plain statements; `x++;` on its own line is fine.
- **`using`**. Nothing disposes of a value when a GDScript block ends. Use `const`, and free or close the value yourself.
- **Labels** on loops, with `break label` or `continue label`. GDScript has no labels. Use a flag or an early `return`.
- **Parameter properties**, `constructor(public x: int)`. Declare `x` as a field and assign it in the constructor.
- **Default imports**, `import Foo from`, and `import * as ns from` a file with a class. GDScript has nothing like them. Import classes by name: `import { Foo } from './foo'`.
- **Overriding a property** or an accessor of a parent class, and `abstract` properties. GDScript can only override methods. See [Getters and setters](/typescript-to-gdscript/reference/gd-helpers/#getters-and-setters).

## Differences to know

### `&&` and `||` return a bool

In TypeScript `a || b` gives one of the operands. GDScript's `or` and `and` always give `true` or `false`. Using one as a value is an error. Pick a value with a ternary (`a ? a : b`), or wrap the expression in `bool()` when a boolean is what you want. Conditions (`if (a && b)`) are unaffected.

### `switch` becomes `match`

`match` branches never fall through, so write each `case` without `break`. A `break` that leaves the `switch` is an error. Empty cases stacked above another share its body, as in TypeScript. `default` becomes `_` and always goes last. See [`switch` on an enum](/typescript-to-gdscript/guide/enums-constants-inner-classes/#switch-on-an-enum).

:::caution[Whole numbers and fractions don't match each other]
`match` compares numbers by type as well as by value: a float `1.0` doesn't match `case 1:`, and an int `1` doesn't match `case 1.0:`. A `number` becomes a `float` in GDScript, so with `n: number`, `switch (n) { case 1: }` never takes that branch, and no error tells you.

Type the value you switch on as `int` when the cases are whole numbers, or compare with `if (n == 1)`, since `==` compares numbers by value. Enums and strings are safe: an enum value is always an int, and a `StringName` matches a string case.
:::

### `==` and `===` are the same

Both become GDScript `==`. It compares vectors, colors, arrays and dictionaries by their contents, not by identity: two separate arrays `[1, 2]` are equal. Use `is_same(a, b)` to check whether two values are the same object.

### Integer division

`/` between two `int` values drops the fraction (`7 / 2` is `3`), and TypeScript can't warn you. See [Math and value types](/typescript-to-gdscript/guide/math-and-value-types/#int-and-float).

### Other number arithmetic

GDScript's `int` has 64 bits and stays an `int`:

- `2 ** -1` between two ints is `0`, not `0.5`. Make one side a float: `2.0 ** -1`.
- Shifts and bitwise operators work on 64 bits, not 32: `1 << 31` is `2147483648`, and `1 << 40` doesn't wrap around.

### Order of evaluation

TypeScript evaluates an expression strictly from left to right. GDScript reads a variable only when the operator runs, after every call in the expression. It matters when a call changes what the same line reads:

```typescript
let total = this.n + this.bump(); // bump() changes n: GDScript adds the new n
this.n += this.bump(); // the same
list[this.next()] = this.make(); // GDScript calls make() first, then next()
```

Nothing reports this. Put the call on a line of its own.

### Number keys

In TypeScript `d[1]` and `d['1']` are the same key, in GDScript they are not. The converter follows the dictionary's type: number keys for `Dictionary<int, V>`, string keys for `Record<string, V>`. A plain `Dictionary` takes keys as written. `1` and `1.0` are different keys as well; a `Dictionary<float, V>` turns its keys into floats itself, in a plain one write `1.0`. See [Dictionary keys](/typescript-to-gdscript/reference/transform-rules/#dictionary-keys).

### `this` in a static member

It is the class the member is written in, also when it was called on a subclass. Where a subclass makes that a difference, such as `new this()`, the converter reports an error. Name the class.

### Dictionary reads return `null`

A plain object is a `Dictionary` in GDScript. Reading `obj.key` becomes `obj.get("key")`, which gives `null` for a missing key, never `undefined`.

### Value types are copied

`Vector2`, `Color`, `Transform2D` and the other value types are copied when you assign them, even though TypeScript sees them as objects. `let p = this.position; p.x = 1;` doesn't move the node. Arrays and dictionaries are shared, as in TypeScript.

### A constructor runs the parent's only through `super()`

A `constructor` becomes `_init`, and GDScript runs the parent class's `_init` from it only when you call `super()`. TypeScript lets you leave `super()` out here, and then the parent's constructor is skipped. A class with no constructor of its own still gets the parent's.

### Lambdas copy the local variables they use

`count += 1` inside an arrow function doesn't change the outer `count` in Godot: a GDScript lambda gets its own copy of the local variables it uses, and TypeScript doesn't warn you. Keep shared state in a field (`this.count`). See [Functions and lambdas](/typescript-to-gdscript/guide/functions-and-lambdas/#arrow-functions-and-callables).

### Coroutines, not promises

An `async` method is a GDScript coroutine. `await` is the only way to get its result: `.then`, `.catch`, `.finally`, `new Promise` and keeping an unawaited result are all errors. See [Coroutines](/typescript-to-gdscript/guide/coroutines/#what-you-cant-do).

### Inherited properties can't be redeclared

TypeScript lets a subclass declare a field its base already has, such as `name: string` on a `Node`. GDScript refuses such a script. Rename the field.

## Details

[Restrictions](/typescript-to-gdscript/reference/transform-rules/#restrictions--unsupported-typescript-features) in the reference has the full list, with the reason for each item.
