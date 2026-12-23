import { describe, expect, test } from 'vitest';
import { changes, folder, number, readout, reset, values } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

describe('readout', () => {
  test('shows its label above the value, read-only', () => {
    const p = makePanel();
    const c = readout(p, { sun: 'up' }, 'sun', { label: 'Sun' });
    expect(q(c.element, 'label').textContent).toBe('Sun');
    expect(q(c.element, 'output').textContent).toBe('up');
    expect(c.element.querySelector('input,select,textarea,button')).toBeNull();
  });

  test('numbers keep up to three decimals; format gives the text', () => {
    const p = makePanel();
    const obj = { a: Math.PI, b: 12000, deg: -8.1234 };
    expect(q(readout(p, obj, 'a').element, 'output').textContent).toBe('3.142');
    expect(q(readout(p, obj, 'b').element, 'output').textContent).toBe('12,000');
    const deg = readout(p, obj, 'deg', { format: (v) => `${v.toFixed(1)}°` });
    expect(q(deg.element, 'output').textContent).toBe('-8.1°');
  });

  test('listen() follows the value; refresh() reads it once', async () => {
    const p = makePanel();
    const obj = { t: 1 };
    const c = readout(p, obj, 't').listen();
    obj.t = 2;
    await frames(2);
    expect(q(c.element, 'output').textContent).toBe('2');
    c.listen(false);
    obj.t = 3;
    c.refresh();
    expect(q(c.element, 'output').textContent).toBe('3');
  });

  test('persist, Copy and Reset leave it out', () => {
    const p = makePanel();
    const obj = { n: 1, info: 'x' };
    number(p, obj, 'n');
    readout(p, obj, 'info');
    obj.info = 'y';
    expect(Object.keys(values(p))).toEqual(['n']);
    expect(changes(p)).toEqual({});
    reset(p);
    expect(obj.info).toBe('y');
  });

  test('readouts sit two to a line at the bottom of their section', () => {
    const p = makePanel();
    const f = folder(p, 'Data');
    const o = { a: 1, b: 2, c: 3, x: 0.5 };
    const a = readout(f, o, 'a');
    const b = readout(f, o, 'b');
    const x = number(f, o, 'x', { min: 0, max: 1 });
    const c = readout(f, o, 'c');
    const top = (e: Element) => e.getBoundingClientRect().top;
    const left = (e: Element) => e.getBoundingClientRect().left;
    // Added before the slider, shown after it.
    expect(top(a.element)).toBeGreaterThan(top(x.element));
    expect(top(a.element)).toBe(top(b.element));
    expect(left(b.element)).toBeGreaterThan(left(a.element));
    expect(top(c.element)).toBeGreaterThan(top(a.element));
    expect(left(c.element)).toBe(left(a.element));
    // The tiles run to the section's bottom edge.
    const box = a.element.parentElement as HTMLElement;
    expect(c.element.getBoundingClientRect().bottom).toBe(box.getBoundingClientRect().bottom);
  });
});
