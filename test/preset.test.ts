import { describe, expect, test, vi } from 'vitest';
import { color } from '../src/color.ts';
import { folder, number, persist, preset, reset, values } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
};
const menu = (el: HTMLElement) => q<HTMLSelectElement>(el, 'select');
const pick = (el: HTMLElement, name: string): void => {
  const s = menu(el);
  s.value = name;
  s.dispatchEvent(new Event('change'));
};
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('preset', () => {
  test('picking one sets its values as edits; the menu shows what the values match, or Custom', async () => {
    const p = makePanel();
    const place = folder(p, 'Place');
    const obj = { at: '', lat: 41.9, lon: 12.5 };
    const c = preset(place, obj, 'at', {
      options: { Rome: { lat: 41.9, lon: 12.5 }, Oslo: { lat: 59.9, lon: 10.8 } },
    });
    const lat = number(place, obj, 'lat');
    number(place, obj, 'lon');
    const storage = memory();
    persist(p, { key: 'k', storage });
    await frames(2);
    expect([...menu(c.element).options].map((o) => o.text)).toEqual(['Rome', 'Oslo', 'Custom']);
    expect(menu(c.element).value).toBe('Rome');
    expect(obj.at).toBe('Rome');
    pick(c.element, 'Oslo');
    await tick();
    expect(obj).toMatchObject({ lat: 59.9, lon: 10.8 });
    // the values are saved; the name needn't be, since it follows them
    expect(JSON.parse(storage.data.get('k') ?? '{}')).toEqual({
      'Place/lat': 59.9,
      'Place/lon': 10.8,
    });
    await frames(2);
    expect(menu(c.element).value).toBe('Oslo');
    // an edit: Custom
    lat.set(60);
    await frames(2);
    expect(menu(c.element).value).toBe('Custom');
    expect(obj.at).toBe('Custom');
    // picking Custom changes nothing; Reset puts the values back, so Rome again
    pick(c.element, 'Custom');
    await tick();
    expect(obj.lat).toBe(60);
    reset(p);
    await frames(2);
    expect(menu(c.element).value).toBe('Rome');
  });

  test('a function option is worked out from the current values, when picked and when compared', async () => {
    const p = makePanel();
    const obj = { mode: '', a: 3, b: 1 };
    const c = preset(p, obj, 'mode', {
      options: { Double: (now) => ({ b: (now.a as number) * 2 }) },
    });
    number(p, obj, 'a');
    number(p, obj, 'b');
    await frames(2);
    expect(obj.mode).toBe('Custom');
    pick(c.element, 'Double');
    await tick();
    expect(obj.b).toBe(6);
    await frames(2);
    expect(obj.mode).toBe('Double');
    obj.a = 4; // b no longer doubles a
    await frames(2);
    expect(obj.mode).toBe('Custom');
  });

  test('an async option matches its last result; the last pick wins', async () => {
    const p = makePanel();
    const obj = { at: '', lat: 0 };
    let done: (v: { lat: number }) => void = () => {};
    const c = preset(p, obj, 'at', {
      options: {
        Here: () => new Promise((r) => (done = r)),
        Pole: { lat: 90 },
      },
    });
    number(p, obj, 'lat');
    await frames(2);
    expect(obj.at).toBe('Custom'); // Here has no result yet
    pick(c.element, 'Here');
    done({ lat: 55 });
    await tick();
    expect(obj.lat).toBe(55);
    await frames(2);
    expect(obj.at).toBe('Here');
    pick(c.element, 'Here');
    pick(c.element, 'Pole');
    done({ lat: 12 }); // too late: Pole came after it
    await tick();
    expect(obj.lat).toBe(90);
  });

  test('onChange and onFinishChange get the name a user picks, once its values are set', async () => {
    const p = makePanel();
    const obj = { at: '', lat: 0 };
    const c = preset(p, obj, 'at', { options: { Pole: { lat: 90 }, Rome: { lat: 41.9 } } });
    number(p, obj, 'lat');
    const seen: unknown[] = [];
    c.onChange((name) => seen.push(['change', name, obj.at, obj.lat]));
    const off = c.onFinishChange((name) => seen.push(['finish', name, obj.at, obj.lat]));
    pick(c.element, 'Pole');
    await tick();
    expect(seen).toEqual([
      ['change', 'Pole', 'Pole', 90],
      ['finish', 'Pole', 'Pole', 90],
    ]);
    // From code, no callbacks; nor for Custom.
    c.set('Rome');
    pick(c.element, 'Custom');
    await tick();
    expect(obj.lat).toBe(41.9);
    expect(seen).toHaveLength(2);
    off();
    pick(c.element, 'Pole');
    await tick();
    expect(seen).toHaveLength(3);
  });

  test('match compares only some paths, for values that keep moving', async () => {
    const p = makePanel();
    const obj = { when: '', day: 1, hour: 0 };
    const c = preset(p, obj, 'when', {
      options: { Today: { values: () => ({ day: 172, hour: 13 }), match: ['day'] } },
    });
    number(p, obj, 'day');
    number(p, obj, 'hour');
    pick(c.element, 'Today');
    await tick();
    expect(obj).toMatchObject({ day: 172, hour: 13 });
    obj.hour = 14; // the clock moves on
    await frames(2);
    expect(obj.when).toBe('Today');
  });

  test('colors, and paths into folders', async () => {
    const p = makePanel();
    const obj = { palette: '', sky: '#88ccff', sea: '#004466' };
    const c = preset(p, obj, 'palette', {
      options: {
        Day: { 'Colors/sky': '#88ccff', 'Colors/sea': '#004466' },
        Night: { 'Colors/sky': '#001122', 'Colors/sea': '#000811' },
      },
    });
    const colors = folder(p, 'Colors');
    color(colors, obj, 'sky');
    color(colors, obj, 'sea');
    await frames(2);
    expect(obj.palette).toBe('Day');
    pick(c.element, 'Night');
    await tick();
    expect(values(p)).toEqual({ 'Colors/sky': '#001122', 'Colors/sea': '#000811' });
    await frames(2);
    expect(obj.palette).toBe('Night');
  });

  test('a path no control has, or a value its control rejects, is reported', async () => {
    const p = makePanel();
    const obj = { x: '', n: 1 };
    const c = preset(p, obj, 'x', { options: { B: { nope: 1 }, C: { n: 'one' } } });
    number(p, obj, 'n');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    pick(c.element, 'B');
    await tick();
    expect(String(error.mock.calls[0]?.[1])).toContain('nope');
    pick(c.element, 'C');
    await tick();
    expect(String(error.mock.calls[1]?.[1])).toContain('rejects');
    expect(obj.n).toBe(1);
    error.mockRestore();
  });
});
