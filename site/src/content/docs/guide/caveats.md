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
- **Spread**, `f(...args)` and `[...list]`. A call can't take a variable number of arguments in GDScript. Pass the values one by one, and join arrays with `gd.ops.add(a, b)`. A rest parameter in a declaration (`f(...args: int[])`) is fine.
- **Top-level `let` and `const` next to a class**. GDScript has no variables outside a class. Put constants in the class's [namespace](/typescript-to-gdscript/guide/enums-constants-inner-classes/) and variables in the class, or move them to a [file of their own](/typescript-to-gdscript/guide/scripts-and-classes/#files-without-a-class).
- **More than one class per file**. A `.gd` file is one class. Move the others to files of their own, or make them [inner classes](/typescript-to-gdscript/guide/enums-constants-inner-classes/#inner-classes).
- **A class without `extends`**. GDScript would pick `RefCounted` for you. Write the base class, even when it is `RefCounted`.
- **String enums**, `enum E { A = 'a' }`. GDScript enum values are integers. Use integer values, or string constants.
- **`undefined`**. GDScript has only `null`. Write `null`, and write an optional parameter as `x: int | null = null` rather than `x?: int`.
- **`var`**. This one is a warning: it converts to GDScript `var`, but TypeScript's `var` is scoped to the function. Use `let`, which matches GDScript's `var`, or `const`.
- **An array, dictionary or vector as a condition**, `if (list)`. It is always true in TypeScript, and false when empty or zero in GDScript. Write `!list.is_empty()` or `offset !== Vector2.ZERO`. With a type that has `| null`, `if (list)` asks for `null` and is fine.
- **`x === null` when `x` may be `undefined`**, such as a field `x?: Node` or a dictionary read. The two are the same `null` in GDScript. Write `x == null`.
- **`delete`** on anything but a dictionary. An object keeps its fields in Godot. Assign `null`.
- **`using`**. Nothing disposes of a value when a GDScript block ends. Use `const`, and free or close the value yourself.
- **Labels** on loops, with `break label` or `continue label`. GDScript has no labels. Use a flag or an early `return`.
- **Parameter properties**, `constructor(public x: int)`. Declare `x` as a field and assign it in the constructor.
- **Default imports**, `import Foo from`, and `import * as ns from` a file with a class. GDScript has nothing like them. Import classes by name: `import { Foo } from './foo'`.
- **Overriding a property** or an accessor of a parent class, and `abstract` properties. GDScript can only override methods. See [Getters and setters](/typescript-to-gdscript/reference/gd-helpers/#getters-and-setters).

## Differences to know

### `switch` becomes `match`

A `match` branch ends by itself, so a `break` at the end of a case leaves nothing behind in the `.gd`. A case without one runs into the next in TypeScript and not in Godot: the converter warns you. Empty cases stacked above another share its body, as in TypeScript. `default` becomes `_` and always goes last. See [`switch` on an enum](/typescript-to-gdscript/guide/enums-constants-inner-classes/#switch-on-an-enum).

`match` tells the float `1.0` from the int `1`. Where the value can be either, `case 1:` becomes `1, 1.0:`, so it is found as in TypeScript.

### `===` on arrays and dictionaries

`===` becomes GDScript's `==`, which compares vectors, colors, arrays and dictionaries by their contents. For arrays and dictionaries TypeScript asks whether both are the very same one, so there the converter wants you to say what you mean: `is_same(a, b)` for the same one, `gd.ops.eq(a, b)` for the same content. `has()` and `find()` always go by content.

### Text of a value

A template, `'text' + x` and `String(x)` give the text TypeScript gives, such as `3` for the float `3.0` and `null` for `null`. Two things are Godot's:

- `str(x)` and `print(x)`: `3.0`, `<null>`, and fewer digits of a fraction.
- Arrays, dictionaries and objects: `[1, 2]` where TypeScript has `1,2`, and `{ "a": 1 }` where it has `[object Object]`. For an object of your own, write a method `_to_string()`.

### Integer division

`a / b` keeps its fraction, as in TypeScript: two ints go out as `a / 2.0` or `float(a) / b`. Only where the result goes into an `int` it is GDScript's int division. There the fraction is cut off at each division, not at the end:

```typescript
const half: int = hp / 2; // → hp / 2
const percent: int = (hp / max_hp) * 100; // 0, and a warning: write hp * 100 / max_hp
hp /= 2; // for hp: int, the same as in GDScript
```

A division gives a float, so `str(6 / 2)` is `3.0`, while `` `${6 / 2}` `` is `3`. See [Math and value types](/typescript-to-gdscript/guide/math-and-value-types/#int-and-float).

### Other number arithmetic

GDScript's `int` has 64 bits and stays an `int`:

- Shifts and bitwise operators work on 64 bits, not 32: `1 << 31` is `2147483648`, and `1 << 40` doesn't wrap around. A shift by a negative count gives another number than in JavaScript.
- Of `NaN` and infinity, `x | 0` and `~~x` give a very large negative number, not `0`.
- An `int` has no `-0`: `0 * -3` and `-4 % 2` are `0`. A function with both `0.0` and `-0.0` in it has only the first one of them, which shows in `1 / x` and `atan2`.
- The last digit of a very small float may differ: `1.0e-100` is `9.999999999999999e-101`. Floats below about `2e-308` are `0`, and `1 ** NAN` is `1`.

### Lines with extra variables

TypeScript evaluates an expression from left to right, and has operators GDScript lacks: `?.`, `??`, `a = b = 1`, `x++` as a value. Where GDScript would do something else, the `.gd` gets a variable or an `if` in front of the line:

```ts
export class Counter extends RefCounted {
  n: int = 0;

  bump(): int {
    this.n += 1;
    return this.n;
  }

  total(): int {
    return this.n * 10 + this.bump() + this.n;
  }

  both(): int[] {
    return [this.n, this.bump()];
  }
}
```

```gdscript
class_name Counter
extends RefCounted

var n: int = 0

func bump() -> int:
	self.n += 1
	return self.n

func total() -> int:
	return self.n * 10 + self.bump() + self.n

func both() -> Array[int]:
	var _n = self.n
	return [_n, self.bump()]
```

GDScript reads the `n` in the list only after `bump()` has run, so `both()` keeps the old one. Ordinary lines stay as you wrote them.

### Fields that were never set

A field with `!`, such as `hp!: int`, starts as `0`, `''` or `false` in Godot when its type is a number, a text or a boolean, not as `undefined`. Write `hp: int | null = null` to find out whether it was set.

### Number keys

In TypeScript `d[1]` and `d['1']` are the same key, in GDScript they are not. The converter follows the dictionary's type: number keys for `Dictionary<int, V>` and `Record<number, V>`, string keys for `Record<string, V>`. In a plain `Dictionary` or an `any` it can't know, so there `1`, `1.0` and `'1'` are three keys. A dictionary also keeps its keys in the order they were added, where TypeScript puts whole numbers first, in ascending order. An object as a key stays that object, where TypeScript makes it the text `[object Object]`. See [Dictionary keys](/typescript-to-gdscript/reference/transform-rules/#dictionary-keys).

### `this` in a static member

It is the class the member is written in, also when it was called on a subclass. Where a subclass makes that a difference, such as `new this()`, the converter reports an error. Name the class.

### `any` in a condition

`if (data)` with a `data` typed `any` follows GDScript: an empty array or dictionary and a zero vector count as false. With a type the converter can tell, and reports it. Write `data != null`, or give it a type.

### `NaN` in a condition

`NaN` counts as true in GDScript and as false in TypeScript. Ask for it: `is_nan(x)`.

### Dictionary reads return `null`

A plain object is a `Dictionary` in GDScript. Reading `obj.key` becomes `obj.get("key")`, which gives `null` for a missing key, never `undefined`. The two are one value in GDScript, so `a === b` is also true where one is `null` and the other `undefined`.

### Value types are copied

`Vector2`, `Color`, `Transform2D` and the other value types are copied when you assign or pass them, even though TypeScript sees them as objects. After `let p = this.position; p.x = 1;`, write `this.position = p;`. Arrays and dictionaries are shared, as in TypeScript.

A change that is certainly lost is an error: to a copy that nothing reads afterwards, to what a method returns (`this.get_pos().x = 5`), to a property with only a getter. Change a variable and assign it back.

The engine also hands out its arrays as copies. `line.points.append(v)` works, as tstogd writes the changed array back to `line.points`. That copies the whole array, so in a loop change a variable, and assign it once.

### The parts of vectors have 32 bits

`x`, `y` and the like are stored with about seven digits, while a `float` has 64 bits. After `v.x = 0.7`, `v.x === 0.7` is false, which is a warning, and `v.x === this.speed` may be. Compare with `is_equal_approx(v.x, 0.7)`. `Color` parts and the elements of a `PackedFloat32Array` are the same.

### Methods JavaScript has, too

`find`, `sort`, `split`, `replace`, `match` and a few others exist in both languages and do different things. They mean Godot's here. [Names JavaScript has, too](/typescript-to-gdscript/reference/javascript-names/) lists every difference, and which of them are reported.

### Errors in a released game

In the editor, Godot stops at a call that can't work, such as a missing method on a value typed `any`, or a read past the end of an array. A released game doesn't: the call gives `null`, and the function goes on. It also leaves out `assert(...)` with everything in it, so don't do anything there that the game needs.

### Fields that a parent's constructor uses

When the constructor of a parent class calls a method that you override, your fields have no value yet. In JavaScript they are `undefined` at that moment, in Godot `0`, `""` or `null`, and in both languages what the method stores in them is overwritten by their initializers. tstogd warns about it. Call the method after `new`, or in your own constructor behind `super()`.

### A method keeps its object

`this.method` without parentheses is a `Callable` that belongs to its object. In JavaScript a method that you store or lend to another object forgets where it came from:

```typescript
let f = this.get_name;
f(); // runs on this object; in JavaScript `this` would be undefined
other.callback = this.get_name; // still runs on this object
```

So `call` and `bind` are Godot's: they take only arguments, no value for `this`, and `bind` adds its arguments at the end. The converter warns about `f.call(null, x)` and `f.bind(this)` where it sees that the value isn't meant as an argument. `this` in a `function` is an error, use an arrow function.

### Coroutines, not promises

An `async` method is a GDScript coroutine. `await` is the only way to get its result: `.then`, `.catch`, `.finally`, `new Promise` and keeping an unawaited result are all errors. See [Coroutines](/typescript-to-gdscript/guide/coroutines/#what-you-cant-do).

An `await` that has nothing to wait for doesn't pause: when a method with an `await` never gets to a signal, the code behind its call runs after all of it, where JavaScript would go on with the caller first.

### Inherited properties can't be redeclared

TypeScript lets a subclass declare a field its base already has, such as `name: string` on a `Node`. GDScript refuses such a script. Rename the field.

## Details

[Restrictions](/typescript-to-gdscript/reference/transform-rules/#restrictions--unsupported-typescript-features) in the reference has the full list, with the reason for each item.
