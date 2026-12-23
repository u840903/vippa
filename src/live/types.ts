import type { Folder } from '../core/types.js';

/** Values by control path, such as `Field/twist`. */
export type Values = Record<string, unknown>;

/** A named set of control values. */
export interface Scene {
  /** Values by control path. */
  values: Values;
  /** A line under the scene's name. */
  description?: string;
}

/**
 * How a keyframe fades in: the seconds before its time that the fade starts (0 is a cut), or
 * `'since'` to fade from the previous keyframe that names the same path.
 */
export type Fade = number | 'since';

/** A point on a journey: a scene, values, or both, reached at `at` seconds. */
export interface Keyframe {
  /** Seconds from the journey's start. */
  at: number;
  /** A scene's name: its values are reached at `at`. */
  scene?: string;
  /** Values by path, laid over the scene's. `null` goes back to the value the control had when the journey started. */
  values?: Values;
  /** Default: the journey's `fade`. */
  fade?: Fade;
  /** Shapes the fade; gets and returns 0 to 1. Default smoothstep. */
  ease?: (x: number) => number;
}

/** A sound a journey plays, from and to a time. */
export interface JourneySound {
  /** A name in `sounds`. */
  sound: string;
  /** Seconds from the journey's start. Default 0. */
  from?: number;
  /** Default: the journey's end. */
  to?: number;
}

/** A finite timeline from scene to scene, with sounds along the way. */
export interface Journey {
  /** Length in seconds. */
  seconds: number;
  /** A line under the journey's name. */
  description?: string;
  keyframes: Keyframe[];
  sounds?: JourneySound[];
  /** Seconds it fades in from the picture before it. Default 0.5; 0 cuts. */
  enter?: number;
  /** Default fade for keyframes. Default 0 (a cut). */
  fade?: Fade;
  /** Number paths that jump when a keyframe reaches them instead of fading, such as a count. */
  cut?: string[];
  /** Starts over at its end instead of ending, without the fade-in. Default false. */
  loop?: boolean;
  /**
   * How fast it plays: 100 runs a 24-hour journey in 14.4 minutes. Default 1. Not with `sounds`,
   * whose audio plays at its own speed.
   */
  speed?: number;
}

/** What a modifier follows in its sound, each 0–1. */
export type Follow = 'level' | 'bass' | 'mid' | 'treble' | 'onset';
/**
 * How a modifier pushes its control: `add` adds amount × signal, `times` multiplies by
 * 1 + amount × signal, and `to` moves the value toward amount as the signal rises.
 */
export type Mode = 'add' | 'times' | 'to';

/** A modifier: how a sound pushes one control. Its target is fixed; the rest can be tweaked. */
export interface Modifier {
  /** The path of a number control with a min and max. */
  target: string;
  follows: Follow;
  mode: Mode;
  amount: number;
  /** Seconds the push takes to rise. Default 0.01. */
  attack?: number;
  /** Seconds it takes to fall. Default 0.3. */
  release?: number;
}

/** A playing sound, as the driver starts and stops it. */
export interface Voice {
  /** Sets the volume, 0–1, with a short ramp so it doesn't crackle. */
  gain(value: number): void;
  /** Stops it, fading out over `fade` seconds. */
  stop(fade?: number): void;
}

/** What `live()` needs of a sound; `sound()` from `vippa/audio` makes one. */
export interface SoundPort {
  /** Loads and analyses the audio. Calling it again returns the same promise. */
  load(): Promise<void>;
  /** Seconds; 0 until loaded. */
  readonly duration: number;
  /** Every onset (a hit or note start), in time order, strength 0–1. Empty until loaded. */
  readonly onsets: readonly { t: number; strength: number }[];
  /** Loudness or a band (0–1) at `t` seconds into the sound. */
  signal(follow: Exclude<Follow, 'onset'>, t: number): number;
  /** The audio clock in seconds while it runs, else null. */
  clock(): number | null;
  /** Starts playing now, `offset` seconds in, looping. */
  play(offset: number): Voice;
  /** Resumes the audio device; called on a user's click, which browsers require. */
  wake?(): void;
  /**
   * Renders into `ctx`: starting at `when`, `offset` seconds in, for `length` seconds, looping,
   * with its volume following `gain` (one value per `1 / rate` seconds).
   */
  mix(
    ctx: OfflineAudioContext,
    when: number,
    offset: number,
    length: number,
    gain: Float32Array,
    rate: number,
  ): void;
}

/** A named sound: where its audio comes from, and its modifiers. */
export interface Sound extends SoundPort {
  readonly modifiers: readonly Modifier[];
}

export interface LiveDef {
  scenes?: Record<string, Scene>;
  sounds?: Record<string, Sound>;
  journeys?: Record<string, Journey>;
}

export interface LiveOptions {
  /** Storage key for the chosen scene, so Reset returns to it after a reload. */
  key?: string;
  /** Default `localStorage`. */
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  /** Icons before the sections' titles, such as `icon(Sparkles)` from `vippa/icon`. */
  icons?: { scenes?: Element; journeys?: Element; sounds?: Element };
  /** Whether each section starts open. Default: all open. */
  open?: { scenes?: boolean; journeys?: boolean; sounds?: boolean };
}

/** One sound's signals now, each 0–1, before strength and modifiers. */
export interface Signals {
  level: number;
  bass: number;
  mid: number;
  treble: number;
  onset: number;
}

/** What one `frame()` or `at()` gives. */
export interface Frame {
  /** What to draw: `obj` with every driven or pushed value in place, as a reused copy. */
  of<T extends object>(obj: T): T;
  /** Paths whose output changed since the previous frame. */
  readonly changed: readonly string[];
  /** The journey's time, or null when no journey is loaded. */
  readonly time: number | null;
}

export interface Live {
  /**
   * Advances time and combines the layers. `dt` defaults to the time since the previous frame.
   * While a sound plays, time follows the audio clock, so `dt` is corrected toward it; for a
   * fixed-step render, use `at(t)`.
   */
  frame(dt?: number): Frame;
  /** The frame at `t` seconds of the cued journey, for a render: no audio clock, no fade-in. */
  at(t: number): Frame;
  /** Resolves when every sound has loaded. */
  ready(): Promise<void>;
  /** Plays a journey from its start, or resumes the paused one. Resolves once it plays. */
  play(name?: string): Promise<void>;
  pause(): void;
  /** Moves the journey to `t` seconds, dropping tried values. */
  seek(t: number): void;
  /** Ends the journey where it is. */
  stop(): void;
  /** Loads a journey without playing it, at its start, for `at()`. */
  cue(name: string): void;
  /** Sets a scene quietly: not saved, and Reset doesn't move. */
  setScene(name: string): void;
  /** Plays a sound on its own, looping. */
  playSound(name: string): void;
  /** Stops a sound playing on its own. */
  stopSound(name: string): void;
  /** A sound's signals now (zeros while it isn't playing). */
  signal(name: string): Signals;
  /** Renders the cued journey's sounds for `seconds`, for a render's audio track. */
  mix(options: { seconds: number; sampleRate?: number }): Promise<AudioBuffer>;
  /** The journey playing or paused, or the last one played. */
  readonly journey: string | null;
  /** How fast the journey plays: its `speed`, or 1. */
  readonly speed: number;
  /**
   * The panel sections `live()` made, as folders, so a piece can open, close or remove them like
   * its own. A section with nothing in it isn't made.
   */
  readonly sections: {
    readonly journeys?: Folder;
    readonly scenes?: Folder;
    readonly sounds?: Folder;
  };
  readonly playing: boolean;
  dispose(): void;
}
