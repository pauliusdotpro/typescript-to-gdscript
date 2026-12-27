class_name TypedPlaces
extends RefCounted

enum Mode { IDLE, RUN }

# A float to start with: later whole numbers have to stay fractional.
var speed: float = 200.0
static var zoom: float = 1.5
var count = 3
# Nothing in a dictionary has a type hint, so the values bring theirs.
var waves: Array = [{
	"count": 1,
	"interval": 1.0,
	"ids": Array([1, 2], TYPE_INT, "", null),
}]
var rows: Array[Array] = [Array([1, 2], TYPE_FLOAT, "", null)]
var drops: Dictionary[String, Dictionary] = {
	"slime": Dictionary({
	"gel": 1,
}, TYPE_STRING, "", null, TYPE_INT, "", null),
}
signal hit(amount: float, ids: Array[int])

func half(value: float = 1.5):
	return value / 2

func average(...values: Array) -> float:
	return float(values[0]) / values.size()

func places(scores: Dictionary[String, int], on_done: Callable):
	var wave = {
		"count": int(self.count),
		"interval": float(self.count),
		"ids": Array([], TYPE_INT, "", null),
	}
	wave.interval = -3.0
	self.average(1.0, float(scores.get("a")))
	self.hit.emit(3.0, Array([1], TYPE_INT, "", null))
	on_done.call(Array([1, 2], TYPE_INT, "", null))
	var pick: Dictionary[String, int] = Dictionary({
		"a": 1,
	}, TYPE_STRING, "", null, TYPE_INT, "", null) if self.count > 1 else Dictionary({}, TYPE_STRING, "", null, TYPE_INT, "", null)
	var interval = self.waves[0].get("interval")
	interval = 5.0
	return [wave, pick, interval]

# Every value of the enum returns, which GDScript doesn't see.
func name_of(mode: Mode) -> String:
	match mode:
		TypedPlaces.Mode.IDLE:
			return "idle"
		TypedPlaces.Mode.RUN:
			return "run"
	return [][0] # never reached

func scopes(scores: Dictionary[String, int]):
	var sum: int = 0
	var i = 0
	while i < 2:
		sum += i
		i += 1
	var i2 = 5
	while i2 < 7:
		sum += i2
		i2 += 1
	for _unused in range(2):
		sum += 1
	# Godot sees an untyped array here, and nothing else can be in it.
	for name: String in scores.keys():
		print(name)
	var zero: int = 0
	return float(sum) / zero if zero != 0 else sum
