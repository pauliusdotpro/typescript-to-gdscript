/**
 * Override: Global functions — adds generic type parameters to polymorphic functions.
 *
 * The overload for numbers comes first and is not generic: `T` would be the
 * type of the literal, and `let a = max(0, 5); a = 3` an error. What gives
 * back the kind it was given returns a `number`: `max(1, 2)` is an int.
 */
declare function abs(x: float): number;
declare function abs<
  T extends Vector2 | Vector2i | Vector3 | Vector3i | Vector4 | Vector4i,
>(x: T): T;

declare function ceil(x: float): number;
declare function ceil<
  T extends Vector2 | Vector2i | Vector3 | Vector3i | Vector4 | Vector4i,
>(x: T): T;

declare function clamp(value: float, min: float, max: float): number;
declare function clamp<
  T extends Vector2 | Vector2i | Vector3 | Vector3i | Vector4 | Vector4i,
>(value: T, min: T, max: T): T;

declare function floor(x: float): number;
declare function floor<
  T extends Vector2 | Vector2i | Vector3 | Vector3i | Vector4 | Vector4i,
>(x: T): T;

declare function lerp(from_: float, to: float, weight: float): float;
declare function lerp<
  T extends
    | Vector2
    | Vector3
    | Vector4
    | Color
    | Quaternion
    | Basis
    | Transform2D
    | Transform3D,
>(from_: T, to: T, weight: float): T;

declare function load<P extends keyof GodotResources>(
  path: P,
): GodotResources[P];
declare function load<T extends Resource = Resource>(path: string): T;

declare function max(...args: float[]): number;

declare function min(...args: float[]): number;

declare function preload<P extends keyof GodotResources>(
  path: P,
): GodotResources[P];
declare function preload<T extends Resource = Resource>(path: string): T;

declare function range(end: int): Array<int>;
declare function range(begin: int, end: int): Array<int>;
declare function range(begin: int, end: int, step: int): Array<int>;

declare function round(x: float): number;
declare function round<
  T extends Vector2 | Vector2i | Vector3 | Vector3i | Vector4 | Vector4i,
>(x: T): T;

declare function sign(x: float): number;
declare function sign<
  T extends Vector2 | Vector2i | Vector3 | Vector3i | Vector4 | Vector4i,
>(x: T): T;

declare function snapped(x: float, step: float): number;
declare function snapped<
  T extends Vector2 | Vector2i | Vector3 | Vector3i | Vector4 | Vector4i,
>(x: T, step: T): T;

declare function weakref<T extends GodotObject>(obj: T): WeakRef<T>;

declare function wrap(value: float, min: float, max: float): number;

declare function assert(condition: boolean, message?: string): void;

/** The first three arguments in any order, as GDScript reads them. */
declare function rpc(
  mode?: _GDRpcArgument,
  sync?: _GDRpcArgument,
  transfer_mode?: _GDRpcArgument,
  transfer_channel?: int,
): (target: any, context: any) => void;
