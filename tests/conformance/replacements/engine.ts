import { gives, same, type Checks } from './check.ts';

const BYTES = 'const b = PackedByteArray([3, 1, 2]);';
const NOW =
  "Time.get_datetime_dict_from_system()['year'] == Time.get_datetime_string_from_system().split('-')[0]!.to_int()";

/** Of Godot alone: JavaScript has no clock, network or files here. */
export const ENGINE: Checks = {
  li_new_date: gives(true, NOW),
  li_date_getters: gives(
    [true, true],
    `return [${NOW}, Time.get_datetime_dict_from_unix_time(0)['month'] == 1];`,
  ),
  li_date_getters_utc: same(
    't: int',
    'const d = new Date(t * 1000); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];',
    "const d = Time.get_datetime_dict_from_unix_time(t); return [d['year'], d['month'], d['day'], d['weekday'], d['hour'], d['minute'], d['second']];",
    ['0', '1709208000', '-1', '4102444800'],
  ),
  li_date_static_now: gives(
    [true, true],
    'return [Time.get_unix_time_from_system() > 1.7e9, Time.get_ticks_msec() > 0];',
  ),
  li_date_number: gives(true, 'Time.get_unix_time_from_system() > 1.7e9'),
  li_date_static_parse: same(
    's: string',
    'Date.parse(s) / 1000',
    'Time.get_unix_time_from_datetime_string(s)',
    [
      "'2024-02-29T12:00:00Z'",
      "'1970-01-01'",
      "'1969-12-31T23:59:59Z'",
      "'2024-02-29T12:00:00+02:00'",
    ],
    { "'2024-02-29T12:00:00+02:00'": 1709208000 },
  ),
  li_date_static_utc: same(
    'y: int, m: int, d: int',
    'Date.UTC(y, m - 1, d) / 1000',
    'Time.get_unix_time_from_datetime_dict({ year: y, month: m, day: d })',
    ['2024, 1, 31', '1970, 1, 1', '2024, 2, 29', '1969, 12, 31'],
  ),
  li_date_text: gives(
    true,
    "Time.get_datetime_string_from_system().length() == '2024-02-29T12:00:00'.length()",
  ),
  li_date_to_iso_string: same(
    't: int',
    'new Date(t * 1000).toISOString().slice(0, 19)',
    'Time.get_datetime_string_from_unix_time(t)',
    ['0', '1709208000', '-1'],
  ),
  li_date_to_json: same(
    't: int',
    'new Date(t * 1000).toJSON().slice(0, 19)',
    'Time.get_datetime_string_from_unix_time(t)',
    ['0', '1709208000', '-1'],
  ),
  // As far as the local time is behind UTC, in minutes.
  li_date_get_timezone_offset: gives(
    true,
    "const utc = Time.get_unix_time_from_datetime_string(Time.get_datetime_string_from_system(true)); const local = Time.get_unix_time_from_datetime_string(Time.get_datetime_string_from_system()); return -(Time.get_time_zone_from_system()['bias'] as int) == roundi((utc - local) / 60.0);",
  ),
  li_temporal_now: gives(
    [true, true],
    `return [${NOW}, Time.get_unix_time_from_system() > 1.7e9];`,
  ),
  li_temporal_instant: gives(true, 'Time.get_unix_time_from_system() > 1.7e9'),
  li_temporal_plain_date: gives(
    [2024, 3, 1],
    "const d = Time.get_date_dict_from_unix_time(1709208000 + 86400); return [d['year'], d['month'], d['day']];",
  ),
  li_temporal_plain_time: gives(
    [12, 30],
    "const d = Time.get_time_dict_from_unix_time(1709209800); return [d['hour'], d['minute']];",
  ),
  li_temporal_plain_date_time: gives(
    [2024, 12, 4],
    "const d = Time.get_datetime_dict_from_datetime_string('2024-02-29T12:30:00', true); return [d['year'], d['hour'], d['weekday']];",
  ),
  li_temporal_zoned_date_time: gives(
    true,
    "Time.get_time_zone_from_system()['bias'] != null",
  ),
  li_performance_now: gives(
    true,
    'const start = Time.get_ticks_usec(); return Time.get_ticks_usec() >= start;',
  ),
  li_console_time: gives(
    true,
    'const start = Time.get_ticks_usec(); return Time.get_ticks_usec() - start >= 0;',
  ),

  li_new_uint8_array: gives(
    [3, 2, 5],
    `${BYTES} b.append(261); return [b[0], b[2], b[3]];`,
  ),
  li_new_int8_array: gives(
    [255],
    'const b = PackedByteArray([-1]); return [b[0]];',
  ),
  li_new_uint8_clamped_array: gives(
    [255, 0],
    'const b = PackedByteArray([clampi(300, 0, 255), clampi(-5, 0, 255)]); return [b[0], b[1]];',
  ),
  li_new_int16_array: gives(
    [-32768, 40000],
    'const p = PackedInt32Array([-32768, 40000]); return [p[0], p[1]];',
  ),
  li_new_uint16_array: gives(
    [65535],
    'const p = PackedInt32Array([65535]); return [p[0]];',
  ),
  li_new_int32_array: gives(
    [-2147483648],
    'const p = PackedInt32Array([-2147483648]); return [p[0]];',
  ),
  li_new_uint32_array: gives(
    [4294967295],
    'const p = PackedInt64Array([4294967295]); return [p[0]];',
  ),
  li_new_big_int64_array: gives(
    [-4294967296],
    'const p = PackedInt64Array([-4294967296]); return [p[0]];',
  ),
  li_new_big_uint64_array: gives(
    [-1],
    'const p = PackedInt64Array([-1]); return [p[0]];',
  ),
  li_new_float16_array: gives(
    [1.5],
    'const p = PackedFloat32Array([1.5]); return [p[0]];',
  ),
  li_new_float32_array: same(
    'x: float',
    'new Float32Array([x])[0]',
    'return PackedFloat32Array([x])[0];',
    ['1.5', '0.1', '1e10', '-0.3'],
  ),
  li_new_float64_array: same(
    'x: float',
    'x',
    'return PackedFloat64Array([x])[0];',
    ['1.5', '0.1', '1e300'],
  ),
  li_typed_array_make: gives(
    [1, 2],
    'const b = PackedByteArray([1, 2]); return [b[0], b[1]];',
  ),
  li_typed_array_length: gives(3, `${BYTES} return b.size();`),
  li_typed_array_callbacks: gives(
    [6, 2, 4],
    `${BYTES} return Array(b).map((x: int) => x * 2);`,
  ),
  li_typed_array_search: gives(
    [true, 1, 2, 2],
    `${BYTES} return [b.has(1), b.find(1), b.rfind(2), b[-1]];`,
  ),
  li_typed_array_change: gives(
    [
      [2, 1, 3],
      [1, 2, 3],
      [7, 7, 7],
    ],
    `${BYTES} const out: any[] = []; b.reverse(); out.append(Array(b)); b.sort(); out.append(Array(b)); b.fill(7); out.append(Array(b)); return out;`,
  ),
  li_typed_array_copy: gives(
    [[1, 2], 3],
    `${BYTES} const c = b.slice(1); const copy = Array(c); c.append(9); return [copy, b.size()];`,
  ),
  li_uint8_array_base64: gives(
    ['AwEC', 3],
    `${BYTES} const text = Marshalls.raw_to_base64(b); return [text, Marshalls.base64_to_raw(text)[0]];`,
  ),
  li_uint8_array_hex: gives(
    ['030102', 3],
    `${BYTES} const text = b.hex_encode(); return [text, text.hex_decode()[0]];`,
  ),
  li_new_array_buffer: gives(
    [8, 0],
    'const b = PackedByteArray(); b.resize(8); return [b.size(), b[7]];',
  ),
  li_array_buffer_byte_length: gives(3, `${BYTES} return b.size();`),
  li_array_buffer_slice: gives([1, 2], `${BYTES} return Array(b.slice(1));`),
  li_array_buffer_resizing: gives(
    [3, 1, 2, 0],
    `${BYTES} b.resize(4); return Array(b);`,
  ),
  li_new_data_view: gives(
    [1, 256],
    'const s = new StreamPeerBuffer(); s.big_endian = true; s.put_16(1); const b = PackedByteArray(Array(s.data_array)); return [b[1], b.decode_s16(0)];',
  ),
  li_data_view_getters: gives(
    [-2, 1.5],
    'const b = PackedByteArray(); b.resize(8); b.encode_s32(0, -2); b.encode_float(4, 1.5); return [b.decode_s32(0), b.decode_float(4)];',
  ),
  li_data_view_setters: gives(
    [1, 0, 0, 0],
    'const b = PackedByteArray(); b.resize(4); b.encode_s32(0, 1); return Array(b);',
  ),
  li_atomics_values: gives(
    1,
    'const m = new Mutex(); let n: int = 0; m.lock(); n += 1; m.unlock(); return n;',
  ),
  li_atomics_waiting: gives(
    true,
    'const s = new Semaphore(); s.post(); s.wait(); return !s.try_wait();',
  ),
  li_new_shared_array_buffer: gives(
    true,
    'const m = new Mutex(); return m.try_lock();',
  ),
  li_text_encoder: gives(
    [4, 195],
    "return ['é€'.to_utf8_buffer().size() - 1, 'é'.to_utf8_buffer()[0]];",
  ),
  li_text_decoder: gives(
    ['é😀', 'AB'],
    "return ['é😀'.to_utf8_buffer().get_string_from_utf8(), PackedByteArray([65, 66]).get_string_from_utf8()];",
  ),
  li_atob: gives(
    ['YcOp', 'aé'],
    "return [Marshalls.utf8_to_base64('aé'), Marshalls.base64_to_utf8('YcOp')];",
  ),
  li_blob: gives(3, `${BYTES} return b.size();`),
  li_buffer: gives(3, `${BYTES} return b.size();`),
  li_crypto_random_uuid: gives(
    32,
    'return new Crypto().generate_random_bytes(16).hex_encode().length();',
  ),
  li_crypto_get_random_values: gives(
    4,
    'return new Crypto().generate_random_bytes(4).size();',
  ),
  li_crypto_subtle: gives(
    ['ba7816bf', true, true, true],
    "return ['abc'.sha256_text().left(8), new HashingContext() != null, new AESContext() != null, new Crypto() != null];",
  ),

  li_console_log: gives(null, "prints('a', 1); print('a', 1); return null;"),
  li_console_error: gives(null, "printerr('a'); return null;"),
  li_console_info: gives(null, "print('a'); return null;"),
  li_console_debug: gives(
    null,
    "print_debug('a'); print_verbose('a'); return null;",
  ),
  li_console_trace: gives(null, 'print_stack(); return null;'),
  li_console_warn: gives(null, "push_warning('a'); return null;"),
  li_console_assert: gives(null, "assert(true, 'a'); return null;"),
  li_error_message: gives(
    'File not found',
    'return error_string(Error.ERR_FILE_NOT_FOUND);',
  ),
  li_error_stack: gives(true, 'print_stack(); return get_stack().size() >= 0;'),
  li_queue_microtask: gives(
    [1, 2],
    'const seen: int[] = []; const f = () => { seen.append(2); }; f.call_deferred(); seen.append(1); await this.wait(); return seen;',
  ),
  li_set_timeout: gives(
    true,
    'const n = new Node(); (Engine.get_main_loop() as SceneTree).root.add_child(n); const timer = n.get_tree()!.create_timer(0.1); await timer.timeout; n.free(); return timer.time_left <= 0;',
  ),
  li_set_interval: gives(
    0.5,
    'const t = new Timer(); t.wait_time = 0.5; const time = t.wait_time; t.free(); return time;',
  ),
  li_clear_timeout: gives(
    true,
    'const t = new Timer(); t.stop(); const ok = t.is_stopped(); t.free(); return ok;',
  ),
  li_request_animation_frame: gives(
    false,
    'const n = new Node(); this._process(0.1); n.set_process(false); const on = n.is_processing(); n.free(); return on;',
    '  _process(_delta: float): void {}',
  ),
  li_url_search_params: gives(
    'a=1&b=x%20y',
    "return new HTTPClient().query_string_from_dict({ a: 1, b: 'x y' });",
  ),
  li_fetch: gives(
    true,
    "const r = new HTTPRequest(); const ok = r.has_signal('request_completed'); r.free(); return ok;",
  ),
  li_request: gives(
    true,
    "const r = new HTTPRequest(); const ok = r.has_signal('request_completed'); r.free(); return ok;",
  ),
  li_web_socket: gives(true, 'return new WebSocketPeer() != null;'),
  li_worker: gives(
    [true, true],
    'const seen: int[] = []; const t = new Thread(); t.start(() => 5); const x = t.wait_to_finish(); const id = WorkerThreadPool.add_task(() => { seen.append(1); }); WorkerThreadPool.wait_for_task_completion(id); return [x == 5, seen.size() == 1];',
  ),
  li_local_storage: gives(
    'v',
    "const c = new ConfigFile(); c.set_value('s', 'k', 'v'); c.save('user://li_test.cfg'); const d = new ConfigFile(); d.load('user://li_test.cfg'); const there = FileAccess.file_exists('user://li_test.cfg'); DirAccess.remove_absolute('user://li_test.cfg'); return there ? d.get_value('s', 'k') : null;",
  ),
  li_process: gives(
    [true, true],
    "return [OS.get_environment('PATH') != '', OS.get_cmdline_user_args().size() >= 0];",
  ),
  li_require: gives(
    false,
    "return FileAccess.file_exists('res://not_there.txt');",
  ),
  li_eval: gives(
    3,
    "const e = new Expression(); e.parse('1 + 2'); return e.execute();",
  ),
  li_intl_plural_rules: gives(
    ['one', 'many'],
    "return [this.tr_n('one', 'many', 1), this.tr_n('one', 'many', 2)];",
  ),
  li_intl_locale: gives(true, "return TranslationServer.get_locale() != '';"),
  li_new_weak_ref: gives(true, 'return weakref(this).get_ref() == this;'),
  li_weak_ref_deref: gives(
    [true, true],
    'let o: RefCounted | null = new RefCounted(); const r = weakref(o); const before = r.get_ref() != null; o = null; return [before, r.get_ref() == null];',
  ),
  li_new_weak_map: gives(
    5,
    "this.set_meta('hp', 5); return this.get_meta('hp');",
  ),
  li_new_finalization_registry: gives(
    ['gone'],
    "const seen: string[] = []; const o = new Node(); o.tree_exiting.connect(() => { seen.append('gone'); }); (Engine.get_main_loop() as SceneTree).root.add_child(o); o.free(); this._notification(0); return Object.NOTIFICATION_PREDELETE == 1 ? seen : null;",
    '  _notification(_what: int): void {}',
  ),
  li_symbol_dispose: gives(
    [false, true],
    'const a = new Node(); a.free(); const b = new Node(); b.queue_free(); return [is_instance_valid(a), b.is_queued_for_deletion()];',
  ),
  li_new_proxy: gives(
    ['score', 7],
    "this.set('score', 7); const score = this.get('score'); return [this.name_read, score];",
    "  name_read: any = null; kept: any = null;\n  _get(property: StringName): unknown { if (property != 'score') return null; this.name_read = property; return this.kept; }\n  _set(property: StringName, value: unknown): boolean { if (property != 'score') return false; this.kept = value; return true; }",
  ),
  li_object_constructor: gives(true, 'return this.get_script() != null;'),
  li_new_error: gives(7, 'return Error.ERR_FILE_NOT_FOUND;'),
};
