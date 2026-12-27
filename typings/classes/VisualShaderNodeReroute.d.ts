// AUTO-GENERATED from Godot class documentation.
// Manual overrides applied from typings-overrides/*.d.ts

/** A node that allows rerouting a connection within the visual shader graph. */
declare class VisualShaderNodeReroute extends VisualShaderNode {
  private __is_VisualShaderNodeReroute: true;
  /** An internal property, not documented by Godot. */
  port_type: VisualShaderNode.PortType;

  /** Returns the port type of the reroute node. */
  get_port_type(): VisualShaderNode.PortType;
}

declare namespace VisualShaderNodeReroute {
  export type PortType = _GDNativeEnums.VisualShaderNode.PortType;
  export type DeepDuplicateMode = _GDNativeEnums.Resource.DeepDuplicateMode;
  export type ConnectFlags = _GDNativeEnums.Object.ConnectFlags;
}
