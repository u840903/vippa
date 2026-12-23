import { describe, expect, test } from 'vitest';
import { changes, divider, folder, number, search, values } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

describe('divider', () => {
  test('a line between rows that holds no value', () => {
    const p = makePanel();
    const f = folder(p, 'Time');
    const obj = { a: 1, b: 2 };
    number(f, obj, 'a');
    const d = divider(f);
    number(f, obj, 'b');
    expect(d.element.getAttribute('role')).toBe('separator');
    expect(d.element.previousElementSibling?.matches('.rg-row')).toBe(true);
    expect(d.element.getBoundingClientRect().height).toBeGreaterThan(8);
    expect(values(p)).toEqual({ 'Time/a': 1, 'Time/b': 2 });
    expect(changes(p)).toEqual({});
    d.dispose();
    expect(d.element.isConnected).toBe(false);
  });

  test('between sections it is only the line, evenly spaced', () => {
    const p = makePanel();
    const a = folder(p, 'A', { open: false });
    const d = divider(p);
    const b = folder(p, 'B', { open: false });
    const style = getComputedStyle(d.element);
    expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(style.paddingTop).toBe(style.paddingBottom);
    const line = d.element.getBoundingClientRect();
    expect(line.top).toBe(a.element.getBoundingClientRect().bottom);
    expect(b.element.getBoundingClientRect().top).toBe(line.bottom);
  });

  test('between rows at the top of the panel it stays in their inset', () => {
    const p = makePanel();
    const row = number(p, { a: 1 }, 'a').element;
    const d = divider(p);
    number(p, { b: 1 }, 'b');
    const inset = getComputedStyle(row).backgroundColor;
    expect(inset).not.toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(d.element).backgroundColor).toBe(inset);
    expect(getComputedStyle(row).borderBottomLeftRadius).toBe('0px');
  });

  test('between rows and a section it is only the line, and the rows end their inset', () => {
    const p = makePanel();
    const above = number(p, { a: 1 }, 'a').element;
    const first = divider(p);
    folder(p, 'A', { open: false });
    const second = divider(p);
    const below = number(p, { b: 1 }, 'b').element;
    for (const d of [first, second])
      expect(getComputedStyle(d.element).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(above).borderBottomLeftRadius).toBe('8px');
    expect(getComputedStyle(below).borderTopLeftRadius).toBe('8px');
  });

  test('search hides it and does not count it', () => {
    const p = makePanel();
    const s = search(p);
    number(p, { a: 1 }, 'a');
    const d = divider(p);
    const field = q<HTMLInputElement>(s.element, 'input');
    field.value = 'a';
    field.dispatchEvent(new Event('input'));
    expect(field.placeholder).toBe('Search 1 controls');
    expect(d.element.hidden).toBe(true);
  });
});
