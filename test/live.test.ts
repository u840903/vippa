import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Folder } from '../src/index.ts';
import { actions, folder, number, persist, reset, select } from '../src/index.ts';
import { type Journey, live, type Modifier, type Sound } from '../src/live.ts';
import { makePanel, q } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

/** A sound with no audio: its signals come from `level` and `onsets`. */
function fake(
  options: {
    modifiers?: Modifier[];
    level?: (t: number) => number;
    onsets?: { t: number; strength: number }[];
    duration?: number;
  } = {},
) {
  const calls = {
    plays: [] as number[],
    stops: 0,
    gains: [] as number[],
    mixes: [] as unknown[][],
  };
  const s: Sound = {
    modifiers: options.modifiers ?? [],
    load: async () => {},
    duration: options.duration ?? 10,
    onsets: options.onsets ?? [],
    signal: (_f, t) => options.level?.(t) ?? 0,
    clock: () => null,
    play(offset) {
      calls.plays.push(offset);
      return {
        gain: (v) => void calls.gains.push(v),
        stop: () => void calls.stops++,
      };
    },
    mix: (...args) => void calls.mixes.push(args),
  };
  return { s, calls };
}

function setup() {
  const p = makePanel();
  const field = folder(p, 'Field');
  const params = { twist: 1, speed: 1, shape: 'flow', count: 10 };
  number(field, params, 'twist', { min: 0, max: 10 });
  number(field, params, 'speed', { min: 0, max: 5 });
  select(field, params, 'shape', { options: ['flow', 'smoke'] });
  number(field, params, 'count', { min: 0, max: 100, step: 1 });
  return { p, params };
}

const row = (p: { root: ShadowRoot }, label: string): HTMLElement => {
  const r = [...p.root.querySelectorAll<HTMLElement>('.rg-row')].find(
    (x) => x.querySelector('label')?.textContent === label,
  );
  if (!r) throw new Error(`no row ${label}`);
  return r;
};
/** Types `value` into a number control and presses Enter, as a user does. */
const type = (p: { root: ShadowRoot }, label: string, value: number) => {
  const box = q<HTMLInputElement>(row(p, label), '.rg-num');
  box.value = String(value);
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
};
const memory = () => {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
};

const RAMP: Journey = {
  seconds: 2,
  enter: 0,
  keyframes: [
    { at: 0, values: { 'Field/twist': 0 } },
    { at: 2, values: { 'Field/twist': 10 }, fade: 2 },
  ],
};

