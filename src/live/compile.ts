import { accepts, copy } from '../controls/state.js';
import type { Entry } from '../core/types.js';
import type { Fade, Journey, Scene, Values } from './types.js';

/** Eases 0 to 1 with zero slope at both ends. */
export const smoothstep = (x: number): number => x * x * (3 - 2 * x);

export const isNum = (x: unknown): x is number => typeof x === 'number';

/** The path of a sound's strength. */
export const strengthOf = (name: string): string => `Sounds/${name}/strength`;
/** Whether a scene or keyframe may set `path`: under `Sounds/`, only a sound's strength. */
export const canSet = (path: string): boolean =>
  !path.startsWith('Sounds/') || /^Sounds\/[^/]+\/strength$/.test(path);

interface Segment {
  /** Keyframe time. */
  T: number;
  /** Fade start. */
  s: number;
  v: unknown;
  from: unknown;
  ease: (x: number) => number;
}

export interface Compiled {
  readonly seconds: number;
  /** Every path a keyframe names: the controls the journey drives. */
  readonly keys: ReadonlySet<string>;
  /** Keyframe times and the scene each names, in time order, for Copy. */
  readonly marks: readonly { at: number; scene?: string }[];
  /** The journey's value for `path` at `t`. */
  value(path: string, t: number): unknown;
}

/** Throws a `vippa:` error. */
export const fail = (message: string): never => {
  throw new Error(`vippa: ${message}`);
};

/**
 * Compiles a journey's keyframes against `paths` (every control, by path) and `rest`, the value
 * each path has before the journey reaches it.
 */
export function compile(
  name: string,
  def: Journey,
  scenes: Record<string, Scene>,
  paths: ReadonlyMap<string, Entry>,
  rest: (path: string) => unknown,
): Compiled {
  const { seconds } = def;
  if (!isNum(seconds) || !(seconds > 0)) fail(`journey ${name} needs a positive number of seconds`);
  const cut = new Set(def.cut ?? []);
  for (const path of cut)
    if (!paths.has(path)) fail(`journey ${name} cuts ${path}, which no control has`);

  const frames = (def.keyframes ?? [])
    .map((kf) => {
      let named: Values = {};
      if (kf.scene !== undefined) {
        const scene = scenes[kf.scene];
        if (!scene) fail(`journey ${name} names no scene ${kf.scene}`);
        named = (scene as Scene).values;
      }
      const values = new Map<string, unknown>();
      for (const [path, value] of Object.entries({ ...named, ...kf.values })) {
        const entry = paths.get(path);
        if (!entry) fail(`journey ${name} names ${path}, which no control has`);
        if (!canSet(path))
          fail(`journey ${name} names ${path}; under Sounds/ only a strength can be set`);
        if (value !== null && !accepts(entry as Entry, value))
          fail(`journey ${name} gives ${path} a value its control rejects`);
        values.set(path, value === null ? rest(path) : value);
      }
      return {
        at: kf.at,
        scene: kf.scene,
        values,
        fade: kf.fade ?? def.fade ?? 0,
        ease: kf.ease ?? smoothstep,
      };
    })
    .sort((a, b) => a.at - b.at);

  /** The value of a path at `t`, from its segments, or `restValue` before any has started. */
  const sample = (segs: Segment[], t: number, restValue: unknown): unknown => {
    for (let j = segs.length - 1; j >= 0; j--) {
      const g = segs[j] as Segment;
      if (t >= g.T) return g.v;
      if (g.s < t) {
        const from = g.from as number;
        return from + ((g.v as number) - from) * g.ease((t - g.s) / (g.T - g.s));
      }
    }
    return restValue;
  };

  const segments = new Map<string, Segment[]>();
  const rests = new Map<string, unknown>();
  for (const kf of frames) {
    for (const [path, v] of kf.values) {
      if (!rests.has(path)) rests.set(path, copy(rest(path)));
      const segs = segments.get(path) ?? [];
      segments.set(path, segs);
      const prev = segs[segs.length - 1];
      const fade: Fade = kf.fade;
      let s = fade === 'since' ? (prev ? prev.T : 0) : kf.at - fade;
      if (cut.has(path) || !isNum(v)) s = kf.at;
      const from = s < kf.at ? sample(segs, s, rests.get(path)) : v;
      if (!isNum(from)) s = kf.at;
      segs.push({ T: kf.at, s, v, from, ease: kf.ease });
    }
  }
  return {
    seconds,
    keys: new Set(segments.keys()),
    marks: frames.map(({ at, scene }) => ({ at, scene })),
    value(path, t) {
      const segs = segments.get(path);
      return segs ? sample(segs, t, rests.get(path)) : undefined;
    },
  };
}
