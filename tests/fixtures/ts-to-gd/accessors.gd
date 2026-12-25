## A script whose properties carry annotations, comments and accessors.
class_name Accessors
extends Node

# The parameter is named after the property.
## Hit points.
@export
var hp: int = 5:
	set(hp_local):
		hp = maxi(hp_local, 0)

@export_range(0, 10)
var mp: int = 1:
	get = get_mp, set = set_mp

func get_mp() -> int:
	var mp_local = mp
	return mp_local

func set_mp(mp_local: int):
	mp = mp_local

## Level.
@export
var level: int:
	get:
		return level
	# Clamped.
	set(level_local):
		var clamp_it = func(): return clampi(level_local, 1, 99)
		level = clamp_it.call()
# after the getter

# Decorators on the setter, and the setter first.
@export_group("Extra")
@export
var title: String:
	get:
		return title
	set(value):
		title = value

@export
var raw_exported: int:
	get:
		return raw_exported
	set(value):
		raw_exported = value

# Godot can't export a property without a type.
@export
var untyped: Variant:
	get:
		return self.name_of(self)
	set(value):
		untyped = value

@onready
var kid_count: int = self.get_child_count():
	set(v):
		kid_count = v

static var busy: bool = false:
	set(v):
		busy = v
		Accessors.changes += 1

static var changes: int = 0

static var doubled: int:
	get:
		return doubled * 2
	set(v):
		doubled = v

static var shared: int = 1:
	set = set_shared

static func set_shared(v: int):
	shared = v

# The parameter Godot needs must not hide the field.
var value: int = 1:
	set(new_value):
		value = 3

var callback: Callable:
	get:
		return callback
	set(v):
		callback = v
		callback.call()

# A lambda reads the field where there is no getter to run again.
var watched: int = 1:
	set(v):
		watched = v
		var read = func(): return self.watched
		print(read.call())

# Written with brackets, it is still the field.
var indexed: int = 1:
	get:
		return indexed
	set(v):
		indexed = v + 1

@warning_ignore("unused_signal")
signal changed(to: int)

func name_of(node: Node) -> String:
	return str(node.name)
