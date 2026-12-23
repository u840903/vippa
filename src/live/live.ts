import { copy, hooks, load, same, walk } from '../controls/state.js';
import { report } from '../core/control.js';
import type { Entry, Panel } from '../core/types.js';
import { internals, pausers } from '../core/types.js';
import { type Compiled, compile, fail, smoothstep } from './compile.js';
import { journeySection } from './journeys.js';
import { sceneSection } from './scenes.js';
import { type ModSettings, soundSection } from './sounds.js';
import type { Follow, Frame, Live, LiveDef, LiveOptions, Signals, Sound, Voice } from './types.js';

/** The analysis step a modifier's follower walks, in seconds (the analysis runs 86 times a second). */
const STEP = 1 / 86;
/** Seconds outgoing sounds fade over. */
const FADE_OUT = 0.05;
/** Seconds between updates of the driven controls and the readouts: the panel needn't redraw every frame. */
const SHOW_EVERY = 0.05;
const isNum = (x: unknown): x is number => typeof x === 'number';
const strengthOf = (name: string): string => `Sounds/${name}/strength`;

/**
 * How strong a hit is `tau` seconds into a sound: each onset rises over `attack` and falls over
 * `release`; the strongest wins. A looping sound also sees the end of its previous pass.
 */
function onsetLevel(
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
function follow(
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

/** Where a sound is: seconds into it, whether it loops past its end, and seconds since it stopped. */
interface Place {
  tau: number;
  loop: boolean;
  since: number;
}

interface Layer {
  sound: string;
  from: number;
  to: number;
}

/** The journey loaded: playing, paused, or ended. */
interface Run {
  name: string;
  c: Compiled;
  layers: Layer[];
  t: number;
  playing: boolean;
  ended: boolean;
  /** Waiting for its sounds to load: time stands still. */
  waiting: boolean;
  enter: number;
  /** The values before modifiers when it started: the fade-in starts from them. */
  snapshot: Map<string, unknown>;
  /** Values tried while paused, by path. */
  trial: Map<string, unknown>;
}

/** A sound playing on its own. */
interface Head {
  t: number;
  /** Stopped, its pushes fading out: seconds since. */
  since: number | null;
}

/**
 * Brings scenes, sounds and journeys to a panel: a Journeys section (a bar and a row per
 * journey), a Scenes section, and a Sounds section (a folder per sound, with its strength and
 * its modifiers). Call it after adding the controls, then `persist`. A piece that uses sounds or
 * journeys draws what `frame()` gives, once a frame: `live.frame().of(params)`.
 */
export function live(panel: Panel, def: LiveDef, options: LiveOptions = {}): Live {
  const section = internals(panel);
  const sounds = def.sounds ?? {};
  const journeys = def.journeys ?? {};
  const scenes = def.scenes ?? {};
  const icons = options.icons ?? {};
  const open = options.open ?? {};

  // Every modifier's target: a number control with a range, outside Sounds/. Checked before
  // anything is added, so a mistake leaves the panel as it was.
  const before = walk(section);
  for (const [name, s] of Object.entries(sounds)) {
    if (name.includes('/')) fail(`a sound's name can't hold "/": ${name}`);
    for (const m of s.modifiers) {
      const e = before.get(m.target);
      if (m.target.startsWith('Sounds/'))
        fail(`sound ${name} has a modifier on ${m.target}: sounds can't push sounds`);
      if (!e) fail(`sound ${name} has a modifier on ${m.target}, which no control has`);
      if (!(e as Entry).range)
        fail(
          `sound ${name} has a modifier on ${m.target}, which isn't a number with a min and max`,
        );
    }
  }
  const sv = soundSection(panel, sounds, { icon: icons.sounds, open: open.sounds }, (name) =>
    handle.sound(name, heads.get(name)?.since !== null),
  );
  const paths = walk(section);
  const entry = (path: string): Entry => paths.get(path) as Entry;
  const allowed = (path: string): boolean =>
    !path.startsWith('Sounds/') || /^Sounds\/[^/]+\/strength$/.test(path);
  // Every journey compiles now, so a mistake shows when the page loads.
  for (const [name, j] of Object.entries(journeys)) {
    compile(name, j, scenes, paths, (path) => entry(path).start, allowed);
    if (j.speed !== undefined && !(j.speed > 0)) fail(`journey ${name} has a speed of ${j.speed}`);
    if ((j.speed ?? 1) !== 1 && j.sounds?.length)
      fail(`journey ${name} has a speed and sounds: its audio can't play faster`);
    for (const s of j.sounds ?? []) {
      if (!Object.hasOwn(sounds, s.sound))
        fail(`journey ${name} plays ${s.sound}, which no sound has`);
    }
  }

  let run: Run | null = null;
  const speedOf = (name: string): number => journeys[name]?.speed ?? 1;
  const heads = new Map<string, Head>();
  const voices = new Map<string, Voice>();
  /** The audio clock: every sound shares one device. */
  const clockOf = Object.values(sounds)[0];

  const sc = sceneSection(
    panel,
    scenes,
    { key: options.key, storage: options.storage, icon: icons.scenes, open: open.scenes },
    () => interrupt(),
  );
  const jv = Object.keys(journeys).length
    ? journeySection(
        panel,
        journeys,
        { icon: icons.journeys, open: open.journeys },
        {
          pick(name) {
            if (run && !run.ended && run.name === name) toggle();
            else void handle.play(name).catch(report);
          },
          toggle,
          seek: (t) => handle.seek(t),
        },
      )
    : null;
  // Journeys, then Scenes, first in the panel; Sounds stays after the piece's own controls.
  const boxes = [jv?.box, sc.box, sv.box].filter((x) => x != null);
  section.body.prepend(...[jv?.box, sc.box].filter((x) => x != null).map((b) => b.element));

  const active = (): boolean => run !== null && !run.ended;
  /** Where an edit to a driven control goes while paused: a tried value. */
  const tryOn = (r: Run, path: string) => (v: unknown) => void r.trial.set(path, copy(v));

  /** The value before modifiers: tried, fading in, the journey's, or the base. */
  const pre = (path: string, render = false): unknown => {
    const r = run;
    if (!r || r.ended || !r.c.keys.has(path)) return entry(path).read();
    if (r.trial.has(path)) return r.trial.get(path);
    const v = r.c.value(path, r.t);
    if (!render && r.enter > 0 && r.t < r.enter && isNum(v)) {
      const from = r.snapshot.get(path);
      if (isNum(from)) return from + (v - from) * smoothstep(r.t / r.enter);
    }
    return v;
  };

  /** Where each sound is now: its journey layers, and its own playhead. */
  const places = (name: string, render: boolean): Place[] => {
    const out: Place[] = [];
    const s = sounds[name] as Sound;
    const dur = s.duration;
    const r = run;
    if (r && !r.ended && (r.playing || render)) {
      for (const l of r.layers) {
        if (l.sound !== name || r.t < l.from) continue;
        const end = Math.min(l.to, r.c.seconds);
        const t = Math.min(r.t, end);
        const tau = dur > 0 ? (t - l.from) % dur : 0;
        out.push({ tau, loop: t - l.from >= dur, since: r.t >= end ? r.t - end : 0 });
      }
    }
    const h = heads.get(name);
    const held = r !== null && !r.ended && !r.playing;
    if (h && !held && !render) {
      out.push({ tau: dur > 0 ? h.t % dur : 0, loop: h.t >= dur, since: h.since ?? 0 });
    }
    return out;
  };

  // --- one frame --------------------------------------------------------------
  const out = new Map<string, unknown>();
  const last = new Map<string, unknown>();
  const mirrors = new WeakMap<object, Record<string, unknown>>();
  const changed: string[] = [];
  let shownAt = -1;
  let now = 0;
  const frame: Frame = {
    of<T extends object>(obj: T): T {
      // The objects controls are bound to, so a nested one (params.field) is mirrored too.
      const bound = new Set<object>();
      for (const path of out.keys()) bound.add(entry(path).obj);
      const mirror = (o: object): Record<string, unknown> => {
        let m = mirrors.get(o);
        if (!m) {
          m = {};
          mirrors.set(o, m);
        }
        Object.assign(m, o);
        for (const [k, v] of Object.entries(o)) {
          if (v && typeof v === 'object' && bound.has(v)) m[k] = mirror(v);
        }
        for (const [path, v] of out) {
          const e = entry(path);
          if (e.obj === o) m[e.name] = v;
        }
        return m;
      };
      return mirror(obj) as T;
    },
    changed,
    get time() {
      return run ? run.t : null;
    },
  };

  /** Combines the layers: values before modifiers, then every sound's push, clamped once. */
  const evaluate = (render: boolean): Frame => {
    out.clear();
    if (run && !run.ended) for (const path of run.c.keys) out.set(path, pre(path, render));
    const show = !render && now - shownAt >= SHOW_EVERY;
    if (show) shownAt = now;
    // per target: the product of `times`, the sum of `add`, and the `to`s in order
    const push = new Map<string, { times: number; add: number; to: [number, number][] }>();
    for (const [name, s] of Object.entries(sounds)) {
      const view = sv.views.get(name);
      if (!view) continue;
      const strength = Number(pre(strengthOf(name), render)) || 0;
      const where = places(name, render);
      view.mods.forEach((m: ModSettings, i) => {
        const target = s.modifiers[i]?.target as string;
        let env = 0;
        for (const p of where) {
          const fade = p.since > 0 ? (m.release > 0 ? Math.max(0, 1 - p.since / m.release) : 0) : 1;
          if (fade > 0)
            env = Math.max(env, fade * follow(s, m.follows, m.attack, m.release, p.tau, p.loop));
        }
        const amount = strength * m.amount * env;
        const acc = push.get(target) ?? { times: 1, add: 0, to: [] };
        push.set(target, acc);
        if (m.mode === 'times') acc.times *= 1 + amount;
        else if (m.mode === 'add') acc.add += amount;
        else acc.to.push([m.amount, env * strength]);
        if (show) {
          const text =
            m.mode === 'times'
              ? `×${(1 + amount).toFixed(2)}`
              : m.mode === 'add'
                ? `${amount < 0 ? '−' : '+'}${Math.abs(amount).toFixed(2)}`
                : `→ ${m.amount} · ${Math.round(env * strength * 100)}%`;
          view.say(i, `→ ${target}  ${text}`);
        }
      });
    }
    for (const [target, acc] of push) {
      const e = entry(target);
      let v = Number(out.has(target) ? out.get(target) : e.read());
      v = v * acc.times + acc.add;
      for (const [amount, k] of acc.to) v += (amount - v) * k;
      const [lo, hi] = e.range as [number, number];
      out.set(target, Math.min(hi, Math.max(lo, v)));
    }
    changed.length = 0;
    for (const [path, e] of paths) {
      const s = e.snap(out.has(path) ? out.get(path) : e.read());
      if (!Object.is(s, last.get(path))) {
        if (last.has(path)) changed.push(path);
        last.set(path, s);
      }
    }
    if (show && run && !run.ended) {
      const r = run;
      for (const path of r.c.keys) {
        entry(path).drive(copy(pre(path)), r.playing ? undefined : tryOn(r, path));
      }
    }
    if (!render) jv?.show(run?.name ?? null, !!(run?.playing && !run.ended), run?.t ?? 0);
    return frame;
  };

  // --- sound --------------------------------------------------------------
  /** Starts, stops and sets the volume of every voice, from where each sound should be. */
  const syncVoices = (): void => {
    const want = new Map<string, [Sound, number, number]>();
    const r = run;
    if (r && !r.ended && r.playing && !r.waiting) {
      r.layers.forEach((l, i) => {
        if (r.t < l.from || r.t >= Math.min(l.to, r.c.seconds)) return;
        const s = sounds[l.sound] as Sound;
        want.set(`j${i}`, [
          s,
          s.duration > 0 ? (r.t - l.from) % s.duration : 0,
          Number(pre(strengthOf(l.sound))) || 0,
        ]);
      });
    }
    const held = r !== null && !r.ended && !r.playing;
    for (const [name, h] of heads) {
      if (h.since !== null || held) continue;
      const s = sounds[name] as Sound;
      want.set(`f${name}`, [
        s,
        s.duration > 0 ? h.t % s.duration : 0,
        Number(pre(strengthOf(name))) || 0,
      ]);
    }
    for (const [key, v] of voices) {
      if (!want.has(key)) {
        v.stop(FADE_OUT);
        voices.delete(key);
      }
    }
    for (const [key, [s, offset, gain]] of want) {
      let v = voices.get(key);
      if (!v) {
        if (s.duration <= 0 || s.clock() === null) continue;
        v = s.play(offset);
        voices.set(key, v);
      }
      v.gain(gain);
    }
  };
  /** Fades out the voices whose key starts with `prefix`, or only the one keyed `exact`. */
  const stopVoices = (prefix: string, exact = false): void => {
    for (const [key, v] of voices) {
      if (exact ? key === prefix : key.startsWith(prefix)) {
        v.stop(FADE_OUT);
        voices.delete(key);
      }
    }
  };

  // --- time -----------------------------------------------------------------
  let lastStamp = -1;
  let lastClock: number | null = null;
  let drift = 0;
  /**
   * Seconds since the previous frame: `dt`, or the frame clock (0 for a second call in the same
   * frame). While the audio runs, time follows it: a small drift is taken up a tenth a frame, so
   * motion stays smooth, and more than 0.1 s at once.
   */
  const step = (dt?: number): number => {
    const stamp = Number(document.timeline?.currentTime ?? performance.now());
    let s =
      dt !== undefined
        ? Math.max(0, dt)
        : lastStamp < 0
          ? 0
          : Math.min(0.1, Math.max(0, stamp - lastStamp) / 1000);
    lastStamp = stamp;
    const clock = clockOf?.clock() ?? null;
    if (clock !== null && lastClock !== null) {
      drift += clock - lastClock - s;
      const fix = Math.abs(drift) > 0.1 ? drift : drift * 0.1;
      drift -= fix;
      s += fix;
    } else drift = 0;
    lastClock = clock;
    return Math.max(0, s);
  };

  // --- journeys ---------------------------------------------------------------
  /** Unlocks the driven controls and sets their base to `value(path)`, silently. */
  const settle = (r: Run, value: (path: string) => unknown): void => {
    for (const path of r.c.keys) {
      const e = entry(path);
      const v = copy(value(path));
      e.drive(undefined);
      load(e, v, false);
    }
    r.ended = true;
    r.playing = false;
    r.trial.clear();
    stopVoices('j');
    panel.refresh();
    jv?.show(r.name, false, r.t);
  };
  /** Ends the journey where it is: its values stay, unsaved. */
  function interrupt(): void {
    const r = run;
    if (!r || r.ended) return;
    r.trial.clear();
    const at = new Map([...r.c.keys].map((path) => [path, pre(path)]));
    settle(r, (path) => at.get(path));
  }
  const start = (name: string, playing: boolean): Run => {
    const j = journeys[name];
    if (!j) return fail(`no journey named ${name}`);
    interrupt();
    const c = compile(name, j, scenes, paths, (path) => entry(path).read(), allowed);
    const layers = (j.sounds ?? []).map((s) => ({
      sound: s.sound,
      from: s.from ?? 0,
      to: s.to ?? j.seconds,
    }));
    // A sound playing on its own that the journey plays is the journey's now.
    for (const l of layers) {
      if (heads.delete(l.sound)) {
        stopVoices(`f${l.sound}`, true);
        sv.views.get(l.sound)?.playing(false);
      }
    }
    const r: Run = {
      name,
      c,
      layers,
      t: 0,
      playing,
      ended: false,
      waiting: false,
      enter: j.enter ?? 0.5,
      snapshot: new Map([...c.keys].map((path) => [path, copy(entry(path).read())])),
      trial: new Map(),
    };
    run = r;
    shownAt = -1;
    for (const path of c.keys)
      entry(path).drive(copy(pre(path)), playing ? undefined : tryOn(r, path));
    panel.refresh();
    jv?.show(name, playing, 0);
    return r;
  };
  function toggle(): void {
    if (run && !run.ended && run.playing) handle.pause();
    else void handle.play().catch(report);
  }
  const wake = (): void => {
    for (const s of Object.values(sounds)) s.wake?.();
  };

  const handle: Live = {
    frame(dt) {
      const s = step(dt);
      now += s;
      const r = run;
      if (r && !r.ended && r.playing && !r.waiting) {
        r.t += s * speedOf(r.name);
        if (r.t >= r.c.seconds) {
          if (journeys[r.name]?.loop && r.c.seconds > 0) {
            r.t %= r.c.seconds;
            r.enter = 0;
          } else {
            r.t = r.c.seconds;
            settle(r, (path) => r.c.value(path, r.c.seconds));
          }
        }
      }
      const held = r !== null && !r.ended && !r.playing;
      for (const [name, h] of heads) {
        if (h.since !== null) {
          h.since += s;
          if (h.since > 5) heads.delete(name);
        } else if (!held) h.t += s;
      }
      evaluate(false);
      syncVoices();
      return frame;
    },
    at(t) {
      if (!run) return fail('at() needs a journey: call cue(name) first');
      // An ended journey settled its values: cue it again, as seek() does.
      const r = run.ended ? start(run.name, false) : run;
      r.t = Math.min(Math.max(0, t), r.c.seconds);
      return evaluate(true);
    },
    async ready() {
      await Promise.all(Object.values(sounds).map((s) => s.load()));
    },
    async play(name) {
      wake();
      if (name === undefined) {
        const r = run;
        if (r && !r.ended) {
          r.trial.clear();
          r.playing = true;
          for (const path of r.c.keys) entry(path).drive(copy(pre(path)));
          jv?.show(r.name, true, r.t);
          return;
        }
        name = r?.name ?? Object.keys(journeys)[0];
        if (name === undefined) return;
      }
      const r = start(name, true);
      r.waiting = true;
      try {
        await Promise.all(r.layers.map((l) => (sounds[l.sound] as Sound).load()));
      } catch (error) {
        // Its sounds didn't load: it waits, paused at its start, instead of playing silent.
        if (run === r) handle.pause();
        throw error;
      } finally {
        r.waiting = false;
      }
    },
    pause() {
      const r = run;
      if (!r || r.ended || !r.playing) return;
      r.playing = false;
      stopVoices('');
      for (const path of r.c.keys) entry(path).drive(copy(pre(path)), tryOn(r, path));
      shownAt = -1;
      jv?.show(r.name, false, r.t);
    },
    seek(t) {
      let r = run;
      // Before any journey, the bar shows the first one: seeking cues it, as play() would.
      const first = Object.keys(journeys)[0];
      if (!r) {
        if (first === undefined) return;
        r = start(first, false);
      } else if (r.ended) r = start(r.name, false);
      r.t = Math.min(Math.max(0, t), r.c.seconds);
      r.trial.clear();
      stopVoices('j');
      shownAt = -1;
      jv?.show(r.name, r.playing, r.t);
    },
    stop: () => interrupt(),
    cue(name) {
      start(name, false);
    },
    set(name) {
      sc.set(name);
    },
    sound(name, play) {
      if (!Object.hasOwn(sounds, name)) fail(`no sound named ${name}`);
      const r = run;
      if (play && r && !r.ended && r.layers.some((l) => l.sound === name)) return; // the journey's
      const h = heads.get(name);
      if (play) {
        wake();
        if (!h || h.since !== null) heads.set(name, { t: 0, since: null });
      } else if (h && h.since === null) {
        h.since = 0;
        stopVoices(`f${name}`, true);
      }
      sv.views.get(name)?.playing(play);
    },
    signal(name) {
      const s = sounds[name];
      const zero: Signals = { level: 0, bass: 0, mid: 0, treble: 0, onset: 0 };
      if (!s) return zero;
      const p = places(name, false).find((x) => x.since === 0);
      if (!p) return zero;
      return {
        level: s.signal('level', p.tau),
        bass: s.signal('bass', p.tau),
        mid: s.signal('mid', p.tau),
        treble: s.signal('treble', p.tau),
        onset: onsetLevel(s.onsets, 0.005, 0.25, p.tau, p.loop ? s.duration : 0),
      };
    },
    async mix({ seconds, sampleRate = 48000 }) {
      const r = run;
      if (!r) return fail('mix() needs a journey: call cue(name) first');
      await handle.ready();
      const ctx = new OfflineAudioContext(
        2,
        Math.max(1, Math.ceil(seconds * sampleRate)),
        sampleRate,
      );
      const RATE = 60;
      for (const l of r.layers) {
        const end = Math.min(l.to, r.c.seconds, seconds);
        if (end <= l.from) continue;
        const path = strengthOf(l.sound);
        const gain = new Float32Array(Math.max(2, Math.ceil((end - l.from) * RATE) + 1));
        for (let k = 0; k < gain.length; k++) {
          const t = l.from + k / RATE;
          const v = r.c.keys.has(path)
            ? r.c.value(path, Math.min(t, r.c.seconds))
            : entry(path).read();
          gain[k] = Number(v) || 0;
        }
        (sounds[l.sound] as Sound).mix(ctx, l.from, 0, end - l.from, gain, RATE);
      }
      return ctx.startRendering();
    },
    get journey() {
      return run?.name ?? null;
    },
    sections: {
      ...(jv && { journeys: jv.box }),
      ...(sc.box && { scenes: sc.box }),
      ...(sv.box && { sounds: sv.box }),
    },
    get speed() {
      const name = run?.name ?? Object.keys(journeys)[0];
      return name === undefined ? 1 : speedOf(name);
    },
    get playing() {
      return run !== null && !run.ended && run.playing;
    },
    dispose() {
      interrupt();
      stopVoices('');
      heads.clear();
      hooks.delete(section.root);
      pausers.get(section.root)?.delete(pauser);
      for (const b of boxes) b.dispose();
    },
  };

  // --- Copy ---------------------------------------------------------------------
  const fmt = (v: unknown): string =>
    isNum(v)
      ? String(Math.round(v * 1e4) / 1e4)
      : typeof v === 'string'
        ? JSON.stringify(v)
        : JSON.stringify(v);
  const copyText = (): string => {
    const blocks: string[] = [];
    const scene = sc.matching() ?? sc.chosen;
    const lines: string[] = [];
    for (const [path, e] of walk(section)) {
      if (path.startsWith('Sounds/')) continue;
      const ref = scene ? sc.target(scene, path, e) : e.start;
      if (!same(e, ref)) lines.push(`  ${path}: ${fmt(e.read())}`);
    }
    const head = scene
      ? sc.matching() && !lines.length
        ? `scene ${scene}`
        : `custom over scene ${scene}`
      : 'values';
    blocks.push(`${head} (saved):\n${lines.join('\n') || '  (no changes)'}`);
    for (const [name, view] of sv.views) {
      const ls: string[] = [];
      if (view.level.strength !== 1) ls.push(`  strength: ${fmt(view.level.strength)}`);
      view.mods.forEach((m, i) => {
        const d = view.defs[i];
        if (!d) return;
        const diffs = (['follows', 'mode', 'amount', 'attack', 'release'] as const)
          .filter((k) => m[k] !== d[k])
          .map((k) => `${k} ${fmt(d[k])} → ${fmt(m[k])}`);
        if (diffs.length) ls.push(`  → ${d.target}: ${diffs.join(', ')}`);
      });
      if (ls.length) blocks.push(`sound '${name}' (saved):\n${ls.join('\n')}`);
    }
    const r = run;
    if (r && !r.ended && !r.playing && r.trial.size) {
      const mark = [...r.c.marks].reverse().find((m) => m.at <= r.t) ?? r.c.marks[0];
      const near = mark
        ? `, after the keyframe at ${fmt(mark.at)} s${mark.scene ? ` (${mark.scene})` : ''}`
        : '';
      const ls = [...r.trial].map(
        ([path, v]) => `  ${path} ${fmt(r.c.value(path, r.t))} → ${fmt(v)}`,
      );
      blocks.push(`journey '${r.name}' at ${r.t.toFixed(1)} s${near} (trial):\n${ls.join('\n')}`);
    }
    return blocks.join('\n');
  };
  hooks.set(section.root, { playing: active, interrupt, copy: copyText });
  jv?.show(null, false, 0);
  // A toolbar's Pause pauses a playing journey, and Play resumes it.
  let resume = false;
  const pauser = (paused: boolean): void => {
    if (paused) {
      resume = !!run && run.playing && !run.ended;
      if (resume) handle.pause();
    } else if (resume) {
      resume = false;
      void handle.play().catch(report);
    }
  };
  const set = pausers.get(section.root) ?? new Set();
  pausers.set(section.root, set.add(pauser));
  return handle;
}
