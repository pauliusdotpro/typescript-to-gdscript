class_name GlobalNames extends Image

# `Image` has a `load` and a `get_size` of its own. A bare call to a name Godot
# has globally is the global, whatever the class declares.
func texture() -> Resource:
	return load("res://icon.svg")

func image() -> Error:
	return self.load("res://icon.svg")

func len(_value: String) -> int:
	return -1

func measure() -> int:
	return len("abc") + get_size().x