describe('journeys', () => {
  test('a playing journey drives what is drawn, not the bound object', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    await l.play('Ramp');
    expect(l.playing).toBe(true);
    expect(l.journey).toBe('Ramp');
    const f = l.frame(1);
    expect(f.time).toBe(1);
    expect(f.of(params).twist).toBeCloseTo(5, 5);
    expect(params.twist).toBe(1);
    // the same object comes back each frame
    expect(l.frame(0.5).of(params)).toBe(f.of(params));
  });

  test('without a journey the output is the bound values, and frame() may be skipped', () => {
    const { p, params } = setup();
    const l = live(p, {});
    params.speed = 3;
    expect(l.frame(0.1).of(params)).toEqual(params);
    expect(l.frame(0.1).time).toBeNull();
  });

  test('a driven control is locked and shows the journey value', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    await l.play('Ramp');
    l.frame(1);
    const r = row(p, 'twist');
    expect(r.classList.contains('rg-disabled')).toBe(true);
    expect(r.classList.contains('rg-driven')).toBe(true);
    expect(q<HTMLInputElement>(r, 'input[type=range]').value).toBe('5');
    expect(row(p, 'speed').classList.contains('rg-disabled')).toBe(false);
    expect(params.twist).toBe(1);
  });

  test('it fades in from the picture before it over `enter`', async () => {
    const { p, params } = setup();
    const l = live(p, {
      journeys: {
        Up: { seconds: 4, enter: 1, keyframes: [{ at: 0, values: { 'Field/twist': 9 } }] },
      },
    });
    await l.play('Up');
    expect(l.frame(0.5).of(params).twist).toBeCloseTo(5, 5); // 1 → 9, halfway, smoothstep
    expect(l.frame(1).of(params).twist).toBe(9);
  });

  test('at its end it stays where it ended: unlocked, unsaved', async () => {
    const storage = memory();
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    persist(p, { key: 'k', storage });
    await l.play('Ramp');
    l.frame(1.5);
    l.frame(1);
    expect(l.playing).toBe(false);
    expect(params.twist).toBe(10);
    expect(row(p, 'twist').classList.contains('rg-disabled')).toBe(false);
    expect(l.frame(0.1).of(params).twist).toBe(10);
    await Promise.resolve();
    expect(storage.store.get('k')).toBeUndefined();
  });

  test('persist() before live() restores the sound settings too', () => {
    const { p } = setup();
    const storage = memory();
    storage.store.set('k', JSON.stringify({ 'Sounds/Hum/strength': 0.4 }));
    persist(p, { key: 'k', storage });
    live(p, { sounds: { Hum: fake().s } });
    expect(q<HTMLInputElement>(row(p, 'strength'), '.rg-num').value).toBe('0.4');
  });

  test('an end that matches a scene checks it', async () => {
    const { p } = setup();
    const l = live(p, {
      scenes: { Wild: { values: { 'Field/twist': 10 } } },
      journeys: { Ramp: RAMP },
    });
    await l.play('Ramp');
    l.frame(3);
    const checked = p.root.querySelector('[aria-checked=true] b')?.textContent;
    expect(checked).toBe('Wild');
  });

  test('a scene click interrupts: the journey ends where it is, then the scene applies', async () => {
    const { p, params } = setup();
    const l = live(p, {
      scenes: { Fast: { values: { 'Field/speed': 4 } } },
      journeys: { Ramp: RAMP },
    });
    await l.play('Ramp');
    l.frame(1);
    q<HTMLButtonElement>(p.root, '[role=radio].rg-scene').click();
    expect(l.playing).toBe(false);
    expect(params.twist).toBeCloseTo(5, 5); // where it was
    expect(params.speed).toBe(4);
    expect(row(p, 'twist').classList.contains('rg-disabled')).toBe(false);
  });

  test('another journey interrupts too, and fades in from there', async () => {
    const { p, params } = setup();
    const l = live(p, {
      journeys: {
        Ramp: RAMP,
        Down: { seconds: 2, enter: 1, keyframes: [{ at: 0, values: { 'Field/twist': 1 } }] },
      },
    });
    await l.play('Ramp');
    l.frame(1);
    await l.play('Down');
    expect(params.twist).toBeCloseTo(5, 5);
    expect(l.frame(0.5).of(params).twist).toBeCloseTo(3, 5); // 5 → 1, halfway
  });

  test('Reset interrupts, then resets', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    await l.play('Ramp');
    l.frame(1);
    reset(p);
    expect(l.playing).toBe(false);
    expect(params.twist).toBe(1);
  });

  test('while paused, a drag on a driven control is a trial: drawn, not written; Play drops it', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    await l.play('Ramp');
    l.frame(1);
    l.pause();
    l.frame(0.1);
    expect(row(p, 'twist').classList.contains('rg-disabled')).toBe(false);
    type(p, 'twist', 8);
    expect(params.twist).toBe(1);
    expect(l.frame(0.1).of(params).twist).toBe(8);
    expect(l.frame(0.1).time).toBe(1); // paused
    await l.play();
    expect(l.frame(0).of(params).twist).toBeCloseTo(5, 5);
  });

  test('seek moves the journey and drops a trial', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    await l.play('Ramp');
    l.pause();
    type(p, 'twist', 8);
    l.seek(2);
    expect(l.frame(0).of(params).twist).toBe(10);
  });

  test('code wins over a pause', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP, Same: RAMP } });
    await l.play('Ramp');
    l.frame(1);
    l.pause();
    type(p, 'twist', 8);
    await l.play('Same');
    expect(l.playing).toBe(true);
    expect(l.frame(0).of(params).twist).toBe(0);
  });

  test('non-numbers switch on arrival; `cut` numbers jump', async () => {
    const { p, params } = setup();
    const l = live(p, {
      journeys: {
        J: {
          seconds: 4,
          enter: 0,
          cut: ['Field/count'],
          keyframes: [
            { at: 0, values: { 'Field/shape': 'flow', 'Field/count': 10 } },
            { at: 2, values: { 'Field/shape': 'smoke', 'Field/count': 50 }, fade: 2 },
          ],
        },
      },
    });
    await l.play('J');
    let v = l.frame(1.5).of(params);
    expect(v.shape).toBe('flow');
    expect(v.count).toBe(10);
    v = l.frame(0.5).of(params);
    expect(v.shape).toBe('smoke');
    expect(v.count).toBe(50);
  });

  test('`changed` lists the paths whose output moved', async () => {
    const { p } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    l.frame(0);
    await l.play('Ramp');
    expect(l.frame(1).changed).toEqual(['Field/twist']);
    expect(l.frame(0).changed).toEqual([]);
  });

  test('the Journeys section: a bar and a row per journey; a row plays it, again pauses it', async () => {
    const { p } = setup();
    const l = live(p, { journeys: { Ramp: { ...RAMP, description: 'Up' }, Other: RAMP } });
    const box = q(p.root, '.rg-panel>.rg-children>details');
    expect(box.querySelector('summary')?.textContent).toContain('Journeys');
    const rows = [...box.querySelectorAll<HTMLButtonElement>('.rg-scene')];
    expect(rows.map((r) => r.querySelector('b')?.textContent)).toEqual(['Ramp', 'Other']);
    expect(rows[0]?.querySelector('small')?.textContent).toBe('Up');
    expect(box.querySelector('.rg-tl')?.textContent).toBe('00:0000:02');
    rows[0]?.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(l.playing).toBe(true);
    expect(rows[0]?.getAttribute('aria-current')).toBe('true');
    l.frame(1);
    expect(box.querySelector('.rg-tl span')?.textContent).toBe('00:01');
    rows[0]?.click();
    expect(l.playing).toBe(false);
    q<HTMLButtonElement>(box, '.rg-tl button').click();
    await Promise.resolve();
    expect(l.playing).toBe(true);
  });

  test('a journey naming an unknown scene, control or sound throws when live() is called', () => {
    const { p } = setup();
    const j = (over: Partial<Journey>): Journey => ({ seconds: 1, keyframes: [], ...over });
    expect(() =>
      live(p, { journeys: { J: j({ keyframes: [{ at: 0, scene: 'Nope' }] }) } }),
    ).toThrow('Nope');
    expect(() =>
      live(p, { journeys: { J: j({ keyframes: [{ at: 0, values: { 'Field/nope': 1 } }] }) } }),
    ).toThrow('Field/nope');
    expect(() => live(p, { journeys: { J: j({ sounds: [{ sound: 'Nope' }] }) } })).toThrow('Nope');
    expect(() => live(p, { journeys: { J: j({ seconds: 0 }) } })).toThrow('seconds');
  });

  test('at() renders a cued journey at any time, without the fade-in', () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: { ...RAMP, enter: 1 } } });
    l.cue('Ramp');
    expect(l.at(1).of(params).twist).toBeCloseTo(5, 5);
    expect(l.at(0.2).of(params).twist).toBeCloseTo(10 * 0.1 * 0.1 * (3 - 0.2), 5);
    expect(l.at(9).of(params).twist).toBe(10);
  });
});

