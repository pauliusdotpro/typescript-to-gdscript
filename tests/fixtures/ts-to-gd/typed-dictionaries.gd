class_name TypedDictionaries
extends RefCounted

enum Kind { SWORD, BOW }

const PRICES: Dictionary[String, int] = {
	"sword": 10,
}

@export
var scores: Dictionary[String, int] = {
	"ann": 1,
}
@export
var scenes: Dictionary[Kind, PackedScene] = {}
var unset: Dictionary[StringName, float]
var nodes: Dictionary[String, Node] = {
	"none": null,
}
# The constructor call spells the type of the field, too.
var cells: Dictionary[Vector2i, Node] = {}
var pairs: Dictionary[Vector2i, String] = {
	Vector2i.ONE: "a",
}
# GDScript has no nested typed collections.
var groups: Dictionary[String, Array] = {}
var tables: Dictionary[String, Dictionary] = {}
var rows: Array[Dictionary] = []
# A type GDScript can't name, or that can't hold null, leaves it plain.
var mixed: Dictionary = {}
var holes: Dictionary = {}
var record = {}
var maybe
var ts_only = {}

var watched: Dictionary[String, int] = {}:
	set(v):
		watched = v

func set_scores(scores: Dictionary[String, int], extra: Dictionary[String, int] = {}):
	self.scores = scores.merged(extra)

func fresh() -> Dictionary[String, int]:
	return {
		"bob": 2,
	}

func test():
	self.scores = {
		"cid": 3,
	}
	self.set_scores(self.fresh())
	self.set_scores({
		"dan": 4,
	}, self.scores.duplicate())
	self.watched = self.scores
	var made = self.fresh()
	self.scores = made
	# Nothing gives this one its types, so the variable doesn't claim them.
	var plain = {
		"eve": 5,
	}
	var copied: Dictionary = plain
	# `assign` converts.
	self.scores.assign(copied)
	# Whoever calls a lambda doesn't know its parameters.
	var sum = func(d: Dictionary) -> int: return d.size()
	# A dictionary typed for floats makes one of a whole-number key.
	var weights: Dictionary[float, String] = {
		1: "a",
		2.0: "b",
	}
	weights[3] = "c"
	var found = [1.0, 2, 3.0].all(func(w): return weights.has(w))
	return [self.scores.is_typed(), self.cells.is_typed(), sum.call(plain), found]
