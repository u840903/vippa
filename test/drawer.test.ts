import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { fps, number } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

// A phone-sized window, where a floating panel is a drawer along the right edge.
const W = 390;
const H = 700;
const press = (target: EventTarget): boolean =>
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));

// The tests' own window is wide (1280px).
test('on a wide screen there is no veil', () => {
  const p = makePanel();
  expect(getComputedStyle(q(p.root, '.rg-veil')).display).toBe('none');
  expect(document.elementFromPoint(100, 400)).not.toBe(p.host);
});

describe('drawer', () => {
  // Set once: WebKit's test frame can miss a resize back to narrow between tests.
  beforeAll(async () => {
    await page.viewport(W, H);
    await frames(2);
  });
  afterAll(() => page.viewport(1280, 800));

  const tall = () => {
    const p = makePanel();
    for (let i = 0; i < 40; i++) number(p, { v: i }, 'v', { label: `n${i}` });
    return p;
  };

  test('on a narrow screen the panel is as tall as the window, at its right edge', async () => {
    const p = tall();
    await frames(1);
    const r = p.host.getBoundingClientRect();
    expect([r.top, r.right, r.height]).toEqual([0, W, H]);
    expect(r.width).toBeCloseTo(W * 0.85, 0);
    expect(getComputedStyle(p.host).overscrollBehaviorY).toBe('none');
  });

  test('a press beside the open drawer closes it and never reaches the page', async () => {
    const p = tall();
    await frames(1);
    const details = q<HTMLDetailsElement>(p.root, '.rg-panel');
    const seen: string[] = [];
    const log = (e: Event): number => seen.push(e.type);
    for (const t of ['pointerdown', 'click']) window.addEventListener(t, log);
    try {
      // The veil covers the window beside the drawer.
      expect(document.elementFromPoint(20, 40)).toBe(p.host);
      const veil = p.root.elementFromPoint(20, 40) as HTMLElement;
      expect(veil.className).toBe('rg-veil');
      press(q(p.root, 'input'));
      expect(details.open).toBe(true);
      press(veil);
      veil.click();
      expect(details.open).toBe(false);
      expect(seen).toEqual(['pointerdown']);
      // Closed, the page beside it is reachable again.
      await frames(1);
      expect(document.elementFromPoint(20, 40)).not.toBe(p.host);
    } finally {
      for (const t of ['pointerdown', 'click']) window.removeEventListener(t, log);
    }
  });

  test('a tap on the title bar opens and closes it', () => {
    const p = tall();
    const details = q<HTMLDetailsElement>(p.root, '.rg-panel');
    q(p.root, '.rg-panel>summary').click();
    expect(details.open).toBe(false);
    q(p.root, '.rg-panel>summary').click();
    expect(details.open).toBe(true);
  });

  test('a short panel fills the height too, and closed it is only its title bar', async () => {
    const p = makePanel();
    number(p, { v: 1 }, 'v');
    await frames(1);
    expect(p.host.getBoundingClientRect().height).toBeCloseTo(H, 0);
    q<HTMLDetailsElement>(p.root, '.rg-panel').open = false;
    await frames(1);
    expect(p.host.getBoundingClientRect().height).toBeLessThan(60);
  });

  test("while a slider is dragged along its track, the panel is gone and the finger is the slider's", () => {
    const p = makePanel();
    const o = { a: 0, b: 0 };
    const a = number(p, o, 'a', { min: 0, max: 100, step: 1 });
    number(p, o, 'b', { min: 0, max: 100, step: 1 });
    const track = q(a.element, '.rg-track');
    const width = track.getBoundingClientRect().width;
    const ended: number[] = [];
    a.onFinishChange((v) => ended.push(v));
    const at = (type: string, x: number): boolean =>
      track.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, bubbles: true }));
    at('pointerdown', 50);
    at('pointermove', 52);
    expect(o.a).toBe(0);
    at('pointermove', 50 + width / 2);
    expect(o.a).toBe(50);
    const box = q(p.root, '.rg-panel');
    expect(getComputedStyle(box).opacity).toBe('0');
    const move = new Event('touchmove', { bubbles: true, cancelable: true });
    track.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
    at('pointerup', 50 + width / 2);
    expect(getComputedStyle(box).opacity).toBe('1');
    const scroll = new Event('touchmove', { bubbles: true, cancelable: true });
    track.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(false);
    expect(ended).toEqual([50]);
  });

  test('a panel in a container is not a drawer', () => {
    const box = document.createElement('div');
    document.body.append(box);
    const p = makePanel({ container: box });
    expect(getComputedStyle(p.host).position).toBe('static');
    expect(p.root.querySelector('.rg-fixed')).toBeNull();
  });
});

describe('Performance details on tap', () => {
  test('tapping a bar shows its tooltip below the bars, until tapped again', async () => {
    const p = makePanel();
    const m = fps(p);
    const line = [...m.element.querySelectorAll<HTMLElement>('.rg-bars>div')][0] as HTMLElement;
    await expect.poll(() => line.title, { timeout: 5000 }).toMatch(/^min/);
    const info = q(m.element, 'small');
    expect(info.hidden).toBe(true);
    q(line, 'span').click();
    expect(info.hidden).toBe(false);
    expect(info.textContent).toBe(line.title);
    // It follows the bar's new values.
    await expect
      .poll(() => info.textContent === line.title && line.title, { timeout: 3000 })
      .toBeTruthy();
    line.click();
    expect(info.hidden).toBe(true);
  });
});
