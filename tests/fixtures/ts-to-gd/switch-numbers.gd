class_name SwitchNumbers
extends Node

var hp = 10
var limit: int = 4

# GDScript's `match` tells `1` from `1.0`. A type hint says which one it is.
func int_parameter(n: int):
	match n:
		1, 2:
			print("int")

func float_parameter(n: float):
	match n:
		1.0, -2.0, 0.5, float(SwitchNumbers.LIMIT):
			print("float")

# Nothing says it here: a dictionary holds what it was given.
func unknown_kind(item, value):
	match item.get("kind"):
		1, 1.0:
			print("one")
		SwitchNumbers.LIMIT, float(SwitchNumbers.LIMIT):
			print("limit")
	match item.get("tint"):
		SwitchNumbers.Tint.RED, float(SwitchNumbers.Tint.RED):
			print("red")
	match value:
		1, 1.0, "one", null:
			print("one")

# Godot takes only names and constants as a pattern.
func computed(n: float, item):
	match n:
		var _value when _value == self.limit:
			print("limit")
		var _value when _value == item.get("kind") or _value == self.hp * 2:
			print("kind")
	match true:
		_ when n > 10:
			print("high")
		_ when n > 3 and self.hp > 0 or n < 0:
			print("mid")
		_:
			print("low")

# A `case` asks for the same object, a pattern for the same content.
func same_object(list: Array[int], other: Array[int]):
	match list:
		var _value when is_same(_value, other):
			print("same")

const LIMIT: int = 3

enum Tint { RED, BLUE }
