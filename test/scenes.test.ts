import { describe, expect, test, vi } from 'vitest';
import { color } from '../src/color.ts';
import { actions, changes, folder, number, onFinishChange, persist, reset } from '../src/index.ts';
import { live, type Scene } from '../src/live.ts';
import { makePanel, q } from './helpers.ts';

function setup() {
  const p = makePanel();
  const light = folder(p, 'Light');
  const values = { bloom: 0.4, saturation: 0 };
  number(light, values, 'bloom', { min: 0, max: 4 });
  number(light, values, 'saturation', { min: 0, max: 1 });
  const engine = folder(p, 'Engine');
  const cost = { detail: 1 };
  number(engine, cost, 'detail', { min: 0, max: 4 });
  return { p, values, cost };
}

const LIST: Record<string, Scene> = {
  'Colour HD': {
    description: 'Saturated and heavy',
    values: { 'Light/saturation': 1, 'Light/bloom': 1, 'Engine/detail': 2 },
  },
  'Black & white LD': { values: { 'Engine/detail': 0.5 } },
};

const rows = (p: { root: ShadowRoot }) => [
  ...p.root.querySelectorAll<HTMLButtonElement>('[role=radio].rg-scene'),
];
const pressed = (p: { root: ShadowRoot }) =>
  rows(p)
    .filter((b) => b.getAttribute('aria-checked') === 'true')
    .map((b) => b.querySelector('b')?.textContent);
/** Clicks the scene called `name`, as a user does. */
const pick = (p: { root: ShadowRoot }, name: string) => {
  const row = rows(p).find((b) => b.querySelector('b')?.textContent === name);
  if (!row) throw new Error(`no scene ${name}`);
  row.click();
};
const memory = (store = new Map<string, string>()) => ({
  store,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
});

