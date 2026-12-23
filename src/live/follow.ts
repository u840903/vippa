import type { Follow, Sound } from './types.js';

/** The analysis step a modifier's follower walks, in seconds (the analysis runs 86 times a second). */
const STEP = 1 / 86;

/**
 * How strong a hit is `tau` seconds into a sound: each onset rises over `attack` and falls over
 * `release`; the strongest wins. A looping sound also sees the end of its previous pass.
 */
export function onsetLevel(
  onsets: readonly { t: number; strength: number }[],
  attack: number,
  release: number,
  tau: number,
  loop: number,
): number {
  let best = 0;
  const scan = (shift: number): void => {
    for (const o of onsets) {
      const d = tau - (o.t - shift);
      if (d < 0) break;
      if (d > attack + release) continue;
      const e =
        d < attack ? d / attack : release > 0 ? 1 - (d - attack) / release : d === 0 ? 1 : 0;
      if (o.strength * e > best) best = o.strength * e;
    }
  };
  scan(0);
  if (loop > 0 && tau < attack + release) scan(loop);
  return best;
}

/**
 * A modifier's signal `tau` seconds into `sound`: the analysis followed with `attack` and
 * `release` over a lookback of five times the longer one. A pure function of `tau`, so a frame
 * that is played, scrubbed or rendered gives the same number.
 */
export function follow(
  sound: Sound,
  f: Follow,
  attack: number,
  release: number,
  tau: number,
  loop: boolean,
): number {
  const dur = sound.duration;
  if (f === 'onset') return onsetLevel(sound.onsets, attack, release, tau, loop ? dur : 0);
  const at = (k: number): number => {
    if (k < 0) {
      if (!loop || dur <= 0) return 0;
      k = ((k % dur) + dur) % dur;
    }
    return sound.signal(f, k);
  };
  const lookback = 5 * Math.max(attack, release, STEP);
  const up = attack > 0 ? 1 - Math.exp(-STEP / attack) : 1;
  const down = release > 0 ? 1 - Math.exp(-STEP / release) : 1;
  let k = tau - lookback;
  let y = at(k);
  for (k += STEP; k <= tau + 1e-9; k += STEP) {
    const x = at(k);
    y += (x > y ? up : down) * (x - y);
  }
  return y;
}
