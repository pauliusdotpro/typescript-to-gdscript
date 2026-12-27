import type { Area } from '../feature.ts';
import { featuresOf, type Entry, type Refused } from '../library-names.ts';

const missing = (name: string) => `Cannot find name '${name}'`;
const A = 'const a = new Uint8Array([3, 1, 2]);';
const B = 'const b = new ArrayBuffer(8);';
const R = 'const b = new ArrayBuffer(8, { maxByteLength: 16 });';
const VIEW = 'const view = new DataView(new ArrayBuffer(16));';
const S = 'const b = new SharedArrayBuffer(8);';
const I = 'const i = new Int32Array(new SharedArrayBuffer(8));';

const make = (
  name: string,
  note: string,
  more: Partial<Refused> = { test262: [name] },
): Entry => ({
  use: `new ${name}(2).length`,
  says: missing(name),
  note,
  ...more,
});
const inTest262 = (use: string, test262: string): Entry => ({
  use,
  test262: [test262],
});

/** The accessors of `DataView` that test262 has an entry for. */
const IN_TEST262 = /^(get(Float(32|64)|Int(8|16|32)|Uint(16|32))|setUint8)$/;
const accessor = (name: string, use: string): Entry => ({
  use: `${VIEW} ${use}`,
  ...(IN_TEST262.test(name) && { test262: [`DataView.prototype.${name}`] }),
});
const accessors = Object.fromEntries(
  [
    'Int8',
    'Uint8',
    'Int16',
    'Uint16',
    'Int32',
    'Uint32',
    'BigInt64',
    'BigUint64',
    'Float16',
    'Float32',
    'Float64',
  ].flatMap((type) => {
    const value = type.startsWith('Big') ? 'BigInt(1)' : '1';
    return [
      [
        `get${type}`,
        accessor(`get${type}`, `return view.get${type}(0) != null;`),
      ],
      [
        `set${type}`,
        accessor(
          `set${type}`,
          `view.set${type}(0, ${value}); return view.byteLength;`,
        ),
      ],
    ];
  }),
) as Record<string, Entry>;
const atomics = (use: string, more: Partial<Refused> = {}): Entry => ({
  use: `${I} return ${use};`,
  test262: ['Atomics'],
  ...more,
});

