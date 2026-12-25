class_name HeaderOneLine extends Node2D

# An inner class may name its base in its body.
class InBody:
	extends Node2D
	func up() -> Node:
		return get_parent()

func up() -> Node:
	return get_parent()
