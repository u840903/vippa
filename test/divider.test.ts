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
