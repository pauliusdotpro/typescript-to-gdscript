class_name MatchFields
extends Node

const TOP: int = 9

class Config extends RefCounted:
	var limit: int = 7
	var next: Config = null

static var shared: int = 5
var limit: int = 3
var config: Config = MatchFields.Config.new()

var computed: int:
	get:
		return 4
	set(value):
		computed = value

# Godot takes a name or an attribute of a name as a pattern, no `self`.
func labels(v: int) -> String:
	match v:
		limit:
			return "field"
		computed:
			return "accessor"
		config.limit:
			return "nested"
		config.next.limit:
			return "deeper"
		shared:
			return "static"
		MatchFields.TOP:
			return "const"
	return ""

# The local has another scope, so the field's name is free.
func other_scope(v: int) -> void:
	if v > 1:
		var limit = 1
		print(limit)
	match v:
		limit:
			print("field")
		var x when x > self.limit:
			print(x)
