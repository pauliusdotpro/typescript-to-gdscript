# An empty array and a zero vector are false in GDScript, true in TypeScript.
class_name Conditions
extends Node

var at = null
var path = null
var target: Node = null

func test(count: int, names = null) -> String:
	if self.at != null:
		return "at"
	if self.path == null:
		return "no path"
	if self.target and names == null:
		return "target"
	var text = "names" if names != null else "none"
	while count and not self.target:
		count -= 1
	return text if self.at != null or self.target else "else"
