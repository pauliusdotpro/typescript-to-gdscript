class_name DictKeys extends Node

enum { ZERO, ONE }

# An object literal has string keys only.
const BY_CONSTANT = {ZERO: "zero", ONE: "one"}

func keys() -> void:
	var numbers := {0: "a", 1.5: "b"}
	var strings := {"a": 1, "b c": 2}
	var mixed := {0: "a", "b": "c"}
	var typed: Dictionary[int, String] = {1: "one"}
	var other := {-1: "minus", &"s": "name"}
	var noted := {
		# Before the first.
		"a": 1, # behind a
		"b": 2,
		# at the end
	}
	print(numbers, strings, mixed, typed, other, noted)