describe('loop and speed', () => {
  test('a looping journey starts over at its end, without the fade-in, and stays playing', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: { ...RAMP, enter: 1, loop: true } } });
    await l.play('Ramp');
    l.frame(1.5);
    const f = l.frame(1); // 2.5 → 0.5 into the next pass
    expect(f.time).toBeCloseTo(0.5, 5);
    expect(l.playing).toBe(true);
    expect(f.of(params).twist).toBeCloseTo(10 * (0.25 * 0.25 * (3 - 2 * 0.25)), 5); // no fade-in
  });

  test('a journey plays at its speed, and live().speed gives it', async () => {
    const { p } = setup();
    const l = live(p, {
      journeys: {
        Day: { seconds: 1000, speed: 100, keyframes: [{ at: 0, values: { 'Field/twist': 0 } }] },
        Ramp: RAMP,
      },
    });
    expect(l.speed).toBe(100); // the first journey, before any plays
    await l.play('Day');
    expect(l.frame(2).time).toBeCloseTo(200, 5);
    await l.play('Ramp');
    expect(l.speed).toBe(1);
    expect(l.frame(0.5).time).toBeCloseTo(0.5, 5);
  });

  test('a speed with sounds, or a speed of 0, fail when the page loads', () => {
    const { p } = setup();
    const { s } = fake();
    expect(() =>
      live(p, {
        sounds: { Hum: s },
        journeys: { J: { seconds: 2, speed: 2, sounds: [{ sound: 'Hum' }], keyframes: [] } },
      }),
    ).toThrow('a speed and sounds');
    expect(() =>
      live(setup().p, { journeys: { J: { seconds: 2, speed: 0, keyframes: [] } } }),
    ).toThrow('a speed of 0');
  });

  test('a journey of an hour or more shows hours in its times', () => {
    const { p } = setup();
    live(p, { journeys: { Day: { seconds: 86400, keyframes: [] } } });
    const spans = [...p.root.querySelectorAll('.rg-tl span')].map((x) => x.textContent);
    expect(spans).toEqual(['00:00', '24:00:00']);
  });
});

