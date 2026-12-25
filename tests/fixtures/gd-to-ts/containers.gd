class_name Containers extends Node

const NAMES = ["a", "b"]

func tests(list: Array[int], packed: PackedStringArray, text: String, d: Dictionary, n: int) -> bool:
	if n not in [1, 2]:
		return n in list
	if "a" in packed and "b" in text:
		return "a" in d
	return "a" not in NAMES and "name" in self

func loops(d: Dictionary[String, int], text: String, n: int, list: Array, whole: Array[int]) -> void:
	for key in d:
		print(key)
	for i in n:
		print(i)
	for i in 3:
		print(i)
	for letter in text:
		print(letter)
	# The type of a loop variable converts, where it is not the elements' own.
	for x: float in [1, 2, 3]:
		print(x / 2)
	for name_value: String in list:
		print(name_value)
	for i: int in whole:
		print(i)
	for key: String in d.keys():
		print(key)
	for child: Node in get_children():
		print(child)

func stop() -> void:
	breakpoint
