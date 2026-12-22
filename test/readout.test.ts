import { describe, expect, test } from 'vitest';
import { changes, number, readout, reset, values } from '../src/index.ts';
import { frames, makePanel, q } from './helpers.ts';

describe('readout', () => {
  test('shows the value next to its label, read-only', () => {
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
});
