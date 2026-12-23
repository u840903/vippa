import { copy, hooks, load, walk } from '../controls/state.js';
import { report } from '../core/control.js';
import { internals, pausers } from '../core/registry.js';
import type { Entry, Panel } from '../core/types.js';
import { createClock } from './clock.js';
import { type Compiled, compile, fail, isNum, smoothstep, strengthOf } from './compile.js';
import { copyText } from './copy-text.js';
import { follow, onsetLevel } from './follow.js';
import { journeySection } from './journeys.js';
import { sceneSection } from './scenes.js';
import { type ModSettings, soundSection } from './sounds.js';
import type { Frame, Live, LiveDef, LiveOptions, Signals, Sound } from './types.js';
import { createVoices, type Wanted } from './voices.js';

/** Seconds between updates of the driven controls and the readouts: the panel needn't redraw every frame. */
const SHOW_EVERY = 0.05;
/** `t` seconds into a sound that loops every `duration` seconds; 0 until it has loaded. */
const wrap = (t: number, duration: number): number => (duration > 0 ? t % duration : 0);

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

/** What the sounds do to one control. */
interface Push {
  times: number;
  add: number;
  /** Each amount moved toward, and how far (0–1). */
  to: [amount: number, k: number][];
}

/** A modifier's push as its readout shows it: `amount` pushed, or `k` of the way for `to`. */
const pushText = (m: ModSettings, amount: number, k: number): string => {
  if (m.mode === 'times') return `×${(1 + amount).toFixed(2)}`;
  if (m.mode === 'add') return `${amount < 0 ? '−' : '+'}${Math.abs(amount).toFixed(2)}`;
  return `→ ${m.amount} · ${Math.round(k * 100)}%`;
};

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
    heads.get(name)?.since === null ? handle.stopSound(name) : handle.playSound(name),
  );
  const paths = walk(section);
  const entry = (path: string): Entry => paths.get(path) as Entry;
  // Every journey compiles now, so a mistake shows when the page loads.
  for (const [name, j] of Object.entries(journeys)) {
    compile(name, j, scenes, paths, (path) => entry(path).start);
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
  /** Keyed `j` and the layer's number for a journey's sounds, `f` and the name for one on its own. */
  const voices = createVoices();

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
            if (active()?.name === name) toggle();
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

  /** The journey playing or paused, if any. */
  const active = (): Run | null => (run && !run.ended ? run : null);
  /** Whether a journey is paused, which holds the sounds playing on their own too. */
  const held = (): boolean => active()?.playing === false;
  /** Shows the run on the journey bar. */
  const showBar = (): void => jv?.show(run?.name ?? null, active()?.playing ?? false, run?.t ?? 0);
  /** Shows the journey's values on its controls: locked while it plays, open to trials while paused. */
  const showDriven = (r: Run): void => {
    for (const path of r.c.keys) {
      const tryOn = (v: unknown): void => void r.trial.set(path, copy(v));
      entry(path).drive(copy(pre(path)), r.playing ? undefined : tryOn);
    }
  };

  /** The value before modifiers: tried, fading in, the journey's, or the base. */
  const pre = (path: string, render = false): unknown => {
    const r = active();
    if (!r?.c.keys.has(path)) return entry(path).read();
    if (r.trial.has(path)) return r.trial.get(path);
    const v = r.c.value(path, r.t);
    if (!render && r.enter > 0 && r.t < r.enter && isNum(v)) {
      const from = r.snapshot.get(path);
      if (isNum(from)) return from + (v - from) * smoothstep(r.t / r.enter);
    }
    return v;
  };

  /** A sound's strength now. */
  const strength = (name: string, render = false): number =>
    Number(pre(strengthOf(name), render)) || 0;

  /** Where each sound is now: its journey layers, and its own playhead. */
  const places = (name: string, render: boolean): Place[] => {
    const out: Place[] = [];
    const dur = (sounds[name] as Sound).duration;
    const r = active();
    if (r && (r.playing || render)) {
      for (const l of r.layers) {
        if (l.sound !== name || r.t < l.from) continue;
        const end = Math.min(l.to, r.c.seconds);
        const t = Math.min(r.t, end);
        out.push({
          tau: wrap(t - l.from, dur),
          loop: t - l.from >= dur,
          since: Math.max(0, r.t - end),
        });
      }
    }
    const h = heads.get(name);
    if (h && !held() && !render) {
      out.push({ tau: wrap(h.t, dur), loop: h.t >= dur, since: h.since ?? 0 });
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

  /**
   * Every sound's push on each control it targets; `show` also writes each modifier's readout.
   * Per target: the product of `times`, the sum of `add`, and the `to`s in order.
   */
  const pushes = (render: boolean, show: boolean): Map<string, Push> => {
    const all = new Map<string, Push>();
    for (const [name, view] of sv.views) {
      const s = sounds[name] as Sound;
      const level = strength(name, render);
      const where = places(name, render);
      view.mods.forEach((m, i) => {
        const target = s.modifiers[i]?.target as string;
        let env = 0;
        for (const p of where) {
          const fade = p.since > 0 ? (m.release > 0 ? Math.max(0, 1 - p.since / m.release) : 0) : 1;
          if (fade > 0)
            env = Math.max(env, fade * follow(s, m.follows, m.attack, m.release, p.tau, p.loop));
        }
        const amount = level * m.amount * env;
        const push = all.get(target) ?? { times: 1, add: 0, to: [] };
        all.set(target, push);
        if (m.mode === 'times') push.times *= 1 + amount;
        else if (m.mode === 'add') push.add += amount;
        else push.to.push([m.amount, env * level]);
        if (show) view.say(i, `→ ${target}  ${pushText(m, amount, env * level)}`);
      });
    }
    return all;
  };

  /** Combines the layers: values before modifiers, then every sound's push, clamped once. */
  const evaluate = (render: boolean): Frame => {
    const r = active();
    out.clear();
    if (r) for (const path of r.c.keys) out.set(path, pre(path, render));
    const show = !render && now - shownAt >= SHOW_EVERY;
    if (show) shownAt = now;
    for (const [target, push] of pushes(render, show)) {
      const e = entry(target);
      let v = Number(out.has(target) ? out.get(target) : e.read());
      v = v * push.times + push.add;
      for (const [amount, k] of push.to) v += (amount - v) * k;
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
    if (show && r) showDriven(r);
    if (!render) showBar();
    return frame;
  };

  // --- sound --------------------------------------------------------------
  /** Starts, stops and sets the volume of every voice, from where each sound should be. */
  const syncVoices = (): void => {
    const want = new Map<string, Wanted>();
    const wanted = (key: string, name: string, t: number): void => {
      const sound = sounds[name] as Sound;
      want.set(key, { sound, offset: wrap(t, sound.duration), gain: strength(name) });
    };
    const r = active();
    if (r?.playing && !r.waiting) {
      r.layers.forEach((l, i) => {
        if (r.t >= l.from && r.t < Math.min(l.to, r.c.seconds)) {
          wanted(`j${i}`, l.sound, r.t - l.from);
        }
      });
    }
    if (!held()) {
      for (const [name, h] of heads) if (h.since === null) wanted(`f${name}`, name, h.t);
    }
    voices.sync(want);
  };
  const stopJourneyVoices = (): void => voices.stop((key) => key.startsWith('j'));
  const stopHeadVoice = (name: string): void => voices.stop((key) => key === `f${name}`);

  // Every sound shares one device, so any sound's clock is the audio clock.
  const step = createClock(() => Object.values(sounds)[0]?.clock() ?? null);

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
    stopJourneyVoices();
    panel.refresh();
    showBar();
  };
  /** Ends the journey where it is: its values stay, unsaved. */
  function interrupt(): void {
    const r = active();
    if (!r) return;
    r.trial.clear();
    const at = new Map([...r.c.keys].map((path) => [path, pre(path)]));
    settle(r, (path) => at.get(path));
  }
  const start = (name: string, playing: boolean): Run => {
    const j = journeys[name];
    if (!j) return fail(`no journey named ${name}`);
    interrupt();
    const c = compile(name, j, scenes, paths, (path) => entry(path).read());
    const layers = (j.sounds ?? []).map((s) => ({
      sound: s.sound,
      from: s.from ?? 0,
      to: s.to ?? j.seconds,
    }));
    // A sound playing on its own that the journey plays is the journey's now.
    for (const l of layers) {
      if (heads.delete(l.sound)) {
        stopHeadVoice(l.sound);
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
    showDriven(r);
    panel.refresh();
    showBar();
    return r;
  };
  function toggle(): void {
    if (active()?.playing) handle.pause();
    else void handle.play().catch(report);
  }
  /** The run moved to `t` seconds; an ended one settled its values, so it is cued again. */
  const moveTo = (from: Run, t: number): Run => {
    const r = from.ended ? start(from.name, false) : from;
    r.t = Math.min(Math.max(0, t), r.c.seconds);
    return r;
  };
  const wake = (): void => {
    for (const s of Object.values(sounds)) s.wake?.();
  };

  const handle: Live = {
    frame(dt) {
      const s = step(dt);
      now += s;
      const r = active();
      if (r?.playing && !r.waiting) {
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
      const still = held();
      for (const [name, h] of heads) {
        if (h.since !== null) {
          h.since += s;
          if (h.since > 5) heads.delete(name);
        } else if (!still) h.t += s;
      }
      evaluate(false);
      syncVoices();
      return frame;
    },
    at(t) {
      if (!run) return fail('at() needs a journey: call cue(name) first');
      moveTo(run, t);
      return evaluate(true);
    },
    async ready() {
      await Promise.all(Object.values(sounds).map((s) => s.load()));
    },
    async play(name) {
      wake();
      if (name === undefined) {
        const r = active();
        if (r) {
          r.trial.clear();
          r.playing = true;
          showDriven(r);
          showBar();
          return;
        }
        name = run?.name ?? Object.keys(journeys)[0];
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
      const r = active();
      if (!r?.playing) return;
      r.playing = false;
      voices.stop();
      showDriven(r);
      shownAt = -1;
      showBar();
    },
    seek(t) {
      // Before any journey, the bar shows the first one: seeking cues it, as play() would.
      const first = Object.keys(journeys)[0];
      if (!run && first === undefined) return;
      const r = moveTo(run ?? start(first as string, false), t);
      r.trial.clear();
      stopJourneyVoices();
      shownAt = -1;
      showBar();
    },
    stop: () => interrupt(),
    cue(name) {
      start(name, false);
    },
    setScene: (name) => sc.set(name),
    playSound(name) {
      if (!Object.hasOwn(sounds, name)) fail(`no sound named ${name}`);
      if (active()?.layers.some((l) => l.sound === name)) return; // the journey's
      wake();
      if (heads.get(name)?.since !== null) heads.set(name, { t: 0, since: null });
      sv.views.get(name)?.playing(true);
    },
    stopSound(name) {
      if (!Object.hasOwn(sounds, name)) fail(`no sound named ${name}`);
      const h = heads.get(name);
      if (h?.since === null) {
        h.since = 0;
        stopHeadVoice(name);
      }
      sv.views.get(name)?.playing(false);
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
      return active()?.playing ?? false;
    },
    dispose() {
      interrupt();
      voices.stop();
      heads.clear();
      hooks.delete(section.root);
      pausers.get(section.root)?.delete(pauser);
      for (const b of boxes) b.dispose();
    },
  };

  const clipboard = (): string => {
    const r = active();
    return copyText(section, sc, sv.views, r && !r.playing ? r : null);
  };
  hooks.set(section.root, { playing: () => active() !== null, interrupt, copy: clipboard });
  showBar();
  // A toolbar's Pause pauses a playing journey, and Play resumes it.
  let resume = false;
  const pauser = (paused: boolean): void => {
    if (paused) {
      resume = handle.playing;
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
