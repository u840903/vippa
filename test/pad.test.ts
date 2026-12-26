import { describe, expect, test, vi } from 'vitest';
import { entries } from '../src/core/registry.ts';
import { changes, folder, number, pad, persist, preset, reset, toolbar } from '../src/index.ts';
import { live } from '../src/live.ts';
import { frames, makePanel, nextFrame, pointer, q, setAndFire } from './helpers.ts';

const make = (start = {}) => {
  const p = makePanel();
  const obj = { a: 5, b: 0, c: 1, free: 1, ...{ pad: { x: 'F/a', y: 'F/b', mouse: false } } };
  Object.assign(obj.pad, start);
  const f = folder(p, 'F');
  const a = number(f, obj, 'a', { min: 0, max: 10, step: 1, label: 'Alpha', unit: 'px' });
  const b = number(f, obj, 'b', { min: -1, max: 1, step: 0.1 });
  number(f, obj, 'free');
  const box = pad(p, obj.pad);
  const area = q(box.element, '.rg-pad');
  const flip = q<HTMLButtonElement>(box.element, 'button[title="follow mouse"]');
  const menus = [...box.element.querySelectorAll('select')] as [
    HTMLSelectElement,
    HTMLSelectElement,
  ];
  return { p, f, obj, a, b, box, area, menus, flip };
};
/** A point of the square, as shares of the axes. */
const at = (area: Element, x: number, y: number): [number, number] => {
  const r = area.getBoundingClientRect();
  return [r.left + 8 + x * (r.width - 16), r.bottom - 8 - y * (r.height - 16)];
};
const mouse = (x: number, y: number) =>
  pointer(document.body, 'pointermove', x * innerWidth, y * innerHeight, { buttons: 0 });