describe('sounds', () => {
  const pushTwist = (m: Partial<Modifier> = {}): Modifier => ({
    target: 'Field/twist',
    follows: 'level',
    mode: 'add',
    amount: 2,
    attack: 0,
    release: 0,
    ...m,
  });

  test('a sound playing on its own pushes its target; the slider keeps the value set', () => {
    const { p, params } = setup();
    const { s } = fake({ modifiers: [pushTwist()], level: () => 1 });
    const l = live(p, { sounds: { Hum: s } });
    expect(l.frame(0.1).of(params).twist).toBe(1);
    l.playSound('Hum');
    expect(l.frame(0.1).of(params).twist).toBeCloseTo(3, 5);
    expect(params.twist).toBe(1);
    expect(q<HTMLInputElement>(row(p, 'twist'), 'input[type=range]').value).toBe('1');
    // tweaking the base keeps the push on top
    type(p, 'twist', 4);
    expect(l.frame(0.1).of(params).twist).toBeCloseTo(6, 5);
  });

  test('strength scales the push, and the result is clamped to the range', () => {
    const { p, params } = setup();
    const { s } = fake({ modifiers: [pushTwist({ amount: 20 })], level: () => 1 });
    const l = live(p, { sounds: { Hum: s } });
    l.playSound('Hum');
    expect(l.frame(0.1).of(params).twist).toBe(10);
    type(p, 'strength', 0.05);
    expect(l.frame(0.1).of(params).twist).toBeCloseTo(2, 5);
  });

  test('times multiply, adds add, then `to` moves toward its amount', () => {
    const { p, params } = setup();
    const { s } = fake({
      level: () => 1,
      modifiers: [
        { target: 'Field/speed', follows: 'level', mode: 'add', amount: 1, attack: 0, release: 0 },
        {
          target: 'Field/speed',
          follows: 'level',
          mode: 'times',
          amount: 1,
          attack: 0,
          release: 0,
        },
      ],
    });
    const { s: t } = fake({
      level: () => 0.5,
      modifiers: [
        { target: 'Field/twist', follows: 'level', mode: 'to', amount: 9, attack: 0, release: 0 },
      ],
    });
    const l = live(p, { sounds: { A: s, B: t } });
    l.playSound('A');
    l.playSound('B');
    const v = l.frame(0.1).of(params);
    expect(v.speed).toBeCloseTo(1 * 2 + 1, 5);
    expect(v.twist).toBeCloseTo(1 + (9 - 1) * 0.5, 5);
  });

  test('an onset rises over attack and falls over release', () => {
    const { p, params } = setup();
    const { s } = fake({
      onsets: [{ t: 0.5, strength: 1 }],
      modifiers: [pushTwist({ follows: 'onset', amount: 4, attack: 0, release: 0.5 })],
    });
    const l = live(p, { sounds: { Hit: s } });
    l.playSound('Hit');
    expect(l.frame(0.25).of(params).twist).toBe(1);
    expect(l.frame(0.5).of(params).twist).toBeCloseTo(1 + 4 * 0.5, 5);
  });

  test('a modifier readout shows its push', () => {
    const { p } = setup();
    const { s } = fake({ modifiers: [pushTwist()], level: () => 1 });
    const l = live(p, { sounds: { Hum: s } });
    l.playSound('Hum');
    l.frame(0.1);
    expect(p.root.querySelector('.rg-note')?.textContent).toBe('→ Field/twist  +2.00');
  });

  test('a journey plays its sounds, takes over a free one, and leaves it stopped', async () => {
    const { p, params } = setup();
    const { s } = fake({
      modifiers: [pushTwist({ target: 'Field/speed', amount: 1 })],
      level: () => 1,
    });
    const l = live(p, {
      sounds: { Hum: s },
      journeys: { J: { seconds: 2, keyframes: [], sounds: [{ sound: 'Hum', from: 1 }] } },
    });
    l.playSound('Hum');
    await l.play('J');
    expect(l.frame(0.5).of(params).speed).toBe(1); // before `from`
    expect(l.frame(1).of(params).speed).toBeCloseTo(2, 5);
    l.frame(1); // ends
    expect(l.frame(5).of(params).speed).toBe(1);
    expect(l.signal('Hum').level).toBe(0);
  });

  test('a journey can fade a sound in with its strength', async () => {
    const { p, params } = setup();
    const { s } = fake({ modifiers: [pushTwist({ amount: 4 })], level: () => 1 });
    const l = live(p, {
      sounds: { Hum: s },
      journeys: {
        J: {
          seconds: 2,
          enter: 0,
          keyframes: [
            { at: 0, values: { 'Sounds/Hum/strength': 0 } },
            { at: 2, values: { 'Sounds/Hum/strength': 1 }, fade: 'since' },
          ],
          sounds: [{ sound: 'Hum' }],
        },
      },
    });
    await l.play('J');
    expect(l.frame(1).of(params).twist).toBeCloseTo(1 + 4 * 0.5, 5);
  });

  test('pause holds everything: no pushes while paused', async () => {
    const { p, params } = setup();
    const { s } = fake({ modifiers: [pushTwist()], level: () => 1 });
    const l = live(p, {
      sounds: { Hum: s },
      journeys: { J: { seconds: 5, keyframes: [{ at: 0, values: { 'Field/speed': 2 } }] } },
    });
    l.playSound('Hum');
    await l.play('J');
    expect(l.frame(0.1).of(params).twist).toBeCloseTo(3, 5);
    l.pause();
    expect(l.frame(0.1).of(params).twist).toBe(1);
  });

  test('voices start when the audio clock runs, follow strength, and stop with the sound', () => {
    const { p } = setup();
    const { s, calls } = fake();
    let clock = 0;
    s.clock = () => clock;
    const l = live(p, { sounds: { Hum: s } });
    l.playSound('Hum');
    clock += 0.5;
    l.frame(0.5);
    expect(calls.plays).toHaveLength(1);
    expect(calls.gains.at(-1)).toBe(1);
    type(p, 'strength', 0.3);
    clock += 0.1;
    l.frame(0.1);
    expect(calls.gains.at(-1)).toBe(0.3);
    l.stopSound('Hum');
    expect(calls.stops).toBe(1);
  });

  test('the fences: what modifiers and journeys may name under Sounds/', () => {
    const { p } = setup();
    const { s: other } = fake();
    const bad = (m: Partial<Modifier>) => fake({ modifiers: [pushTwist(m)] }).s;
    expect(() =>
      live(p, { sounds: { A: other, B: bad({ target: 'Sounds/A/strength' }) } }),
    ).toThrow("sounds can't push sounds");
    expect(() => live(p, { sounds: { B: bad({ target: 'Field/shape' }) } })).toThrow('min and max');
    expect(() => live(p, { sounds: { 'A/B': other } })).toThrow('"/"');
  });

  test('a journey may set a strength under Sounds/, but nothing else', () => {
    const { p } = setup();
    const { s } = fake({ modifiers: [pushTwist()] });
    expect(() =>
      live(p, {
        sounds: { Hum: s },
        journeys: {
          J: {
            seconds: 1,
            keyframes: [{ at: 0, values: { 'Sounds/Hum/1 Field·twist/amount': 3 } }],
          },
        },
      }),
    ).toThrow('only a strength');
  });

  test('a sound setting is an ordinary control: tweaked and saved', async () => {
    const storage = memory();
    const { p, params } = setup();
    const { s } = fake({ modifiers: [pushTwist()], level: () => 1 });
    const l = live(p, { sounds: { Hum: s } });
    persist(p, { key: 'k', storage });
    type(p, 'amount', 3);
    l.playSound('Hum');
    expect(l.frame(0.1).of(params).twist).toBeCloseTo(4, 5);
    await Promise.resolve();
    expect(JSON.parse(storage.store.get('k') ?? '{}')).toEqual({
      'Sounds/Hum/1 Field·twist/amount': 3,
    });
  });

  test("mix() renders the cued journey's sounds with their strength", async () => {
    const { p } = setup();
    const { s, calls } = fake();
    const l = live(p, {
      sounds: { Hum: s },
      journeys: { J: { seconds: 2, keyframes: [], sounds: [{ sound: 'Hum', from: 0.5 }] } },
    });
    l.cue('J');
    const out = await l.mix({ seconds: 1, sampleRate: 8000 });
    expect(out.duration).toBeCloseTo(1, 3);
    expect(calls.mixes).toHaveLength(1);
    const [, when, offset, length, gain] = calls.mixes[0] as [
      unknown,
      number,
      number,
      number,
      Float32Array,
    ];
    expect([when, offset, length]).toEqual([0.5, 0, 0.5]);
    expect(gain[0]).toBe(1);
  });
});

