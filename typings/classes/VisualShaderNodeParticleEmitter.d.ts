// AUTO-GENERATED from Godot class documentation.
// Manual overrides applied from typings-overrides/*.d.ts

/** A base class for particle emitters. */
declare abstract class VisualShaderNodeParticleEmitter extends VisualShaderNode {
  private __is_VisualShaderNodeParticleEmitter: true;
  /**
   * If `true`, the result of this emitter is projected to 2D space. By default it is `false` and meant for use in 3D space.
   */
  mode_2d: boolean;
  set_mode_2d(value: boolean): void;
  is_mode_2d(): boolean;
}

declare namespace VisualShaderNodeParticleEmitter {
  export type PortType = _GDNativeEnums.VisualShaderNode.PortType;
  export type DeepDuplicateMode = _GDNativeEnums.Resource.DeepDuplicateMode;
  export type ConnectFlags = _GDNativeEnums.Object.ConnectFlags;
}
