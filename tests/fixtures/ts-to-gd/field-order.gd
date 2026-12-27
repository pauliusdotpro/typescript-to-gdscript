class_name FieldOrder
extends RefCounted

class Unit extends Node:
	var base: int = 1

	func _init(base: int = 5):
		self.base = base
		self.setup()

	func setup() -> void:
		pass

# No constructor of its own: it gets one, for the fields that can tell.
class Soldier extends Unit:
	# What `Unit` never sees stays here.
	var speed: int = 4
	var names: Array[String] = []
	## Reads what the constructor of `Unit` sets.
	var twice: int
	@export
	var armor: int = 3
	@onready
	var late: int = self.base

	func _init(base: int = 5):
		super(base)
		self.twice = self.base * 2
		self.armor = 3

	func setup() -> void:
		self.armor = 9

# The fields go behind `super()`, in front of the rest.
class Captain extends Soldier:
	var rank: int

	func _init():
		const start: int = 7
		super(start) # to Unit
		self.rank = self.twice + 1
		self.rank += 1

