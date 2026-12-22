import { analyse, featuresAt } from './analyse.js';
import type { AudioSource, Loaded, LoadOptions, Track } from './types.js';

/** A file's own name, or the last part of a URL's path, decoded when it can be. */
const nameOf = (input: string | URL | Blob | ArrayBuffer): string => {
  if (input instanceof File) return input.name;
  if (typeof input !== 'string' && !(input instanceof URL)) return '';
  const last = String(input).split(/[?#]/)[0]?.split('/').filter(Boolean).at(-1) ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last; // a stray % in the URL
  }
};

/**
 * A source that decodes an audio file: a URL, a `Blob` (such as a picked `File`) or an
 * `ArrayBuffer`, in any format the browser decodes (mp3, wav, ogg, …).
 */
export function fileSource(
  input: string | URL | Blob | ArrayBuffer,
  name?: string,
): AudioSource<never> {
  return {
    key: typeof input === 'string' || input instanceof URL ? String(input) : undefined,
    async load(context) {
      let bytes: ArrayBuffer;
      if (input instanceof ArrayBuffer)
        bytes = input.slice(0); // decoding detaches it
      else if (input instanceof Blob) bytes = await input.arrayBuffer();
      else {
        const response = await fetch(input);
        if (!response.ok) throw new Error(`vippa: ${input} answered ${response.status}`);
        bytes = await response.arrayBuffer();
      }
      return { buffer: await context.decodeAudioData(bytes), name: name ?? nameOf(input) };
    },
  };
}

/** A track from what a source loaded: analysed once, here. */
export function toTrack<S>(loaded: Loaded<S>): Track<S> {
  const analysis = analyse(loaded.buffer);
  return {
    buffer: loaded.buffer,
    duration: loaded.buffer.duration,
    name: loaded.name ?? '',
    onsets: analysis.onsets,
    at: (t) => featuresAt(analysis, t),
    state: (t) => loaded.state?.(t),
  };
}

/**
 * Loads and analyses a track without playing it, for a render: the same numbers at any time as
 * the music section gives while playing.
 */
export async function loadAudio<S>(
  source: AudioSource<S>,
  options: LoadOptions = {},
): Promise<Track<S>> {
  const context = new OfflineAudioContext(2, 1, options.sampleRate ?? 44100);
  return toTrack(await source.load(context));
}