export const libraryBinary: Area = {
  title: 'Typed arrays and binary data',
  section: 'library',
  features: {
    ...featuresOf('TypedArray', {
      says: missing('Uint8Array'),
      constructors: {
        Uint8Array: make('Uint8Array', 'Use `PackedByteArray([1, 2])`.'),
        Int8Array: make(
          'Int8Array',
          'Use `PackedByteArray`, whose bytes have no sign.',
        ),
        Uint8ClampedArray: make(
          'Uint8ClampedArray',
          'Use `PackedByteArray`, and `clampi(x, 0, 255)`.',
        ),
        Int16Array: make('Int16Array', 'Use `PackedInt32Array`.'),
        Uint16Array: make('Uint16Array', 'Use `PackedInt32Array`.'),
        Int32Array: make('Int32Array', 'Use `PackedInt32Array`.'),
        Uint32Array: make('Uint32Array', 'Use `PackedInt64Array`.'),
        BigInt64Array: make('BigInt64Array', 'Use `PackedInt64Array`.', {}),
        BigUint64Array: make(
          'BigUint64Array',
          'Use `PackedInt64Array`, whose numbers have a sign.',
          {},
        ),
        Float16Array: make('Float16Array', 'Use `PackedFloat32Array`.', {
          js: false,
          test262: ['Float16Array'],
        }),
        Float32Array: make('Float32Array', 'Use `PackedFloat32Array`.'),
        Float64Array: make('Float64Array', 'Use `PackedFloat64Array`.'),
      },
      rows: {
        li_typed_array_make: {
          name: '`TypedArray.from()` and `of()`',
          note: 'Use `PackedByteArray([1, 2])`.',
          of: /^(from|of)$/,
        },
        li_typed_array_memory: {
          name: '`buffer`, `byteLength`, `byteOffset` and `BYTES_PER_ELEMENT` of a typed array',
          of: /^(buffer|byte\w+|BYTES_\w+)$/,
        },
        li_typed_array_callbacks: {
          name: '`map()`, `filter()` and other methods with a callback of a typed array',
          note: 'Loop over the packed array, or make an array of it with `Array(packed)`.',
          of: /^(every|some|find\w*|forEach|map|filter|reduce\w*)$/,
        },
        li_typed_array_search: {
          name: '`includes()`, `indexOf()`, `lastIndexOf()` and `at()` of a typed array',
          note: 'Use `has()`, `find()`, `rfind()` and `p[-1]` of a packed array.',
          of: /^(includes|\w*[iI]ndexOf|at)$/,
        },
        li_typed_array_change: {
          name: '`fill()`, `reverse()`, `sort()`, `set()` and `copyWithin()` of a typed array',
          note: 'A packed array has `fill()`, `reverse()` and `sort()`, which return nothing.',
          of: /^(fill|reverse|sort|set|copyWithin)$/,
        },
        li_typed_array_copy: {
          name: '`slice()`, `subarray()`, `with()` and `toSorted()` of a typed array',
          note: 'Use `slice()` of a packed array, which always copies.',
          of: /^(slice|subarray|with|toReversed|toSorted)$/,
        },
        li_typed_array_iterators: {
          name: '`keys()`, `values()` and `entries()` of a typed array',
          note: 'Loop over the packed array itself.',
          of: /^(keys|values|entries|Symbol.iterator)$/,
        },
        li_typed_array_text: {
          name: '`join()` and `toString()` of a typed array',
          of: /^(join|toString|toLocaleString|valueOf)$/,
        },
      },
      statics: {
        from: 'Uint8Array.from([1, 2]).length',
        of: 'Uint8Array.of(1, 2).length',
        BYTES_PER_ELEMENT: 'Uint8Array.BYTES_PER_ELEMENT',
      },
      members: {
        length: {
          use: `${A} return a.length;`,
          name: '`length` of a typed array',
          note: 'Use `size()` of a packed array.',
          test262: ['TypedArray'],
        },
        buffer: `${A} return a.buffer != null;`,
        byteLength: `${A} return a.byteLength;`,
        byteOffset: `${A} return a.byteOffset;`,
        BYTES_PER_ELEMENT: `${A} return a.BYTES_PER_ELEMENT;`,
        map: `${A} return a.map((x: int) => x * 2).length;`,
        filter: `${A} return a.filter((x: int) => x > 1).length;`,
        reduce: `${A} return a.reduce((sum: int, x: int) => sum + x);`,
        reduceRight: `${A} return a.reduceRight((sum: int, x: int) => sum - x);`,
        forEach: `${A} a.forEach((x: int) => { print(x); }); return 1;`,
        every: `${A} return a.every((x: int) => x > 0);`,
        some: `${A} return a.some((x: int) => x > 1);`,
        find: `${A} return a.find((x: int) => x > 1);`,
        findIndex: `${A} return a.findIndex((x: int) => x > 1);`,
        findLast: inTest262(
          `${A} return a.findLast((x: int) => x > 1);`,
          'array-find-from-last',
        ),
        findLastIndex: inTest262(
          `${A} return a.findLastIndex((x: int) => x > 1);`,
          'array-find-from-last',
        ),
        includes: `${A} return a.includes(1);`,
        indexOf: `${A} return a.indexOf(1);`,
        lastIndexOf: `${A} return a.lastIndexOf(1);`,
        at: inTest262(`${A} return a.at(-1);`, 'TypedArray.prototype.at'),
        fill: `${A} return a.fill(0).length;`,
        reverse: `${A} return a.reverse().length;`,
        sort: inTest262(
          `${A} return a.sort().length;`,
          'stable-typedarray-sort',
        ),
        set: `${A} a.set([7], 1); return a[1];`,
        copyWithin: `${A} return a.copyWithin(0, 1).length;`,
        slice: `${A} return a.slice(1).length;`,
        subarray: `${A} return a.subarray(1).length;`,
        with: inTest262(
          `${A} return a.with(0, 9).length;`,
          'change-array-by-copy',
        ),
        toReversed: inTest262(
          `${A} return a.toReversed().length;`,
          'change-array-by-copy',
        ),
        toSorted: inTest262(
          `${A} return a.toSorted().length;`,
          'change-array-by-copy',
        ),
        keys: `${A} return a.keys().next().value;`,
        values: `${A} return a.values().next().value;`,
        entries: `${A} return a.entries().next().value;`,
        'Symbol.iterator': `${A} return a[Symbol.iterator]().next().value;`,
        join: `${A} return a.join('-');`,
        toString: `${A} return a.toString();`,
        toLocaleString: `${A} return a.toLocaleString();`,
        valueOf: `${A} return a.valueOf().length;`,
      },
    }),
    ...featuresOf('Uint8Array', {
      says: missing('Uint8Array'),
      rows: {
        li_uint8_array_base64: {
          name: '`Uint8Array.fromBase64()` and `toBase64()`',
          note: 'Use `Marshalls.base64_to_raw(text)` and `Marshalls.raw_to_base64(bytes)`.',
          of: /Base64/,
        },
        li_uint8_array_hex: {
          name: '`Uint8Array.fromHex()` and `toHex()`',
          note: 'Use `text.hex_decode()`, and `hex_encode()` of a `PackedByteArray`.',
          of: /Hex/,
        },
      },
      statics: {
        fromBase64: {
          use: "Uint8Array.fromBase64('AQI=').length",
          test262: ['uint8array-base64'],
          js: false,
        },
        fromHex: {
          use: "Uint8Array.fromHex('0102').length",
          test262: ['uint8array-base64'],
          js: false,
        },
      },
      members: {
        toBase64: {
          use: `${A} return a.toBase64();`,
          test262: ['uint8array-base64'],
          js: false,
        },
        setFromBase64: {
          use: `${A} a.setFromBase64('AQI='); return a[0];`,
          test262: ['uint8array-base64'],
          js: false,
        },
        toHex: {
          use: `${A} return a.toHex();`,
          test262: ['uint8array-base64'],
          js: false,
        },
        setFromHex: {
          use: `${A} a.setFromHex('0102'); return a[0];`,
          test262: ['uint8array-base64'],
          js: false,
        },
      },
    }),
    ...featuresOf('ArrayBuffer', {
      says: missing('ArrayBuffer'),
      constructors: {
        ArrayBuffer: {
          use: 'new ArrayBuffer(8).byteLength',
          note: 'Use `PackedByteArray` and its `resize(n)`.',
          test262: ['ArrayBuffer'],
        },
      },
      statics: { isView: 'ArrayBuffer.isView(1)' },
      rows: {
        li_array_buffer_resizing: {
          name: '`resize()`, `resizable` and `maxByteLength` of an `ArrayBuffer`',
          note: 'Use `resize(n)` of a `PackedByteArray`.',
          of: /^(resiz\w+|maxByteLength)$/,
        },
        li_array_buffer_transfers: {
          name: '`transfer()`, `transferToFixedLength()` and `detached` of an `ArrayBuffer`',
          of: /^(transfer\w*|detached)$/,
        },
      },
      members: {
        byteLength: {
          use: `${B} return b.byteLength;`,
          note: 'Use `size()` of a `PackedByteArray`.',
        },
        slice: {
          use: `${B} return b.slice(1).byteLength;`,
          note: 'Use `slice()` of a `PackedByteArray`.',
        },
        resize: inTest262(
          `${R} b.resize(16); return b.byteLength;`,
          'resizable-arraybuffer',
        ),
        resizable: inTest262(
          `${R} return b.resizable;`,
          'resizable-arraybuffer',
        ),
        maxByteLength: inTest262(
          `${R} return b.maxByteLength;`,
          'resizable-arraybuffer',
        ),
        transfer: inTest262(
          `${B} return b.transfer(4).byteLength;`,
          'arraybuffer-transfer',
        ),
        transferToFixedLength: inTest262(
          `${B} return b.transferToFixedLength().byteLength;`,
          'arraybuffer-transfer',
        ),
        detached: {
          use: `${B} return b.detached;`,
          test262: [
            'arraybuffer-transfer',
            'align-detached-buffer-semantics-with-web-reality',
          ],
        },
      },
    }),
    ...featuresOf('DataView', {
      says: missing('DataView'),
      constructors: {
        DataView: {
          use: `${VIEW} return view.byteLength;`,
          note: 'Use `PackedByteArray`, or a `StreamPeerBuffer`, whose `big_endian` sets the order of the bytes.',
          test262: ['DataView'],
        },
      },
      rows: {
        li_data_view_getters: {
          name: '`DataView.prototype.getInt32()` and the other getters',
          note: 'Use `decode_s32(offset)` and the like of a `PackedByteArray`, which put the low byte first.',
          of: /^get/,
        },
        li_data_view_setters: {
          name: '`DataView.prototype.setInt32()` and the other setters',
          note: 'Use `encode_s32(offset, x)` and the like of a `PackedByteArray`, which put the low byte first.',
          of: /^set/,
        },
        li_data_view_memory: {
          name: '`buffer`, `byteLength` and `byteOffset` of a `DataView`',
          of: /^b/,
        },
      },
      members: {
        ...accessors,
        buffer: `${VIEW} return view.buffer != null;`,
        byteLength: `${VIEW} return view.byteLength;`,
        byteOffset: `${VIEW} return view.byteOffset;`,
      },
    }),
    ...featuresOf('SharedArrayBuffer', {
      says: missing('SharedArrayBuffer'),
      constructors: {
        SharedArrayBuffer: {
          use: `${S} return b.byteLength;`,
          note: 'Threads share arrays; guard them with a `Mutex`.',
          test262: ['SharedArrayBuffer'],
        },
      },
      rows: {
        li_shared_array_buffer_members: {
          name: '`grow()`, `slice()` and the other members of a `SharedArrayBuffer`',
          of: /./,
        },
      },
      members: {
        byteLength: `${S} return b.byteLength;`,
        slice: `${S} return b.slice(1).byteLength;`,
        growable: inTest262(`${S} return b.growable;`, 'resizable-arraybuffer'),
        maxByteLength: inTest262(
          `${S} return b.maxByteLength;`,
          'resizable-arraybuffer',
        ),
        grow: inTest262(
          'const b = new SharedArrayBuffer(8, { maxByteLength: 16 }); b.grow(16); return b.byteLength;',
          'resizable-arraybuffer',
        ),
      },
    }),
    ...featuresOf('Atomics', {
      says: missing('Atomics'),
      rows: {
        li_atomics_waiting: {
          name: '`Atomics.wait()`, `waitAsync()`, `notify()` and `pause()`',
          note: 'Use a `Semaphore`: `wait()` in the one thread, `post()` in the other.',
          of: /^(wait|notify|pause)/,
        },
        li_atomics_values: {
          name: '`Atomics.load()`, `store()`, `add()` and the like',
          note: 'Guard a shared value with a `Mutex`.',
          of: /./,
        },
      },
      statics: {
        load: atomics('Atomics.load(i, 0)'),
        store: atomics('Atomics.store(i, 0, 5)'),
        add: atomics('Atomics.add(i, 0, 5)'),
        sub: atomics('Atomics.sub(i, 0, 5)'),
        and: atomics('Atomics.and(i, 0, 5)'),
        or: atomics('Atomics.or(i, 0, 5)'),
        xor: atomics('Atomics.xor(i, 0, 5)'),
        exchange: atomics('Atomics.exchange(i, 0, 1)'),
        compareExchange: atomics('Atomics.compareExchange(i, 0, 0, 1)'),
        isLockFree: atomics('Atomics.isLockFree(4)'),
        wait: atomics('Atomics.wait(i, 0, 0, 1)', { js: false }),
        waitAsync: atomics('Atomics.waitAsync(i, 0, 0, 1) != null', {
          test262: ['Atomics.waitAsync'],
          js: false,
        }),
        notify: atomics('Atomics.notify(i, 0, 1)'),
        pause: {
          use: 'Atomics.pause() == null',
          test262: ['Atomics.pause'],
          js: false,
        },
      },
    }),
  },
};
