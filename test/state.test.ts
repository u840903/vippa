import { afterEach, describe, expect, test, vi } from 'vitest';
import { color } from '../src/color.ts';
import {
  actions,
  button,
  changes,
  checkbox,
  folder,
  number,
  onFinishChange,
  persist,
  reset,
  select,
  text,
  values,
} from '../src/index.ts';
import { makePanel, q, setAndFire } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

function memory(initial?: Record<string, unknown>) {
  const data = new Map<string, string>();
  if (initial) data.set('k', JSON.stringify(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const click = (el: HTMLElement): void => q<HTMLInputElement>(el, 'input').click();
const tick = (): Promise<void> => Promise.resolve();

describe('onFinishChange on a container', () => {
  test('fires for edits anywhere inside, with the path relative to the container', () => {
    const p = makePanel();
    const maze = folder(p, 'Maze');
    const inner = folder(maze, 'Walls');
    const c = checkbox(inner, { solid: false }, 'solid');
    const onPanel = vi.fn();
    const onMaze = vi.fn();
    onFinishChange(p, onPanel);
    onFinishChange(maze, onMaze);
    click(c.element);
    expect(onPanel).toHaveBeenCalledWith(true, 'Maze/Walls/solid');
    expect(onMaze).toHaveBeenCalledWith(true, 'Walls/solid');
  });

  test('does not fire for set(), and unsubscribe works', () => {
    const p = makePanel();
    const c = checkbox(p, { b: false }, 'b');
    const cb = vi.fn();
    const off = onFinishChange(p, cb);
    c.set(true);
    expect(cb).not.toHaveBeenCalled();
    off();
    click(c.element);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('changes and reset', () => {
  test('changes lists only edited values, by path', () => {
    const p = makePanel();
    const f = folder(p, 'Maze');
    const obj = { size: 10, walls: false, name: 'a' };
    number(f, obj, 'size', { min: 0, max: 20 });
    const c = checkbox(f, obj, 'walls');
    text(p, obj, 'name');
    expect(changes(p)).toEqual({});
    click(c.element);
    expect(changes(p)).toEqual({ 'Maze/walls': true });
    expect(changes(f)).toEqual({ walls: true });
  });

  test('a value changed back by hand is no longer a change', () => {
    const p = makePanel();
    const c = checkbox(p, { b: false }, 'b');
    click(c.element);
    click(c.element);
    expect(changes(p)).toEqual({});
  });

  test('reset restores starting values and fires callbacks once per changed control', () => {
    const p = makePanel();
    const obj = { size: 10, walls: false };
    const n = number(p, obj, 'size', { min: 0, max: 20 });
    const c = checkbox(p, obj, 'walls');
    setAndFire(q<HTMLInputElement>(n.element, 'input[type=range]'), '15', 'change');
    click(c.element);
    const onN = vi.fn();
    const onC = vi.fn();
    const onAll = vi.fn();
    n.onFinishChange(onN);
    c.onChange(onC);
    onFinishChange(p, onAll);
    reset(p);
    expect(obj).toEqual({ size: 10, walls: false });
    expect(q<HTMLInputElement>(c.element, 'input').checked).toBe(false);
    expect(onN).toHaveBeenCalledWith(10);
    expect(onC).toHaveBeenCalledTimes(1);
    expect(onAll).toHaveBeenCalledTimes(2);
    reset(p);
    expect(onAll).toHaveBeenCalledTimes(2);
  });

  test('reset puts a color object back in place', () => {
    const p = makePanel();
    const tint = { r: 1, g: 0, b: 0 };
    const obj = { tint };
    color(p, obj, 'tint');
    tint.r = 0.5;
    expect(changes(p)).toEqual({ tint: { r: 0.5, g: 0, b: 0 } });
    reset(p);
    expect(obj.tint).toBe(tint);
    expect(tint).toEqual({ r: 1, g: 0, b: 0 });
  });

  test('two controls on the same path throw', () => {
    const p = makePanel();
    checkbox(p, { b: false }, 'b');
    checkbox(p, { b: true }, 'b');
    expect(() => changes(p)).toThrow('vippa: two controls share the path b');
  });

  test('buttons are not values', () => {
    const p = makePanel();
    button(p, { go() {} }, 'go');
    expect(changes(p)).toEqual({});
    expect(() => reset(p)).not.toThrow();
  });
});

describe('persist', () => {
  test('restores saved values without firing callbacks', () => {
    const p = makePanel();
    const f = folder(p, 'Maze');
    const obj = { size: 10, walls: false, tint: '#ff0000' };
    const n = number(f, obj, 'size', { min: 0, max: 20 });
    checkbox(f, obj, 'walls');
    color(p, obj, 'tint');
    const cb = vi.fn();
    n.onChange(cb);
    onFinishChange(p, cb);
    persist(p, {
      key: 'k',
      storage: memory({ 'Maze/size': 12, 'Maze/walls': true, tint: '#00f' }),
    });
    expect(obj).toEqual({ size: 12, walls: true, tint: '#00f' });
    expect(q<HTMLInputElement>(n.element, 'input[type=range]').value).toBe('12');
    expect(cb).not.toHaveBeenCalled();
    expect(changes(p)).toEqual({ 'Maze/size': 12, 'Maze/walls': true, tint: '#00f' });
  });

  test('saves changes after each committed edit, and stops when unsubscribed', async () => {
    const p = makePanel();
    const obj = { a: false, b: false };
    const ca = checkbox(p, obj, 'a');
    const cb = checkbox(p, obj, 'b');
    const storage = memory();
    const stop = persist(p, { key: 'k', storage });
    click(ca.element);
    await tick();
    expect(JSON.parse(storage.data.get('k') ?? '')).toEqual({ a: true });
    reset(p);
    await tick();
    expect(JSON.parse(storage.data.get('k') ?? '')).toEqual({});
    stop();
    click(cb.element);
    await tick();
    expect(JSON.parse(storage.data.get('k') ?? '')).toEqual({});
  });

  test('skips unknown paths, wrong types, invalid options and unsupported colors', () => {
    const p = makePanel();
    const obj = { size: 10, mode: 'a', tint: '#ff0000', on: false };
    number(p, obj, 'size');
    select(p, obj, 'mode', { options: ['a', 'b'] });
    color(p, obj, 'tint');
    checkbox(p, obj, 'on');
    persist(p, {
      key: 'k',
      storage: memory({ gone: 1, size: 'big', mode: 'z', tint: 'oklch(0.5 0.1 20)', on: null }),
    });
    expect(obj).toEqual({ size: 10, mode: 'a', tint: '#ff0000', on: false });
  });

  test('restores controls added after it, once, and keeps saved values still waiting', async () => {
    const p = makePanel();
    const storage = memory({ 'Maze/size': 12, tint: '#00f', later: true });
    const obj = { size: 10, tint: '#ff0000' };
    persist(p, { key: 'k', storage });
    let f = folder(p, 'Maze');
    const n = number(f, obj, 'size', { min: 0, max: 20 });
    color(p, obj, 'tint');
    expect(obj).toEqual({ size: 12, tint: '#00f' });
    expect(changes(p)).toEqual({ 'Maze/size': 12, tint: '#00f' });
    setAndFire(q<HTMLInputElement>(n.element, 'input[type=range]'), '15', 'change');
    await tick();
    expect(JSON.parse(storage.data.get('k') ?? '')).toEqual({
      'Maze/size': 15,
      tint: '#00f',
      later: true,
    });
    // A section built again shows what the code has now, not what was saved.
    f.dispose();
    obj.size = 3;
    f = folder(p, 'Maze');
    number(f, obj, 'size', { min: 0, max: 20 });
    expect(obj.size).toBe(3);
  });

  test('stops restoring when unsubscribed', () => {
    const p = makePanel();
    const obj = { b: false };
    persist(p, { key: 'k', storage: memory({ b: true }) })();
    checkbox(p, obj, 'b');
    expect(obj.b).toBe(false);
  });

  test('actions() before persist() shows Reset for the restored values', () => {
    const p = makePanel();
    const obj = { b: false };
    checkbox(p, obj, 'b');
    actions(p);
    persist(p, { key: 'k', storage: memory({ b: true }) });
    expect(q<HTMLButtonElement>(p.root, '[aria-label="Reset all"]').disabled).toBe(false);
  });

  test('ignores unreadable storage', () => {
    const p = makePanel();
    const obj = { b: false };
    checkbox(p, obj, 'b');
    const storage = memory();
    storage.data.set('k', '{not json');
    expect(() => persist(p, { key: 'k', storage })).not.toThrow();
    expect(obj.b).toBe(false);
  });

  test('restores a color object in place', () => {
    const p = makePanel();
    const tint = { r: 1, g: 0, b: 0 };
    color(p, { tint }, 'tint');
    persist(p, { key: 'k', storage: memory({ tint: { r: 0, g: 0, b: 1 } }) });
    expect(tint).toEqual({ r: 0, g: 0, b: 1 });
  });

  test('reset with many changes saves once', async () => {
    const p = makePanel();
    const obj = { a: false, b: false, c: false };
    const rows = (['a', 'b', 'c'] as const).map((k) => checkbox(p, obj, k));
    const storage = memory();
    const setItem = vi.spyOn(storage, 'setItem');
    persist(p, { key: 'k', storage });
    for (const r of rows) click(r.element);
    await tick();
    setItem.mockClear();
    reset(p);
    await tick();
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  test('uses localStorage by default', async () => {
    const p = makePanel();
    const obj = { b: false };
    const c = checkbox(p, obj, 'b');
    localStorage.removeItem('vippa-test');
    persist(p, { key: 'vippa-test' });
    click(c.element);
    await tick();
    expect(localStorage.getItem('vippa-test')).toBe('{"b":true}');
    localStorage.removeItem('vippa-test');
  });
});

test('values() returns every value by path, changed or not', () => {
  const p = makePanel();
  const o = { a: 1, b: true };
  number(p, o, 'a');
  checkbox(folder(p, 'F'), o, 'b');
  expect(values(p)).toEqual({ a: 1, 'F/b': true });
});
