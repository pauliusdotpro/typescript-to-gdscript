class_name ConstClass
extends Node

# Class-level GD `const` comes from the paired namespace block.
# On the class itself, `readonly` is a TS-only contract — it emits
# a regular `var` (or `static var` when combined with `static`).

const MAX_HP = 100

var default_speed = 50
static var HEALTH = 100

func get_health():
	return ConstClass.HEALTH
