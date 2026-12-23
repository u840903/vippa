/**
 * Returns what gives the seconds since its previous call: `dt`, or the frame clock (0 for a
 * second call in the same frame). While the audio runs, time follows `audio`, its clock: a small
 * drift is taken up a tenth a frame, so motion stays smooth, and more than 0.1 s at once.
 */
export function createClock(audio: () => number | null): (dt?: number) => number {
  let lastStamp = -1;
  let lastClock: number | null = null;
  let drift = 0;
  return (dt) => {
    const stamp = Number(document.timeline?.currentTime ?? performance.now());
    let s = 0;
    if (dt !== undefined) s = Math.max(0, dt);
    else if (lastStamp >= 0) s = Math.min(0.1, Math.max(0, stamp - lastStamp) / 1000);
    lastStamp = stamp;
    const clock = audio();
    if (clock !== null && lastClock !== null) {
      drift += clock - lastClock - s;
      const fix = Math.abs(drift) > 0.1 ? drift : drift * 0.1;
      drift -= fix;
      s += fix;
    } else drift = 0;
    lastClock = clock;
    return Math.max(0, s);
  };
}
