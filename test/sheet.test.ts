import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { fps, number } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

// A phone-sized window, where a floating panel is a sheet along the bottom.
const W = 390;
const H = 700;
const press = (target: EventTarget): boolean =>
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));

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
    expect(getComputedStyle(p.host).overscrollBehaviorY).toBe('none');
  });

  test('a press outside closes it, a press inside does not', () => {
    const p = tall();
    const details = q<HTMLDetailsElement>(p.root, '.rg-panel');
    press(q(p.root, 'input'));
    expect(details.open).toBe(true);
    press(document.body);
    expect(details.open).toBe(false);
  });

  test('a tap on the title bar opens and closes it', () => {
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

  test('on a wide screen a press outside leaves it open', async () => {
    await page.viewport(1280, 800);
    await frames(2);
    const p = tall();
    press(document.body);
    expect(q<HTMLDetailsElement>(p.root, '.rg-panel').open).toBe(true);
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
