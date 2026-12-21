import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { fps, number } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

// A phone-sized window, where a floating panel is a sheet along the bottom.
const W = 390;
const H = 700;
const drag = (target: Element, from: number, to: number): void => {
  const at = (type: string, y: number): boolean =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        composed: true,
        pointerId: 7,
        clientY: y,
        button: 0,
      }),
    );
  at('pointerdown', from);
  at('pointermove', (from + to) / 2);
  at('pointermove', to);
  at('pointerup', to);
  // The browser ends a press on the title bar with a click, which toggles the panel.
  (target as HTMLElement).click();
};

describe('sheet', () => {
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

  test('on a narrow screen the panel spans the bottom, half the window tall', async () => {
    const p = tall();
    await frames(1);
    const r = p.host.getBoundingClientRect();
    expect([r.left, r.width, r.bottom]).toEqual([0, W, H]);
    expect(r.height).toBeCloseTo(H / 2, 0);
    expect(getComputedStyle(p.host).overscrollBehaviorY).toBe('contain');
  });

  test('dragging the title bar resizes it and snaps to closed, half or full on release', async () => {
    const p = tall();
    await frames(1);
    const summary = q(p.root, '.rg-panel>summary');
    const details = q<HTMLDetailsElement>(p.root, '.rg-panel');
    // Up past three quarters: full height, less a strip at the top.
    drag(summary, H / 2, 60);
    expect(details.open).toBe(true);
    expect(p.host.getBoundingClientRect().height).toBeCloseTo(H - 48, 0);
    // Down to a third of the window: half.
    drag(summary, 48, H - H / 3);
    expect(p.host.getBoundingClientRect().height).toBeCloseTo(H / 2, 0);
    // Down near the bottom: closed, to its title bar.
    drag(summary, H / 2, H - 20);
    expect(details.open).toBe(false);
    // Up from closed opens it again.
    drag(summary, H - 30, H / 2);
    expect(details.open).toBe(true);
  });

  test('a tap on the title bar still opens and closes it', () => {
    const p = tall();
    const details = q<HTMLDetailsElement>(p.root, '.rg-panel');
    q(p.root, '.rg-panel>summary').click();
    expect(details.open).toBe(false);
    q(p.root, '.rg-panel>summary').click();
    expect(details.open).toBe(true);
  });

  test('a panel in a container is not a sheet', () => {
    const box = document.createElement('div');
    document.body.append(box);
    const p = makePanel({ container: box });
    expect(getComputedStyle(p.host).position).toBe('static');
    expect(p.root.querySelector('.rg-fixed')).toBeNull();
  });

  test('on a wide screen the title bar is not dragged', async () => {
    await page.viewport(1280, 800);
    await frames(2);
    const p = tall();
    const details = q<HTMLDetailsElement>(p.root, '.rg-panel');
    const before = p.host.getBoundingClientRect().height;
    drag(q(p.root, '.rg-panel>summary'), 100, 400);
    // Only the click came through: it toggles the panel, as before.
    expect(details.open).toBe(false);
    expect(p.host.style.getPropertyValue('--rg-sheet')).toBe('');
    expect(before).toBeGreaterThan(0);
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
