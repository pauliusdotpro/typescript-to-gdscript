class_name OrdinaryOrder
extends Node2D

# Everyday code: the converter sees that nothing in a line can change what the
# same line reads, so no line gets a variable in front of it.

class Bullet extends Node2D:
	var speed: float

	func _init(speed: float):
		self.speed = speed
		self.visibility_changed.connect(self.update)

	func update() -> void:
		self.rotation = self.speed

var bullets: Array[Bullet] = []
var velocity: Vector2 = Vector2.ZERO
var hp: int = 10
var target: Node2D = null
var scores: Dictionary[String, int] = {}

func reset() -> void:
	self.bullets = []
	self.velocity = Vector2.ZERO
	self.scores = {}
	self.target = null

func half_of_hp() -> float:
	return self.hp / 2.0

func way_to(node: Node2D) -> float:
	return self.position.distance_to(node.position)

func _process(delta: float):
	self.bullets.append(OrdinaryOrder.Bullet.new(self.half_of_hp()))
	self.bullets[0] = OrdinaryOrder.Bullet.new(1)
	self.position = (self.position + (self.velocity * delta))
	self.position.x += self.velocity.x * delta
	self.hp -= maxi(1, roundi(self.half_of_hp() * delta))
	self.scores["total"] = self.hp + self.bullets.size()
	self.velocity = self.velocity.limit_length(self.half_of_hp())
	if self.target and self.way_to(self.target) < self.half_of_hp():
		self.target.look_at(self.get_global_mouse_position())
	self.get_tree().call_group("enemies", "hit", self.hp)
	self.tree_exiting.connect(self.on_exit.bind(self.hp))
	print(self.hp, self.half_of_hp(), self.name, randf() * self.hp)

func on_exit(last: int) -> void:
	print(last)