describe('pad', () => {
  test('is square, with the origin in the middle of both ranges', () => {
    const { area } = make();
    const r = area.getBoundingClientRect();
    expect(r.width).toBeGreaterThan(100);
    expect(r.width).toBeCloseTo(r.height, 0);
    const h = q(area, 'b').getBoundingClientRect();
    expect(h.left + h.width / 2).toBeCloseTo(r.left + r.width / 2, 0);
    expect(h.top + h.height / 2).toBeCloseTo(r.top + r.height / 2, 0);
    expect([...area.querySelectorAll('i')].map((i) => i.textContent)).toEqual([
      '0px',
      '10px',
      '-1',
      '1',
    ]);
  });

  test('comes first in the panel, under the toolbar, before the scenes', async () => {
    const { p, box } = make();
    live(p, { scenes: { One: { values: { 'F/a': 1 } } } });
    const bar = toolbar(p, { hide: true });
    await frames(2);
    const sections = [...p.root.querySelectorAll('.rg-panel>.rg-children>*')];
    expect(sections.indexOf(bar.element)).toBe(0);
    expect(sections.indexOf(box.element)).toBe(1);
    expect(sections.length).toBe(4);
  });

  test('a drag moves both controls on their steps and finishes once', () => {
    const { obj, a, b, area } = make();
    const change = vi.fn();
    const finish = vi.fn();
    a.onChange(change);
    a.onFinishChange(finish);
    pointer(area, 'pointerdown', ...at(area, 0.5, 0.5));
    pointer(area, 'pointermove', ...at(area, 0.81, 0.24));
    expect(obj.a).toBe(8);
    expect(obj.b).toBe(-0.5);
    expect(q<HTMLInputElement>(b.element, 'input[type=text]').value).toBe('-0.5');
    expect(change).toHaveBeenCalledWith(8);
    expect(finish).not.toHaveBeenCalled();
    pointer(area, 'pointerup', ...at(area, 0.81, 0.24));
    expect(finish).toHaveBeenCalledExactlyOnceWith(8);
    pointer(area, 'pointermove', ...at(area, 0, 0));
    expect(obj.a).toBe(8);
  });

  test('stays within the ranges', () => {
    const { obj, area } = make();
    pointer(area, 'pointerdown', ...at(area, 2, 3));
    expect([obj.a, obj.b]).toEqual([10, 1]);
  });

  test('the menus offer ranged numbers only, also ones added later, and drop removed ones', async () => {
    const { f, obj, a, menus } = make({ x: 'F/c', y: '' });
    const paths = () => [...menus[0].options].map((o) => o.value);
    expect(paths()).toEqual(['', 'F/a', 'F/b']);
    expect(menus[0].value).toBe('');
    number(f, obj, 'c', { min: 0, max: 1 });
    await nextFrame();
    expect(paths()).toEqual(['', 'F/a', 'F/b', 'F/c']);
    expect(menus[0].value).toBe('F/c');
    expect(q<HTMLOptGroupElement>(menus[0], 'optgroup').label).toBe('F');
    a.dispose();
    await nextFrame();
    expect(paths()).toEqual(['', 'F/b', 'F/c']);
  });

  test('options limits the menus', () => {
    const { p } = make();
    const box = pad(p, { x: '', y: '', mouse: false }, { title: 'Two', options: ['F/b'] });
    const menu = q<HTMLSelectElement>(box.element, 'select');
    expect([...menu.options].map((o) => o.value)).toEqual(['', 'F/b']);
  });

  test('picking another control moves that one, and one control has one axis', () => {
    const { obj, area, menus } = make();
    setAndFire(menus[1], '', 'change');
    expect(obj.pad.y).toBe('');
    setAndFire(menus[0], 'F/b', 'change');
    expect([...menus[1].options].find((o) => o.value === 'F/b')?.disabled).toBe(true);
    pointer(area, 'pointerdown', ...at(area, 1, 0));
    expect([obj.a, obj.b]).toEqual([5, 1]);
  });

  test('Shift keeps a drag to one axis, the one it has gone along further', () => {
    const { obj, area } = make();
    const go = (type: string, x: number, y: number, shiftKey = true) =>
      pointer(area, type, ...at(area, x, y), { shiftKey });
    go('pointerdown', 0.7, 0.55);
    expect([obj.a, obj.b]).toEqual([7, 0]);
    go('pointerup', 0.7, 0.55);
    go('pointerdown', 0.7, 0.5, false);
    go('pointermove', 0.8, 0.45);
    expect([obj.a, obj.b]).toEqual([8, 0]);
    go('pointermove', 0.75, 0.9);
    expect([obj.a, obj.b]).toEqual([7, 0.8]);
    go('pointermove', 0.2, 0.8, false);
    expect([obj.a, obj.b]).toEqual([2, 0.6]);
  });

  test('shows the values, and hides an end of an axis the handle is at', () => {
    const { a, area } = make();
    expect(q(area, 'span').textContent).toBe('5px, 0');
    const end = area.querySelectorAll('i')[1];
    expect(end?.className).toBe('');
    pointer(area, 'pointerdown', ...at(area, 1, 0.45));
    expect(end?.className).toBe('rg-away');
    expect(a.get()).toBe(10);
  });

  test('the menus and the switch share one line, above the square', () => {
    const { menus, flip, area } = make();
    const tops = [...menus, flip].map((el) => el.getBoundingClientRect().top);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
    expect(Math.max(...tops)).toBeLessThan(area.getBoundingClientRect().top);
  });

  test('arrow keys go to the next step', () => {
    const { obj, area } = make();
    const key = (k: string) => area.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    key('ArrowRight');
    key('ArrowDown');
    expect([obj.a, obj.b]).toEqual([6, -0.1]);
    for (let i = 0; i < 9; i++) key('ArrowRight');
    expect(obj.a).toBe(10);
  });

  test('follows changes made elsewhere', async () => {
    const { a, area } = make();
    a.set(10);
    await frames(2);
    const h = q(area, 'b').getBoundingClientRect();
    expect(h.left + h.width / 2).toBeCloseTo(at(area, 1, 0)[0], 0);
  });

  test('follows the mouse in the window, but not over a panel, and saves when switched off', async () => {
    const { p, obj, area, flip } = make();
    const saved = new Map<string, string>();
    persist(p, {
      key: 'k',
      storage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) },
    });
    mouse(1, 0);
    expect(obj.a).toBe(5);
    flip.click();
    expect(flip.ariaPressed).toBe('true');
    mouse(0.9, 0.25);
    expect([obj.a, obj.b]).toEqual([9, 0.5]);
    pointer(area, 'pointermove', 3, 3);
    expect(obj.a).toBe(9);
    await nextFrame();
    expect(saved.get('k')).not.toContain('F/a');
    flip.click();
    await nextFrame();
    expect(JSON.parse(saved.get('k') ?? '')).toEqual({ 'F/a': 9, 'F/b': 0.5 });
    mouse(0, 0);
    expect(obj.a).toBe(9);
  });

  test('a click on the page locks the values; one in the panel does not', () => {
    const { p, obj, a, area, flip } = make();
    const finish = vi.fn();
    a.onFinishChange(finish);
    flip.click();
    mouse(0.9, 0.25);
    area.click();
    expect(obj.pad.mouse).toBe(true);
    document.body.click();
    expect(obj.pad.mouse).toBe(false);
    expect(flip.ariaPressed).toBe('false');
    expect(finish).toHaveBeenCalledExactlyOnceWith(9);
    expect(changes(p)).toEqual({ 'F/a': 9, 'F/b': 0.5 });
    mouse(0.1, 0.1);
    expect(obj.a).toBe(9);
    document.body.click();
    expect(obj.pad.mouse).toBe(false);
  });

  test('an axis changed while following still ends the edit of the control it left', () => {
    const { a, menus, flip } = make();
    const finish = vi.fn();
    a.onFinishChange(finish);
    flip.click();
    mouse(0.9, 0.5);
    setAndFire(menus[0], '', 'change');
    flip.click();
    expect(finish).toHaveBeenCalledExactlyOnceWith(9);
  });

  test('leaves a disabled control alone', () => {
    const { obj, a, area } = make();
    a.disable();
    pointer(area, 'pointerdown', ...at(area, 0.9, 0.9));
    pointer(area, 'pointerup', ...at(area, 0.9, 0.9));
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect([obj.a, obj.b]).toEqual([5, 0.8]);
  });

  test('shows what a journey shows, and moves nothing it has locked', async () => {
    const { obj, a, area } = make();
    entries.get(a)?.drive(8);
    await frames(2);
    expect(q(area, 'span').textContent).toBe('8px, 0');
    pointer(area, 'pointerdown', ...at(area, 0.1, 0.5));
    pointer(area, 'pointerup', ...at(area, 0.1, 0.5));
    expect(q(area, 'span').textContent).toBe('8px, 0');
    expect(obj.a).toBe(5);
  });

  test('an arrow key never goes the other way from a value between steps', () => {
    const { obj, a, area } = make();
    a.set(5.3);
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(obj.a).toBe(6);
  });

  test('its settings are saved, restored and reset', () => {
    const { p, obj, menus } = make();
    setAndFire(menus[1], '', 'change');
    expect(changes(p)).toEqual({ 'Pad/y': '' });
    reset(p);
    expect(obj.pad.y).toBe('F/b');
    expect(menus[1].value).toBe('F/b');
    const again = makePanel();
    const o = { a: 1, pad: { x: '', y: '', mouse: false } };
    const box = pad(again, o.pad);
    persist(again, { key: 'k', storage: { getItem: () => '{"Pad/x":"a"}', setItem() {} } });
    number(again, o, 'a', { min: 0, max: 2 });
    return nextFrame().then(() => {
      expect(q<HTMLSelectElement>(box.element, 'select').value).toBe('a');
    });
  });

  test('a preset still sees the values it moves', async () => {
    const { p, area } = make();
    const o = { name: '' };
    preset(p, o, 'name', { options: { Right: { 'F/a': 10 } } });
    pointer(area, 'pointerdown', ...at(area, 1, 0.5));
    pointer(area, 'pointerup', ...at(area, 1, 0.5));
    await frames(2);
    expect(o.name).toBe('Right');
  });

  test('disposing it stops it', () => {
    const { obj, box } = make({ mouse: true });
    box.dispose();
    mouse(0, 0);
    expect(obj.a).toBe(5);
  });

  test('a hidden panel, for a render, ignores the mouse', () => {
    const p = makePanel({ hidden: true });
    const o = { a: 5, pad: { x: 'a', y: '', mouse: true } };
    number(p, o, 'a', { min: 0, max: 10 });
    pad(p, o.pad);
    mouse(0, 0);
    expect(o.a).toBe(5);
  });
});
