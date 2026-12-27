class_name Match
extends Node

var x
var TYPE_FLOAT = "float"
var TYPE_STRING = "string"
var TYPE_ARRAY = "array"

func test_expression_pattern():
	match self.x:
		TYPE_FLOAT:
			print("float")
		TYPE_STRING:
			print("text")
		TYPE_ARRAY:
			print("array")
		var new_var:
			print("it's ", new_var)

func test_wildcard():
	match self.x:
		1, 1.0:
			print("It's one!")
		2, 2.0:
			print("It's one times two!")
		_:
			print("It's not 1 or 2. I don't care to be honest.")

func test_match_pattern():
	match self.x:
		[]:
			print("Empty array")
		[1, 3, "test", null]:
			print("Very specific array")
		[var start, _, "test"]:
			print("First element is ", start, ", and the last is \"test\"")
		[42, ..], [42.0, ..]:
			print("Open ended array")
		[var x, var y] when _equal(y, x):
			print("Point on line y = x")
		[var x, var y] when _equal(y, -x):
			print("Point on line y = -x")
		{"name": "Dennis", "age": var age}:
			print("Dennis is ", age, " years old.")
		{"name", "age"}:
			print("Has a name and an age, but it's not Dennis :(")
		{"key": "godotisawesome", ..}:
			print("I only checked for one entry and ignored the rest")
		1, 1.0, 2, 2.0, 3, 3.0:
			print("It's 1 - 3")
		"Sword", "Splash potion", "Fist":
			print("Yep, you've taken damage")

# `===` for values of any type. `==` stops the function at two different ones.
static func _equal(a, b) -> bool:
	if a == null or b == null:
		return a == b
	if (a is int or a is float) and (b is int or b is float):
		return a == b
	if (a is String or a is StringName) and (b is String or b is StringName):
		return a == b
	return is_same(a, b)
