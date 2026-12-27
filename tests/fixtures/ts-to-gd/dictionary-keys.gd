class_name DictionaryKeys
extends Node

enum Kind { A, B }

const COST: Dictionary[int, int] = {
	1: 10,
	2: 20,
}

var levels: Dictionary[int, String] = {
	1: "one",
	0x10: "hex",
	-1: "below",
	3: "three",
}
var kinds: Dictionary[Kind, String] = {
	DictionaryKeys.Kind.A: "a",
}
var ratio: Dictionary[float, String] = {
	0.5: "half",
}

# The type of a dictionary decides whether a number is a number key.
func number_keys(i: int) -> void:
	var record = {
		1: "a",
	}
	var price = {
		1: 5,
		2: 6,
	}
	print(self.levels.get(1), self.levels.has(i), 1 in self.levels, record.get(1), record.get(1))
	print(price.get(1), price.get(2), DictionaryKeys.COST.get(1))
	self.levels[2] = "two"
	record[i] = "b"
	self.levels.erase(3)

func string_keys(i: int) -> void:
	var record = {
		"1": 5,
		"2": 6,
		"a": 7,
	}
	var named = {
		"1": 5,
		"b": 6,
	}
	record["3"] = 8
	record["3"] = 9
	print(record.get("1"), record.get("1"), record.get(str(i)), "1" in record, record.has("1"), named.get("1"), named.get("1"))

# No type to go by: keys as written.
func any_keys() -> void:
	var d: Dictionary = {
		1: "a",
	}
	d["1"] = "b"
	var own = {
		1: "a",
		"2": "b",
		"c": "d",
	}
	print(d.get(1), d.get("1"), own.get(1), own.get(1), own.get("2"), own.get("2"), own.get("c"))

func patterns(value) -> void:
	match value:
		{1: "a", "2": "b", "c": 1}, {1: "a", "2": "b", "c": 1.0}:
			print("hit")

func nested() -> void:
	var rows = {
		"a": {
		1: "x",
	},
	}
	var m = {
		"a": {
		"b": 1,
	},
	}
	print(rows["a"].get(1), m["a"].get("b"), m.a.get("b"), m["a"].get("b"))
