// AUTO-GENERATED from Godot class documentation.
// Manual overrides applied from typings-overrides/*.d.ts

/** Abstract base class for layered texture RD types. */
declare abstract class TextureLayeredRD extends TextureLayered {
  private __is_TextureLayeredRD: true;
  /** The RID of the texture object created on the {@link RenderingDevice}. */
  texture_rd_rid: RID;
  set_texture_rd_rid(value: RID): void;
  get_texture_rd_rid(): RID;
}

declare namespace TextureLayeredRD {
  export type LayeredType = _GDNativeEnums.TextureLayered.LayeredType;
  export type DeepDuplicateMode = _GDNativeEnums.Resource.DeepDuplicateMode;
  export type ConnectFlags = _GDNativeEnums.Object.ConnectFlags;
}
