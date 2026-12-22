import { describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { number } from '../src/index.ts';
import { makePanel, pointer, q } from './helpers.ts';

async function typeInto(el: HTMLInputElement, text: string): Promise<void> {
  el.focus();
  el.select();
  await userEvent.keyboard(text);
}

describe('number', () => {
  test('the box next to a slider shows a text cursor, not a drag cursor', () => {
    const p = makePanel();
    const slider = number(p, { v: 1 }, 'v', { min: 0, max: 5 });
    const box = slider.element.querySelector('.rg-num') as HTMLElement;
    expect(getComputedStyle(box).cursor).toBe('text');
    const drag = number(p, { w: 1 }, 'w');
    expect(getComputedStyle(drag.element.querySelector('.rg-num') as HTMLElement).cursor).toBe(
      'ew-resize',
    );
  });

  test('renders a slider with both bounds and a box otherwise', () => {
    const p = makePanel();
    const ranged = number(p, { a: 1 }, 'a', { min: 0, max: 5 });
    const free = number(p, { b: 1 }, 'b', { min: 0 });
    expect(ranged.element.querySelector('input[type=range]')).not.toBeNull();
    expect(ranged.element.querySelector('input[type=text]')).not.toBeNull();
    expect(free.element.querySelector('input[type=range]')).toBeNull();
    expect(q<HTMLInputElement>(free.element, 'input').inputMode).toBe('decimal');
  });

  test('default steps: (max - min) / 100 with bounds, 1 for integers, 0.01 otherwise', async () => {
    const p = makePanel();
    const ranged = number(p, { a: 1 }, 'a', { min: 0, max: 5 });
    expect(q<HTMLInputElement>(ranged.element, 'input[type=range]').step).toBe('0.05');

    const ints = { v: 3 };
    const intBox = q<HTMLInputElement>(number(p, ints, 'v').element, 'input');
    intBox.focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(ints.v).toBe(4);

    const floats = { v: 0.5 };
    const floatBox = q<HTMLInputElement>(number(p, floats, 'v').element, 'input');
    floatBox.focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(floats.v).toBe(0.51);
    expect(floatBox.value).toBe('0.51');
  });

  test('with step 0.1, typing 0.30000000000000004 commits 0.3', async () => {
    const p = makePanel();
    const obj = { v: 0 };
    const box = q<HTMLInputElement>(number(p, obj, 'v', { step: 0.1 }).element, 'input');
    await typeInto(box, '0.30000000000000004{Enter}');
    expect(obj.v).toBe(0.3);
    expect(box.value).toBe('0.3');
  });

  test('without a step, typing 1.5 into { v: 1 } commits 1.5', async () => {
    const p = makePanel();
    const obj = { v: 1 };
    const box = q<HTMLInputElement>(number(p, obj, 'v').element, 'input');
    await typeInto(box, '1.5{Enter}');
    expect(obj.v).toBe(1.5);
  });

  test('clamps to a single bound', async () => {
    const p = makePanel();
    const obj = { lo: 1, hi: 1 };
    const lo = q<HTMLInputElement>(number(p, obj, 'lo', { min: 0 }).element, 'input');
    const hi = q<HTMLInputElement>(number(p, obj, 'hi', { max: 10 }).element, 'input');
    await typeInto(lo, '-5{Enter}');
    await typeInto(hi, '50{Enter}');
    expect(obj).toEqual({ lo: 0, hi: 10 });
  });

  test('an initial value of 7 with max 5 shows 5 and is not written back', () => {
    const p = makePanel();
    const obj = { v: 7 };
    const box = q<HTMLInputElement>(number(p, obj, 'v', { max: 5 }).element, 'input');
    expect(box.value).toBe('5');
    expect(obj.v).toBe(7);
  });

  test('typed NaN restores the last value without a commit', async () => {
    const p = makePanel();
    const obj = { v: 2 };
    const c = number(p, obj, 'v');
    const onChange = vi.fn();
    c.onChange(onChange);
    const box = q<HTMLInputElement>(c.element, 'input');
    await typeInto(box, 'abc{Enter}');
    expect(box.value).toBe('2');
    expect(obj.v).toBe(2);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Arrow keys step, and Shift multiplies by 10', async () => {
    const p = makePanel();
    const obj = { v: 0 };
    const c = number(p, obj, 'v');
    const onFinish = vi.fn();
    c.onFinishChange(onFinish);
    q<HTMLInputElement>(c.element, 'input').focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(obj.v).toBe(1);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(obj.v).toBe(-1);
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(obj.v).toBe(9);
    expect(onFinish).toHaveBeenCalledTimes(4);
  });

  test('a drag of more than 3 px changes the value and fires onFinishChange once', () => {
    const p = makePanel();
    const obj = { v: 1 };
    const c = number(p, obj, 'v');
    const onChange = vi.fn();
    const onFinish = vi.fn();
    c.onChange(onChange);
    c.onFinishChange(onFinish);
    const box = q<HTMLInputElement>(c.element, 'input');
    pointer(box, 'pointerdown', 100, 10);
    pointer(box, 'pointermove', 102, 10);
    expect(obj.v).toBe(1);
    pointer(box, 'pointermove', 110, 10);
    expect(obj.v).toBe(6);
    pointer(box, 'pointermove', 120, 10);
    expect(obj.v).toBe(11);
    pointer(box, 'pointerup', 120, 10);
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledWith(11);
    expect(c.element.getRootNode() instanceof ShadowRoot).toBe(true);
    expect((c.element.getRootNode() as ShadowRoot).activeElement).not.toBe(box);
  });

  test('a click without movement focuses the box, and typed text commits on Enter', async () => {
    const p = makePanel();
    const obj = { v: 1 };
    const c = number(p, obj, 'v');
    const box = q<HTMLInputElement>(c.element, 'input');
    pointer(box, 'pointerdown', 50, 10);
    pointer(box, 'pointerup', 51, 10);
    expect(p.root.activeElement).toBe(box);
    await userEvent.keyboard('42{Enter}');
    expect(obj.v).toBe(42);
  });

  test('the slider commits on input and finishes on change', () => {
    const p = makePanel();
    const obj = { v: 1 };
    const c = number(p, obj, 'v', { min: 0, max: 5 });
    const onChange = vi.fn();
    const onFinish = vi.fn();
    c.onChange(onChange);
    c.onFinishChange(onFinish);
    const range = q<HTMLInputElement>(c.element, 'input[type=range]');
    range.value = '2.5';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    expect(obj.v).toBe(2.5);
    expect(q<HTMLInputElement>(c.element, 'input[type=text]').value).toBe('2.5');
    range.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  test('callbacks do not fire on set', () => {
    const p = makePanel();
    const obj = { v: 1 };
    const c = number(p, obj, 'v');
    const onChange = vi.fn();
    const onFinish = vi.fn();
    c.onChange(onChange);
    c.onFinishChange(onFinish);
    c.set(4);
    expect(obj.v).toBe(4);
    expect(c.get()).toBe(4);
    expect(q<HTMLInputElement>(c.element, 'input').value).toBe('4');
    expect(onChange).not.toHaveBeenCalled();
    expect(onFinish).not.toHaveBeenCalled();
  });
});

test('the number box beside a slider shows a border while focused', () => {
  const p = makePanel();
  const c = number(p, { v: 0.5 }, 'v', { min: 0, max: 1 });
  const box = q<HTMLInputElement>(c.element, 'input.rg-short');
  const clear = 'rgba(0, 0, 0, 0)';
  expect(getComputedStyle(box).borderTopColor).toBe(clear);
  box.focus();
  expect(getComputedStyle(box).borderTopColor).not.toBe(clear);
});

test('unit is shown after the value, and typing it is optional', () => {
  const p = makePanel();
  const o = { n: 49, w: 10 };
  const c = number(p, o, 'n', { min: 1, max: 250, step: 1, unit: 'k' });
  const box = q<HTMLInputElement>(c.element, 'input.rg-num');
  expect(box.value).toBe('49k');
  box.value = '60k';
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(o.n).toBe(60);
  box.value = '70';
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(o.n).toBe(70);
  expect(box.value).toBe('70k');
  const free = number(p, o, 'w', { unit: ' px' });
  expect(q<HTMLInputElement>(free.element, 'input').value).toBe('10 px');
});

test('compact shows 49k and 1.2M and reads 30000, 30k and 0.03M alike', () => {
  const p = makePanel();
  const o = { n: 49000 };
  const c = number(p, o, 'n', { min: 1000, max: 2e6, step: 1000, compact: true });
  const box = q<HTMLInputElement>(c.element, 'input.rg-num');
  expect(box.value).toBe('49k');
  const type = (text: string): void => {
    box.value = text;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  };
  type('30000');
  expect([o.n, box.value]).toEqual([30000, '30k']);
  type('45k');
  expect(o.n).toBe(45000);
  type('0.05M');
  expect(o.n).toBe(50000);
  type('1.2M');
  expect([o.n, box.value]).toEqual([1200000, '1.2M']);
});

test('compact shows the exact value, so it can be typed back', () => {
  const p = makePanel();
  const o = { n: 1234 };
  const c = number(p, o, 'n', { compact: true });
  const box = q<HTMLInputElement>(c.element, 'input.rg-num');
  expect(box.value).toBe('1.234k');
  box.value = '1.23k';
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect([o.n, box.value]).toEqual([1230, '1.23k']);
  c.set(999999);
  expect(box.value).toBe('999.999k');
});

describe('format and parse', () => {
  const hhmm = (h: number): string => {
    const m = Math.round(h * 60);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  const read = (t: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t);
    return m ? Number(m[1]) + Number(m[2]) / 60 : null;
  };

  test('the box shows format(value); the slider stays numeric', () => {
    const p = makePanel();
    const o = { time: 21.61 };
    const c = number(p, o, 'time', { min: 0, max: 48, step: 0.01, format: hhmm, parse: read });
    const box = q<HTMLInputElement>(c.element, '.rg-num');
    expect(box.value).toBe('21:37');
    expect(box.inputMode).toBe('text');
    expect(q<HTMLInputElement>(c.element, 'input[type=range]').value).toBe('21.61');
  });

  test('typed text goes through parse; text that parse rejects puts the value back', async () => {
    const p = makePanel();
    const o = { time: 21.61 };
    const c = number(p, o, 'time', { min: 0, max: 48, format: hhmm, parse: read });
    const box = q<HTMLInputElement>(c.element, '.rg-num');
    await typeInto(box, '03:15{Enter}');
    expect(o.time).toBe(3.25);
    expect(box.value).toBe('03:15');
    await typeInto(box, 'soon{Enter}');
    expect(o.time).toBe(3.25);
    expect(box.value).toBe('03:15');
  });

  test('a parsed value is clamped and snapped like a typed number', async () => {
    const p = makePanel();
    const o = { time: 1 };
    const c = number(p, o, 'time', { min: 0, max: 10, step: 0.5, format: hhmm, parse: read });
    const box = q<HTMLInputElement>(c.element, '.rg-num');
    await typeInto(box, '23:00{Enter}');
    expect(o.time).toBe(10);
    await typeInto(box, '02:20{Enter}');
    expect(o.time).toBe(2.5);
  });
});
