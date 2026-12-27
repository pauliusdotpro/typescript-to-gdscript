---
title: 'Names JavaScript has, too'
description: 'Methods and operators that exist in JavaScript and in Godot, and do something else in each: what Godot does, and what to write.'
---

Your code runs as GDScript, so a method always means Godot's, also when JavaScript has one with the same name: `find`, `sort`, `split`, `replace`, `JSON`. This page lists what is different, name by name.

Where the code can only mean JavaScript's method, tstogd reports it: an _error_ or a _warning_ in the last column. Nothing tells you about the others, since code written for Godot looks the same.

Names that only JavaScript has (`push`, `forEach`, `includes`, `Math`, `Map`) are TypeScript errors. On a value typed `any` they are a warning, as TypeScript can't check those.

## Arrays

| Code                                 | JavaScript                              | Godot                                                                                                                      | Reported                |
| ------------------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `a[-1]`                              | `undefined`                             | The last element. `null` where the code asks for it: `a[i - 1] ?? 0`, `a[i]?.hp`, `a[i] == null`                           |                         |
| `a[i]` past the end                  | `undefined`                             | Stops the function in the editor; a released game goes on with `null`. `null` in both where the code asks for it, as above |                         |
| `a[a.size()] = x`                    | Adds an element                         | Stops the function in the editor; a released game skips it. Use `append`                                                   |                         |
| `a.find(callback)`                   | The element                             | Looks for a value and gives its index. Use `find_custom` or `filter`                                                       | error                   |
| `if (a.find(x))`                     | Whether something was found             | True for `-1`, which means "not found". Write `a.find(x) !== -1`                                                           | warning                 |
| `a.has(x)`, `find`, `count`, `erase` |                                         | Compares arrays and dictionaries by content, not by identity                                                               |                         |
| `a.sort()`                           | Sorts as text: `[1, 10, 9]`             | Sorts by value: `[1, 9, 10]`. `null` and mixed types are grouped by type                                                   |                         |
| `a.sort(compare)`                    | Keeps the order of equal ones           | `sort_custom((a, b) => a < b)`, which may change the order of equal ones                                                   | error                   |
| `const b = a.sort()`                 | The array                               | Returns nothing, and so do `reverse` and `fill`                                                                            | error                   |
| `a.map((x, i = 0) => ...)`           | Passes the index and the array          | Passes the element only. Loop over `range(a.size())` for the index                                                         | error                   |
| `a.map(this.make)`                   | Fills a second parameter with the index | A second parameter of `make` keeps its default                                                                             | warning                 |
| `a.map(...)`, adding to `a`          | Visits the old elements                 | May crash, or visits the new ones, too                                                                                     | error                   |
| `a.filter((x) => x.tags)`            | An empty array counts as true           | An empty array or dictionary counts as false                                                                               | by TypeScript, if typed |
| `a.reduce(f, null)`                  | Starts with `null`                      | `null` counts as no start value                                                                                            | error                   |
| `a.reduce(f)` of an empty array      | Throws                                  | `null`                                                                                                                     | by TypeScript           |
| `a.slice()`                          | Copies the array                        | Needs a start. Write `a.duplicate()`                                                                                       | by TypeScript           |
| `a.keys()`, `a.values()`             | Iterators                               | Only a dictionary has them                                                                                                 | error                   |
| `a + b`, `a < b`, typed as `any`     | Text of both                            | Joins them, compares element by element                                                                                    |                         |

## Strings

| Code                           | JavaScript                            | Godot                                                                            | Reported |
| ------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------- | -------- |
| `s.length`                     | A number                              | A method: write `s.length()`                                                     | error    |
| `s.length()`, `s[i]`, `substr` | An emoji counts as two                | An emoji counts as one. Emoji also sort after every other character              |          |
| `s[-1]`                        | `undefined`                           | The last character                                                               |          |
| `s.split()`                    | One part with everything              | The single characters. Write `split('')` for those                               | error    |
| `s.split(',', 2)`              | Two parts at most                     | The second argument says whether empty parts are kept                            | error    |
| `''.split('')`                 | `[]`                                  | `['']`                                                                           |          |
| `s.replace('a', 'b')`          | Replaces the first match              | Replaces every match                                                             |          |
| `s.replace('a', '$&$&')`       | `$&` is the match, `$$` a dollar sign | Ordinary text                                                                    | warning  |
| `s.match('b')`                 | Looks for a regular expression        | Compares the whole text with a pattern of `*` and `?`. Use `contains` or `RegEx` | warning  |
| `s.substr(-2)`                 | The last two characters               | An empty text. Write `s.right(2)`                                                | error    |
| `s.substr(2, -1)`              | An empty text                         | Everything from there on                                                         |          |

## Functions

| Code                             | JavaScript                           | Godot                                         | Reported |
| -------------------------------- | ------------------------------------ | --------------------------------------------- | -------- |
| `f.call(null, 1)`                | The first argument is `this`         | All arguments go to the function              | warning  |
| `f.bind(null, 1)`                | The first is `this`, `1` comes first | All are added after the other arguments       | warning  |
| `f.call(other)`, `f.bind(other)` | `this` is `other`                    | `this` stays the object the method belongs to | warning  |

## Objects and JSON

| Code                                     | JavaScript                        | Godot                                                                                    | Reported                |
| ---------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------- |
| `JSON.stringify(x)`                      | Keys in the order they were added | Sorts the keys. Write `JSON.stringify(x, '', false)` to keep the order                   |                         |
| `JSON.stringify(0.1 + 0.2)`              | All digits                        | `0.3`. Write `JSON.stringify(x, '', true, true)` for all digits                          |                         |
| `JSON.stringify` of a whole float        | `3`                               | `3.0`                                                                                    |                         |
| `JSON.stringify` of infinity             | `null`                            | `1e99999`                                                                                |                         |
| `JSON.stringify('\u0001')`               | Escapes control characters        | Leaves them as they are, and writes a vertical tab as `\v`: other programs may refuse it |                         |
| `JSON.stringify` of an object of a class | Its fields, or `toJSON()`         | A text such as `"<Node#123>"`                                                            | error                   |
| `JSON.stringify` of a function           | Leaves it out                     | A text with its name                                                                     | error                   |
| `JSON.stringify` of a `Vector2`          | Its parts                         | A text: `"(1.0, 2.0)"`. Save `[v.x, v.y]`                                                | warning                 |
| `__proto__`                              | The object it inherits from       | A key like any other                                                                     | error                   |
| `new Object()`                           | An empty object                   | Godot's `Object`, which has to be freed. Write `{}`                                      | warning, if typed `any` |
| `x instanceof Object`                    | True for every object and array   | True for an object of a class, not for a dictionary                                      |                         |
| `x instanceof String`                    | False for an ordinary text        | True for a text                                                                          |                         |
| `'toString' in o`                        | True, every object inherits it    | False: `in` knows only the keys of `o`                                                   |                         |
| `x in list`, `list` typed `any`          | Whether there is an index `x`     | Whether there is an element `x`                                                          |                         |
