class_name EngineLists
extends Line2D

func make() -> Line2D:
	return Line2D.new()

func with_origin(line: Line2D) -> Vector2:
	var _points = line.points
	_points.append(Vector2(0, 0))
	line.points = _points
	return Vector2(1, 1)

# The engine hands out a copy, so the change is written back.
func changed(line: Line2D, shortcut: Shortcut, event: InputEvent):
	var _points = line.points
	_points.append(Vector2(1, 2))
	line.points = _points
	var _points2 = line.points
	_points2[0] = Vector2(3, 4)
	line.points = _points2
	var _points3 = line.points
	_points3[0].y += 5
	line.points = _points3
	var _points4 = self.points
	_points4.remove_at(self.points.size() - 1)
	self.points = _points4
	var _make = self.make()
	var _points5 = _make.points
	_points5.append(Vector2(1, 2))
	_make.points = _points5
	var _with_origin = self.with_origin(line)
	var _points6 = line.points
	_points6.append(_with_origin)
	line.points = _points6
	var _events = shortcut.events
	_events.append(event)
	shortcut.events = _events
	if line.points.size() > 1:
		var _points7 = line.points
		_points7.clear()
		line.points = _points7

# Your own arrays are shared.
var trail: PackedVector2Array = PackedVector2Array()

func own():
	self.trail.append(Vector2(1, 2))
	var points = self.points
	points.append(Vector2(1, 2))
	self.points = points

