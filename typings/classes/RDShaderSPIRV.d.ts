// AUTO-GENERATED from Godot class documentation.
// Manual overrides applied from typings-overrides/*.d.ts

/**
 * SPIR-V intermediate representation as part of an {@link RDShaderFile} (used by {@link RenderingDevice}).
 */
declare class RDShaderSPIRV extends Resource {
  private __is_RDShaderSPIRV: true;
  /** The SPIR-V bytecode for the any hit shader stage. */
  get bytecode_any_hit(): PackedByteArray;
  set bytecode_any_hit(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the closest hit shader stage. */
  get bytecode_closest_hit(): PackedByteArray;
  set bytecode_closest_hit(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the compute shader stage. */
  get bytecode_compute(): PackedByteArray;
  set bytecode_compute(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the fragment shader stage. */
  get bytecode_fragment(): PackedByteArray;
  set bytecode_fragment(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the intersection shader stage. */
  get bytecode_intersection(): PackedByteArray;
  set bytecode_intersection(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the miss shader stage. */
  get bytecode_miss(): PackedByteArray;
  set bytecode_miss(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the ray generation shader stage. */
  get bytecode_raygen(): PackedByteArray;
  set bytecode_raygen(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the tessellation control shader stage. */
  get bytecode_tesselation_control(): PackedByteArray;
  set bytecode_tesselation_control(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the tessellation evaluation shader stage. */
  get bytecode_tesselation_evaluation(): PackedByteArray;
  set bytecode_tesselation_evaluation(value: PackedByteArray | Array<int>);
  /** The SPIR-V bytecode for the vertex shader stage. */
  get bytecode_vertex(): PackedByteArray;
  set bytecode_vertex(value: PackedByteArray | Array<int>);
  /**
   * The compilation error message for the any hit shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_any_hit: string;
  /**
   * The compilation error message for the closest hit shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_closest_hit: string;
  /**
   * The compilation error message for the compute shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_compute: string;
  /**
   * The compilation error message for the fragment shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_fragment: string;
  /**
   * The compilation error message for the intersection shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_intersection: string;
  /**
   * The compilation error message for the miss shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_miss: string;
  /**
   * The compilation error message for the ray generation shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_raygen: string;
  /**
   * The compilation error message for the tessellation control shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_tesselation_control: string;
  /**
   * The compilation error message for the tessellation evaluation shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_tesselation_evaluation: string;
  /**
   * The compilation error message for the vertex shader stage (set by the SPIR-V compiler and Godot). If empty, shader compilation was successful.
   */
  compile_error_vertex: string;

  /**
   * Equivalent to getting one of {@link bytecode_compute}, {@link bytecode_fragment}, {@link bytecode_tesselation_control}, {@link bytecode_tesselation_evaluation}, {@link bytecode_vertex}.
   */
  get_stage_bytecode(stage: RenderingDevice.ShaderStage): PackedByteArray;
  /**
   * Returns the compilation error message for the given shader `stage`. Equivalent to getting one of {@link compile_error_compute}, {@link compile_error_fragment}, {@link compile_error_tesselation_control}, {@link compile_error_tesselation_evaluation}, {@link compile_error_vertex}.
   */
  get_stage_compile_error(stage: RenderingDevice.ShaderStage): string;
  /**
   * Sets the SPIR-V `bytecode` for the given shader `stage`. Equivalent to setting one of {@link bytecode_compute}, {@link bytecode_fragment}, {@link bytecode_tesselation_control}, {@link bytecode_tesselation_evaluation}, {@link bytecode_vertex}.
   */
  set_stage_bytecode(stage: RenderingDevice.ShaderStage, bytecode: PackedByteArray | Array<unknown>): void;
  /**
   * Sets the compilation error message for the given shader `stage` to `compile_error`. Equivalent to setting one of {@link compile_error_compute}, {@link compile_error_fragment}, {@link compile_error_tesselation_control}, {@link compile_error_tesselation_evaluation}, {@link compile_error_vertex}.
   */
  set_stage_compile_error(stage: RenderingDevice.ShaderStage, compile_error: string | NodePath): void;
}

declare namespace RDShaderSPIRV {
  export type DeepDuplicateMode = _GDNativeEnums.Resource.DeepDuplicateMode;
  export type ConnectFlags = _GDNativeEnums.Object.ConnectFlags;
}
