class_name JsonCollections
extends RefCounted

var scores: Dictionary[String, int] = {}
var ids: Array[int] = []

func load_saved():
	return _json_saved(JSON.parse_string("{}"))

func take(ids: Array[int]):
	self.ids = ids

func restore(saved):
	# Whoever calls it may have made it, with the types of its members.
	self.scores = saved.get("scores")
	self.ids = saved.get("ids")

func test():
	# Godot's JSON parser gives no element types, the cast does.
	var data = _json_saved(JSON.parse_string("{}"))
	self.scores = data.get("scores")
	self.take(data.get("ids"))
	var list: Array = _json_saved_array(JSON.parse_string("[]"))
	self.take(self.load_saved().get("ids"))
	var json = JSON.new()
	json.parse("{}")
	self.ids = (_json_saved(json.data)).get("ids")
	self.scores.assign(data.get("scores"))
	self.ids.assign(data.get("ids"))
	self.restore({
		"scores": Dictionary({
		"a": 1,
	}, TYPE_STRING, "", null, TYPE_INT, "", null),
		"ids": Array([1], TYPE_INT, "", null),
		"name": "x",
	})
	# Saved with its types by `store_var`.
	self.scores = (bytes_to_var(PackedByteArray())).get("scores")
	print(data.get("name"), list)

# Parsed JSON as `Saved`: JSON has only floats, and no typed arrays.
static func _json_saved(data):
	if data is Dictionary:
		if data.get("scores") is Dictionary:
			data["scores"] = Dictionary(data["scores"], TYPE_STRING, "", null, TYPE_INT, "", null)
		if data.get("ids") is Array:
			data["ids"] = Array(data["ids"], TYPE_INT, "", null)
	return data

# Parsed JSON as `Saved[]`: JSON has only floats, and no typed arrays.
static func _json_saved_array(data):
	if data is Array:
		for item in data:
			_json_saved(item)
	return data
