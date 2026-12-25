// AUTO-GENERATED from Godot class documentation.
// Manual overrides applied from typings-overrides/*.d.ts

/** A 4D vector constant to be used within the visual shader graph. */
declare class VisualShaderNodeVec4Constant extends VisualShaderNodeConstant {
  private __is_VisualShaderNodeVec4Constant: true;
  /** A 4D vector (represented as a {@link Quaternion}) constant which represents the state of this node. */
  constant: Quaternion;
  /** An internal property, not documented by Godot. */
  constant_v4: Vector4;
  set_constant(value: Quaternion | Basis): void;
  get_constant(): Quaternion;
}

declare namespace VisualShaderNodeVec4Constant {
  export type PortType = _GDNativeEnums.VisualShaderNode.PortType;
  export type DeepDuplicateMode = _GDNativeEnums.Resource.DeepDuplicateMode;
  export type ConnectFlags = _GDNativeEnums.Object.ConnectFlags;
}
