// AUTO-GENERATED from Godot class documentation.
// Manual overrides applied from typings-overrides/*.d.ts

/** {@link AudioStream} that includes sub-streams and plays them back like a playlist. */
declare class AudioStreamPlaylist extends AudioStream {
  private __is_AudioStreamPlaylist: true;
  /**
   * Fade time used when a stream ends, when going to the next one. Streams are expected to have an extra bit of audio after the end to help with fading.
   */
  fade_time: float;
  /**
   * If `true`, the playlist will loop, otherwise the playlist will end when the last stream is finished.
   */
  loop: boolean;
  /** If `true`, the playlist will shuffle each time playback starts and each time it loops. */
  shuffle: boolean;
  /** Amount of streams in the playlist. */
  stream_count: int;
  /** An internal property, not documented by Godot. */
  stream_0: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_1: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_2: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_3: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_4: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_5: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_6: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_7: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_8: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_9: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_10: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_11: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_12: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_13: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_14: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_15: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_16: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_17: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_18: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_19: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_20: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_21: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_22: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_23: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_24: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_25: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_26: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_27: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_28: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_29: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_30: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_31: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_32: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_33: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_34: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_35: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_36: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_37: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_38: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_39: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_40: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_41: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_42: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_43: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_44: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_45: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_46: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_47: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_48: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_49: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_50: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_51: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_52: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_53: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_54: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_55: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_56: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_57: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_58: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_59: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_60: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_61: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_62: AudioStream | null;
  /** An internal property, not documented by Godot. */
  stream_63: AudioStream | null;
  set_fade_time(value: float): void;
  get_fade_time(): float;
  set_loop(value: boolean): void;
  has_loop(): boolean;
  set_shuffle(value: boolean): void;
  get_shuffle(): boolean;
  set_stream_count(value: int): void;
  get_stream_count(): int;

  /** Returns the BPM of the playlist, which can vary depending on the clip being played. */
  get_bpm(): float;
  /** Returns the stream at playback position index. */
  get_list_stream(stream_index: int): AudioStream | null;
  /** Sets the stream at playback position index. */
  set_list_stream(stream_index: int, audio_stream: AudioStream | null): void;

  /** Maximum amount of streams supported in the playlist. */
  static readonly MAX_STREAMS: int;
}

declare interface AudioStreamPlaylist extends _GDGetClassStaticProps<typeof AudioStreamPlaylist> {}

declare namespace AudioStreamPlaylist {
  export type DeepDuplicateMode = _GDNativeEnums.Resource.DeepDuplicateMode;
  export type ConnectFlags = _GDNativeEnums.Object.ConnectFlags;
}
