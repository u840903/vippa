import type { Sound, Voice } from './types.js';

/** Seconds outgoing sounds fade over. */
const FADE_OUT = 0.05;

/** A sound that should be heard now. */
export interface Wanted {
  sound: Sound;
  /** Seconds into the sound. */
  offset: number;
  gain: number;
}

export interface Voices {
  /** Starts and stops voices so exactly `want` plays, by key, each at its volume. */
  sync(want: ReadonlyMap<string, Wanted>): void;
  /** Fades out the voices whose key `gone` picks, by default all. */
  stop(gone?: (key: string) => boolean): void;
}

export function createVoices(): Voices {
  const voices = new Map<string, Voice>();
  const stop = (gone: (key: string) => boolean = () => true): void => {
    for (const [key, voice] of voices) {
      if (!gone(key)) continue;
      voice.stop(FADE_OUT);
      voices.delete(key);
    }
  };
  return {
    stop,
    sync(want) {
      stop((key) => !want.has(key));
      for (const [key, { sound, offset, gain }] of want) {
        let voice = voices.get(key);
        if (!voice) {
          if (sound.duration <= 0 || sound.clock() === null) continue;
          voice = sound.play(offset);
          voices.set(key, voice);
        }
        voice.gain(gain);
      }
    },
  };
}
