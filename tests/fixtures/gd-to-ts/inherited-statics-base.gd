class_name InheritedStaticsBase extends Node

enum State { IDLE, RUN }
enum { FIRST = 1 }
const LIMIT = 10
static var shared := 1

class Part extends RefCounted:
	enum Kind { A, B }
	var kind := Kind.A

static func make() -> int:
	return shared
