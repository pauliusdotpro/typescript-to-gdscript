class_name OptionalChaining
extends Node

var target: OptionalChaining = null
var hp: int = 3
var list = null
var stats: Dictionary[String, Dictionary] = {}
var on_hit = null

func find() -> OptionalChaining:
	return self.target

func hit(damage: int) -> OptionalChaining:
	self.hp -= damage
	return self

func reads(k: String) -> void:
	var hp = self.target.hp if self.target != null else 0
	var _target = self.target.target if self.target != null else null
	var far = _target.hp if _target != null else null
	var _item = _item_at(self.list, 0) if self.list != null else null
	var first = _item if _item != null else -1
	var _item2 = self.stats.get(k)
	var _item3 = _item2.get(k) if _item2 != null else null
	var stat = _item3 if _item3 != null else 0
	var _find = self.find()
	var called = _find.hit(1).hp if _find != null else null
	print(hp, far, first, stat, called)

func statements() -> void:
	if self.target != null:
		self.target.queue_free()
	var _find = self.find()
	var _target = _find.target if _find != null else null
	if _target != null:
		_target.hit(self.hp)
	if self.on_hit != null:
		self.on_hit.call(2)
	if self.target != null and self.target.list != null:
		print("list")
	var _find2 = self.find()
	if (_find2.hp if _find2 != null else null) == 3:
		print("three")

func waits() -> void:
	if self.target != null:
		await self.target.waits()

# The element, or `null` outside of the list, where `list[-1]` is the last one.
static func _item_at(list, i):
	return list[i] if i >= 0 and i < len(list) and i == int(i) else null
