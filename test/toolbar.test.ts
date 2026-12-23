import { afterEach, describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { folder, number, toolbar } from '../src/index.ts';
import { type Journey, live } from '../src/live.ts';
import { makePanel } from './helpers.ts';

const buttons = (t: { element: HTMLElement }) =>
  [...t.element.querySelectorAll('button')].map((b) => b.textContent);

afterEach(() => localStorage.clear());

describe('toolbar', () => {
  test('shows only the buttons asked for, first in the panel', () => {
    const p = makePanel();
    folder(p, 'Field');
    const t = toolbar(p, { pause: () => {} });
    expect(buttons(t)).toEqual(['Pause']);
    const body = t.element.parentElement as HTMLElement;
    const first = [...body.children].sort(
      (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
    )[0];
    expect(first).toBe(t.element);
    expect(t.element.querySelector('summary')?.hidden).toBe(true);
  });

  test('stays first above the sections live() adds after it', async () => {
    const p = makePanel();
    const params = { twist: 1 };
    const t = toolbar(p, { pause: () => {} });
    number(folder(p, 'Field'), params, 'twist', { min: 0, max: 10 });
    const l = live(p, {
      journeys: { Ramp: { seconds: 2, keyframes: [] } },
      scenes: { Calm: { values: { 'Field/twist': 2 } } },
    });
    const top = (e: Element) => e.getBoundingClientRect().top;
    expect(top(t.element)).toBeLessThan(top((l.sections.journeys as { element: Element }).element));
    expect(top(t.element)).toBeLessThan(top((l.sections.scenes as { element: Element }).element));
    await Promise.resolve();
    expect(t.element.parentElement?.firstElementChild).toBe(t.element);
  });

  test('Pause calls back, turns into Play, and Space toggles it', async () => {
    const p = makePanel();
    const pause = vi.fn();
    const t = toolbar(p, { pause });
    const b = t.element.querySelector('button') as HTMLButtonElement;
    b.click();
    expect(pause).toHaveBeenLastCalledWith(true);
    expect(b.textContent).toBe('Play');
    expect(t.paused).toBe(true);
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard(' ');
    expect(pause).toHaveBeenLastCalledWith(false);
    expect(b.textContent).toBe('Pause');
  });

  test('Space typed into a panel field does not pause', async () => {
    const p = makePanel();
    const pause = vi.fn();
    toolbar(p, { pause });
    const c = number(p, { v: 1 }, 'v');
    const box = c.element.querySelector('input') as HTMLInputElement;
    box.focus();
    await userEvent.keyboard(' ');
    expect(pause).not.toHaveBeenCalled();
  });

  test('pausing pauses a playing journey, and playing resumes it', async () => {
    const p = makePanel();
    const params = { twist: 1 };
    number(folder(p, 'Field'), params, 'twist', { min: 0, max: 10 });
    const ramp: Journey = { seconds: 2, keyframes: [{ at: 2, values: { 'Field/twist': 10 } }] };
    const l = live(p, { journeys: { Ramp: ramp } });
    const t = toolbar(p, { pause: () => {} });
    await l.play('Ramp');
    t.pause();
    expect(l.playing).toBe(false);
    t.pause(false);
    await Promise.resolve();
    expect(l.playing).toBe(true);
  });

  test('a journey paused by hand stays paused when the piece plays again', async () => {
    const p = makePanel();
    const params = { twist: 1 };
    number(folder(p, 'Field'), params, 'twist', { min: 0, max: 10 });
    const l = live(p, { journeys: { Ramp: { seconds: 2, keyframes: [] } } });
    const t = toolbar(p, { pause: () => {} });
    await l.play('Ramp');
    l.pause();
    t.pause();
    t.pause(false);
    await Promise.resolve();
    expect(l.playing).toBe(false);
  });

  test('Fullscreen shows only where the browser offers it', () => {
    const p = makePanel();
    const t = toolbar(p, { fullscreen: true });
    expect(buttons(t)).toEqual(document.fullscreenEnabled ? ['Fullscreen'] : []);
  });

  test('Hide makes the whole panel invisible; a click where the title was brings it back', () => {
    const p = makePanel();
    const f = folder(p, 'Field');
    const t = toolbar(p, { hide: true });
    (t.element.querySelector('button') as HTMLButtonElement).click();
    const details = p.root.querySelector('details') as HTMLDetailsElement;
    expect(details.classList.contains('rg-gone')).toBe(true);
    expect(f.element.checkVisibility()).toBe(false);
    expect(details.checkVisibility({ opacityProperty: true })).toBe(false);
    (details.querySelector('summary') as HTMLElement).click();
    expect(details.classList.contains('rg-gone')).toBe(false);
    expect(details.open).toBe(true);
    expect(f.element.checkVisibility()).toBe(true);
  });

  test('Hide is a toggle: pressed again, it shows the panel', () => {
    const p = makePanel();
    const t = toolbar(p, { hide: true });
    const b = t.element.querySelector('button') as HTMLButtonElement;
    const details = p.root.querySelector('details') as HTMLDetailsElement;
    b.click();
    expect(b.textContent).toBe('Show');
    b.click();
    expect(b.textContent).toBe('Hide');
    expect(details.classList.contains('rg-gone')).toBe(false);
  });

  test('hovering a hidden panel shows it while the pointer stays', async () => {
    const p = makePanel();
    const f = folder(p, 'Field');
    const t = toolbar(p, { hide: true });
    (t.element.querySelector('button') as HTMLButtonElement).click();
    const summary = p.root.querySelector('summary') as HTMLElement;
    await userEvent.hover(summary);
    expect(f.element.checkVisibility()).toBe(true);
    await userEvent.unhover(summary);
    expect(f.element.checkVisibility()).toBe(false);
  });

  test('hidden is remembered for the page', () => {
    const a = makePanel();
    const t = toolbar(a, { hide: true });
    (t.element.querySelector('button') as HTMLButtonElement).click();
    a.dispose();
    const b = makePanel();
    toolbar(b, { hide: true });
    expect(b.root.querySelector('details')?.classList.contains('rg-gone')).toBe(true);
  });
});