describe('Copy', () => {
  test('Copy all groups values by where they belong; a trial carries its journey moment', async () => {
    const { p } = setup();
    const { s } = fake({
      modifiers: [{ target: 'Field/twist', follows: 'level', mode: 'add', amount: 2 }],
    });
    const l = live(p, {
      scenes: { Calm: { values: { 'Field/speed': 0.5 } } },
      sounds: { Hum: s },
      journeys: {
        Ramp: {
          ...RAMP,
          keyframes: [
            ...RAMP.keyframes.slice(0, 1),
            { at: 1, scene: 'Calm' },
            ...RAMP.keyframes.slice(1),
          ],
        },
      },
    });
    actions(p);
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    q<HTMLButtonElement>(p.root, '[role=radio].rg-scene').click();
    type(p, 'count', 20);
    type(p, 'amount', 3);
    await l.play('Ramp');
    l.frame(1.5);
    l.pause();
    type(p, 'twist', 8);
    q<HTMLButtonElement>(p.root, '.rg-panel>summary>[title="Copy all values"]').click();
    await vi.waitFor(() => expect(write).toHaveBeenCalled());
    expect(write.mock.calls[0]?.[0]).toBe(
      [
        'custom over scene Calm (saved):',
        '  Field/count: 20',
        "sound 'Hum' (saved):",
        '  → Field/twist: amount 2 → 3',
        "journey 'Ramp' at 1.5 s, after the keyframe at 1 s (Calm) (trial):",
        '  Field/twist 8.4375 → 8',
      ].join('\n'),
    );
  });
});