describe('scenes', () => {
  test('adds a first section with a row per scene, its name and description', () => {
    const { p } = setup();
    live(p, { scenes: LIST });
    const box = q(p.root, '.rg-panel>.rg-children>details');
    expect(box.querySelector('summary')?.textContent).toContain('Scenes');
    expect(rows(p).map((r) => r.querySelector('b')?.textContent)).toEqual([
      'Colour HD',
      'Black & white LD',
    ]);
    expect(rows(p)[0]?.querySelector('small')?.textContent).toBe('Saturated and heavy');
    expect(rows(p)[1]?.querySelector('small')).toBeNull();
    expect(pressed(p)).toEqual([]);
  });

  test('a click sets the named values and puts the rest back, as user edits', () => {
    const { p, values, cost } = setup();
    live(p, { scenes: LIST });
    const finished = vi.fn();
    onFinishChange(p, finished);
    pick(p, 'Colour HD');
    expect(values).toEqual({ bloom: 1, saturation: 1 });
    expect(cost.detail).toBe(2);
    expect(finished).toHaveBeenCalledTimes(3);
    expect(pressed(p)).toEqual(['Colour HD']);
    pick(p, 'Black & white LD');
    expect(values).toEqual({ bloom: 0.4, saturation: 0 });
    expect(changes(p)).toEqual({ 'Engine/detail': 0.5 });
  });

  test('an edit after a scene unchecks it', () => {
    const { p, values } = setup();
    live(p, { scenes: LIST });
    pick(p, 'Colour HD');
    const box = q<HTMLInputElement>(p.root, '.rg-num');
    box.value = '2';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(values.bloom).toBe(2);
    expect(pressed(p)).toEqual([]);
  });

  test('restored values check the scene they match; a click saves every value the scene sets', async () => {
    const storage = memory();
    storage.store.set('k', JSON.stringify({ 'Engine/detail': 0.5 }));
    const { p } = setup();
    live(p, { scenes: LIST });
    persist(p, { key: 'k', storage });
    expect(pressed(p)).toEqual(['Black & white LD']);
    pick(p, 'Colour HD');
    await Promise.resolve();
    expect(JSON.parse(storage.store.get('k') ?? '{}')).toEqual({
      'Light/saturation': 1,
      'Light/bloom': 1,
      'Engine/detail': 2,
    });
  });

  test('set() from code is quiet: nothing is saved, and Reset keeps its target', async () => {
    const storage = memory();
    const { p, values, cost } = setup();
    const l = live(p, { scenes: LIST });
    persist(p, { key: 'k', storage });
    const finished = vi.fn();
    onFinishChange(p, finished);
    l.setScene('Colour HD');
    expect(values).toEqual({ bloom: 1, saturation: 1 });
    expect(pressed(p)).toEqual(['Colour HD']);
    expect(finished).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(storage.store.get('k')).toBeUndefined();
    reset(p);
    expect(values).toEqual({ bloom: 0.4, saturation: 0 });
    expect(cost.detail).toBe(1);
    expect(() => l.setScene('Missing')).toThrow('Missing');
  });

  test('a scene naming a missing control, or giving a rejected value, throws', () => {
    const { p } = setup();
    expect(() => live(p, { scenes: { Bad: { values: { 'Light/nope': 1 } } } })).toThrow(
      'Light/nope',
    );
    expect(() => live(p, { scenes: { Text: { values: { 'Engine/detail': 'high' } } } })).toThrow(
      'Engine/detail',
    );
    expect(() => live(p, { scenes: { Over: { values: { 'Light/saturation': 5 } } } })).toThrow(
      'rejects',
    );
  });

  test('a colour scene without alpha matches a colour that has one', () => {
    const p = makePanel();
    const look = { tint: { r: 1, g: 0, b: 0, a: 1 } };
    color(folder(p, 'Look'), look, 'tint');
    live(p, { scenes: { Blue: { values: { 'Look/tint': { r: 0, g: 0, b: 1 } } } } });
    pick(p, 'Blue');
    expect(look.tint).toEqual({ r: 0, g: 0, b: 1, a: 1 });
    expect(pressed(p)).toEqual(['Blue']);
  });

  test('listen() readouts that no scene names keep their value, and the scene still matches', () => {
    const { p } = setup();
    const stats = { fps: 60 };
    number(p, stats, 'fps').listen();
    live(p, { scenes: LIST });
    pick(p, 'Colour HD');
    expect(stats.fps).toBe(60);
    stats.fps = 59;
    p.refresh();
    expect(pressed(p)).toEqual(['Colour HD']);
  });

  test('paths in nested folders work more than one level down', () => {
    const p = makePanel();
    const deep = { amount: 0 };
    number(folder(folder(p, 'Outer'), 'Inner'), deep, 'amount', { min: 0, max: 1 });
    live(p, { scenes: { Full: { values: { 'Outer/Inner/amount': 1 } } } });
    pick(p, 'Full');
    expect(deep.amount).toBe(1);
    expect(pressed(p)).toEqual(['Full']);
  });

  test('after a scene, Reset returns to the scene and stays disabled until a tweak', () => {
    const { p, values, cost } = setup();
    live(p, { scenes: LIST });
    actions(p);
    const resetAll = q<HTMLButtonElement>(p.root, '.rg-panel>summary>[title="Reset all"]');
    pick(p, 'Colour HD');
    expect(resetAll.disabled).toBe(true);
    const box = q<HTMLInputElement>(p.root, '.rg-num');
    box.value = '3';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(values.bloom).toBe(3);
    expect(resetAll.disabled).toBe(false);
    resetAll.click();
    expect(values).toEqual({ bloom: 1, saturation: 1 });
    expect(cost.detail).toBe(2);
    expect(pressed(p)).toEqual(['Colour HD']);
    expect(resetAll.disabled).toBe(true);
  });

  test('with a key, the chosen scene is remembered, so Reset returns to it after a reload', () => {
    const storage = memory();
    const first = setup();
    live(first.p, { scenes: LIST }, { key: 'pre', storage });
    pick(first.p, 'Black & white LD');
    expect(storage.store.get('pre')).toBe('Black & white LD');
    first.p.dispose();
    const { p, cost } = setup();
    live(p, { scenes: LIST }, { key: 'pre', storage });
    cost.detail = 3;
    reset(p);
    expect(cost.detail).toBe(0.5);
  });

  test('rows are radios in a radio group, and arrow keys pick the next scene', () => {
    const { p, cost } = setup();
    live(p, { scenes: LIST });
    const r = rows(p);
    expect(r[0]?.parentElement?.getAttribute('role')).toBe('radiogroup');
    expect(r.map((x) => x.tabIndex)).toEqual([0, -1]);
    r[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(cost.detail).toBe(0.5);
    expect(pressed(p)).toEqual(['Black & white LD']);
    expect(r.map((x) => x.tabIndex)).toEqual([-1, 0]);
    expect(p.root.activeElement).toBe(r[1]);
  });

  test('without scenes there is no Scenes section', () => {
    const { p } = setup();
    live(p, {});
    expect(rows(p)).toEqual([]);
    const titles = [...p.root.querySelectorAll('summary')].map((s) => s.textContent);
    expect(titles).not.toContain('Scenes');
  });
});
