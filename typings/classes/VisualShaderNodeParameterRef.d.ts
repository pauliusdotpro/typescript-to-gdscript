// AUTO-GENERATED from Godot class documentation.
// Manual overrides applied from typings-overrides/*.d.ts

/** A reference to an existing {@link VisualShaderNodeParameter}. */
declare class VisualShaderNodeParameterRef extends VisualShaderNode {
  private __is_VisualShaderNodeParameterRef: true;
  /** The name of the parameter which this reference points to. */
  parameter_name: string;
  /** An internal property, not documented by Godot. */
  param_type: int;
  set_parameter_name(value: string | NodePath): void;
  get_parameter_name(): string;
}

declare namespace VisualShaderNodeParameterRef {
  export type PortType = _GDNativeEnums.VisualShaderNode.PortType;
  export type DeepDuplicateMode = _GDNativeEnums.Resource.DeepDuplicateMode;
  export type ConnectFlags = _GDNativeEnums.Object.ConnectFlags;
}