describe('review fixes', () => {
  test('stopping a sound leaves one whose name starts the same alone', () => {
    const { p } = setup();
    const kick = fake();
    const kick2 = fake();
    for (const f of [kick, kick2]) f.s.clock = () => 0; // a running clock, so voices start
    const l = live(p, { sounds: { kick: kick.s, kick2: kick2.s } });
    l.playSound('kick');
    l.playSound('kick2');
    l.frame(0.1);
    l.stopSound('kick');
    l.frame(0.1);
    expect(kick.calls.stops).toBe(1);
    expect(kick2.calls.stops).toBe(0);
    expect(kick2.calls.plays).toHaveLength(1);
  });

  test('of() gives a nested object its journey values too', async () => {
    const p = makePanel();
    const params = { field: { twist: 1 } };
    number(folder(p, 'Field'), params.field, 'twist', { min: 0, max: 10 });
    const l = live(p, { journeys: { Ramp: RAMP } });
    await l.play('Ramp');
    const v = l.frame(1).of(params);
    expect(v.field.twist).toBeCloseTo(5, 5);
    expect(params.field.twist).toBe(1);
  });

  test('seeking before any journey cues the first one', () => {
    const { p } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    l.seek(1);
    expect(l.journey).toBe('Ramp');
    expect(l.frame(0).time).toBeCloseTo(1, 5);
  });

  test('at() on an ended journey gives its values, not the settled ones', async () => {
    const { p, params } = setup();
    const l = live(p, { journeys: { Ramp: RAMP } });
    await l.play('Ramp');
    l.frame(3); // past its end: settled at twist 10
    expect(l.at(1).of(params).twist).toBeCloseTo(5, 5);
  });

  test("a journey whose sounds don't load waits, paused, instead of playing silent", async () => {
    const { p } = setup();
    const broken = fake();
    broken.s.load = () => Promise.reject(new Error('404'));
    const l = live(p, {
      sounds: { Gone: broken.s },
      journeys: { J: { seconds: 2, sounds: [{ sound: 'Gone' }], keyframes: [] } },
    });
    await expect(l.play('J')).rejects.toThrow('404');
    expect(l.playing).toBe(false);
    expect(l.frame(1).time).toBe(0);
  });

  test('after dispose, Reset goes back to the start, not the chosen scene', () => {
    const { p, params } = setup();
    const l = live(p, { scenes: { Wild: { values: { 'Field/twist': 10 } } } });
    q<HTMLButtonElement>(p.root, '.rg-scene').click();
    expect(params.twist).toBe(10);
    l.dispose();
    reset(p);
    expect(params.twist).toBe(1);
  });
});

