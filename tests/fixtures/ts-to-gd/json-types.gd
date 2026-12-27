class_name JsonTypes
extends Node

var hp: int = 0

# One function per type gives the numbers and arrays the types they have here.
func load(text: String):
	return _json_save(JSON.parse_string(text))

func parts(raw, file: FileAccess):
	raw = JSON.parse_string(file.get_as_text())
	var save = _json_save(raw)
	var ids = _json_int_array(raw.ids)
	var shape = _json_shape(raw["shape"])
	self.hp = raw.hp # the hint converts it
	print(save, ids, shape, int(raw.level), raw.name)

# Nothing here comes from JSON.
func other(d: Dictionary):
	print(d.get("hp"), self.get_meta("ids"))

# Parsed JSON as `Save`: JSON has only floats, and no typed arrays.
static func _json_save(data):
	if data is Dictionary:
		for key in ["version", "hp", "best"]:
			if data.get(key) is float:
				data[key] = int(data[key])
		if data.get("items") is Array:
			for item in data["items"]:
				_json_item(item)
		if data.get("spawn") is Array:
			if data["spawn"].size() > 0:
				if data["spawn"][0] is float:
					data["spawn"][0] = int(data["spawn"][0])
			if data["spawn"].size() > 2:
				if data["spawn"][2] is float:
					data["spawn"][2] = int(data["spawn"][2])
		if data.get("scores") is Dictionary:
			data["scores"] = Dictionary(data["scores"], TYPE_STRING, "", null, TYPE_INT, "", null)
		if data.get("names") is Dictionary:
			var by_number := {}
			for key in data["names"]:
				by_number[_key(float(key))] = data["names"][key]
			data["names"] = by_number
		_json_save(data.get("parent"))
	return data

# Parsed JSON as `Item`: JSON has only floats, and no typed arrays.
static func _json_item(data):
	if data is Dictionary:
		if data.get("id") is float:
			data["id"] = int(data["id"])
		if data.get("tags") is Array:
			data["tags"] = Array(data["tags"], TYPE_STRING, "", null)
	return data

# The key of a whole number is an int, also when a float comes to it.
static func _key(number):
	return int(number) if number is float and number == int(number) else number

# Parsed JSON as `int[]`: JSON has only floats, and no typed arrays.
static func _json_int_array(data):
	if data is Array:
		data = Array(data, TYPE_INT, "", null)
	return data

# Parsed JSON as `Shape`: JSON has only floats, and no typed arrays.
static func _json_shape(data):
	if data is Dictionary:
		match data.get("kind"):
			"box":
				_json_kind_box(data)
	return data

# Parsed JSON as `{ kind: 'box'; r: int; }`: JSON has only floats, and no typed arrays.
static func _json_kind_box(data):
	if data is Dictionary:
		if data.get("r") is float:
			data["r"] = int(data["r"])
	return data
