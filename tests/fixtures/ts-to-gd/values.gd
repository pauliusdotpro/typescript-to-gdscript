class_name Values
extends Node

var speed: float = 2.5
var lives: int = 3
var title = null

# JavaScript writes `2`, not `2.0`, and `null`, not `<null>`.
func text(hero, any_value):
	print("" + str(self.lives) + " " + _text(self.speed) + " " + _text(self.title))
	print("" + str(hero.get("name")) + " " + _text(hero.get("hp"), "undefined") + " " + _text(any_value) + " " + str(self.name))
	var line = "lives " + str(self.lives) + ", speed " + _text(self.speed)
	line += "1"
	print(line, _text(any_value) + "!")
	print(_text(self.speed), str(self.lives), str(self.speed), "1.5")

# Godot stops at two values of different types.
func compared(mode, id, on: bool, cell: Vector2):
	print(is_same(mode, "auto"), not _equal(mode, 3), _equal(id, mode), not is_same(id, "none"))
	print(on == true, cell == Vector2.ZERO, self.title == null)

# JavaScript turns every key into text.
func keys(hero, n: float, i: int, names):
	hero.tags[str(i)] = 1
	hero.tags[_text(n)] = 2
	print(hero.tags.get(str(i)), str(i) in hero.get("tags"), names.get(_key(n)), names.get(i), names.get(1))
	hero.name = "a"
	hero["hp"] = 1
	hero.tags["first"] = 1
	var typed: Dictionary[int, String] = {
		1: "one",
	}
	print(typed.has(i), typed.get(n))
	var list = [1, 2]
	print(list.has(_as_in(list, n)), list.has(i), {
		"name": 1,
	})

class Inner extends RefCounted:
	var speed: float = 2.5

	func text() -> String:
		return "" + _text(self.speed)

	# The text of a value as JavaScript has it: `2` for `2.0`, `null` for `<null>`.
	static func _text(value, nothing := "null") -> String:
		if value == null:
			return nothing
		if not value is float:
			return str(value)
		if not is_finite(value):
			return "NaN" if is_nan(value) else "Infinity" if value > 0 else "-Infinity"
		var text := String.num_scientific(value + 0.0).replace("e-0", "e-")
		var is_short := absf(value) >= 1e-6 and absf(value) < 1e21
		return str(value).trim_suffix(".0") if is_short and "e" in text else text

# The text of a value as JavaScript has it: `2` for `2.0`, `null` for `<null>`.
static func _text(value, nothing := "null") -> String:
	if value == null:
		return nothing
	if not value is float:
		return str(value)
	if not is_finite(value):
		return "NaN" if is_nan(value) else "Infinity" if value > 0 else "-Infinity"
	var text := String.num_scientific(value + 0.0).replace("e-0", "e-")
	var is_short := absf(value) >= 1e-6 and absf(value) < 1e21
	return str(value).trim_suffix(".0") if is_short and "e" in text else text

# `===` for values of any type. `==` stops the function at two different ones.
static func _equal(a, b) -> bool:
	if a == null or b == null:
		return a == b
	if (a is int or a is float) and (b is int or b is float):
		return a == b
	if (a is String or a is StringName) and (b is String or b is StringName):
		return a == b
	return is_same(a, b)

# The key of a whole number is an int, also when a float comes to it.
static func _key(number):
	return int(number) if number is float and number == int(number) else number

# The number as the list has it: an untyped array tells `2` from `2.0`.
static func _as_in(list, number):
	if not list is Array or not (number is int or number is float) or list.has(number):
		return number
	return float(number) if number is int else int(number) if number == int(number) else number