describe('open', () => {
  const sections = (p: { root: ShadowRoot }) =>
    Object.fromEntries(
      [...p.root.querySelectorAll<HTMLDetailsElement>('details.rg-folder')]
        .filter((d) => d.parentElement?.closest('details.rg-folder') === null)
        .map((d) => [d.querySelector('summary')?.textContent?.trim(), d.open]),
    );
  const def = () => ({
    journeys: { Ramp: RAMP },
    scenes: { Calm: { values: { 'Field/twist': 2 } } },
    sounds: { Hum: fake().s },
  });

  test('every section starts open by default', () => {
    const { p } = setup();
    live(p, def());
    const s = sections(p);
    expect([s.Journeys, s.Scenes, s.Sounds]).toEqual([true, true, true]);
  });

  test('open sets which sections start open', () => {
    const { p } = setup();
    live(p, def(), { open: { journeys: false, sounds: false } });
    const s = sections(p);
    expect([s.Journeys, s.Scenes, s.Sounds]).toEqual([false, true, false]);
  });
});

test('sections are the folders live() made, to open and close like any folder', () => {
  const { p } = setup();
  const l = live(p, {
    journeys: { Ramp: RAMP },
    scenes: { Calm: { values: { 'Field/twist': 2 } } },
  });
  expect(Object.keys(l.sections).sort()).toEqual(['journeys', 'scenes']);
  const journeys = l.sections.journeys as Folder;
  journeys.open(false);
  expect((journeys.element as HTMLDetailsElement).open).toBe(false);
});
