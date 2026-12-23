import { describe, expect, test } from 'vitest';
import { isLoopRunning } from '../src/core/listen.ts';
import { icon } from '../src/icon.ts';
import { actions, folder, number, onFinishChange, search, values } from '../src/index.ts';
import { makePanel, q, setAndFire } from './helpers.ts';

describe('folder', () => {
  test('key names it in paths; its title is what people see and search', () => {
    const p = makePanel();
    const f = folder(p, 'Flow field', { key: 'Field' });
    const n = number(folder(f, 'Inner'), { v: 1 }, 'v', { min: 0, max: 5 });
    const paths: string[] = [];
    onFinishChange(p, (_value, path) => paths.push(path));
    setAndFire(q<HTMLInputElement>(n.element, 'input[type=range]'), '2', 'change');
    expect(paths).toEqual(['Field/Inner/v']);
    expect(values(p)).toEqual({ 'Field/Inner/v': 2 });
    actions(p);
    expect(p.root.querySelector('[aria-label="Reset Flow field"]')).not.toBeNull();
    const bar = search(p).element;
    setAndFire(q<HTMLInputElement>(bar, 'input'), 'flow', 'input');
    expect(n.element.hidden).toBe(false);
    expect(q(f.element, 'summary > span').textContent).toBe('Flow field');
  });

  test('folders nest', () => {
    const p = makePanel();
    const outer = folder(p, 'Outer');
    const inner = folder(outer, 'Inner');
    number(inner, { v: 1 }, 'v');
    expect(outer.element.parentElement?.closest('details')).toBe(q(p.root, '.rg-panel'));
    expect(inner.element.parentElement?.closest('details')).toBe(outer.element);
    expect(inner.element.querySelector('summary')?.textContent).toBe('Inner');
    expect(inner.element.querySelector('[data-control=number]')).not.toBeNull();
  });

  test('an icon is drawn before the title, in the lucide format', () => {
    const p = makePanel({ icon: icon([['circle', { cx: '12', cy: '12', r: '10' }]]) });
    const f = folder(p, 'Motion', {
      icon: icon([
        ['path', { d: 'M2 12h20', key: 'a' }],
        ['circle', { cx: 12, cy: 12, r: 3 }],
      ]),
    });
    const svg = f.element.querySelector('summary > svg.rg-icon') as SVGSVGElement;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.nextElementSibling?.textContent).toBe('Motion');
    expect(svg.querySelector('path')?.getAttribute('d')).toBe('M2 12h20');
    expect(svg.querySelector('path')?.hasAttribute('key')).toBe(false);
    expect(svg.querySelector('circle')?.getAttribute('r')).toBe('3');
    expect(q(p.root, '.rg-panel > summary > svg.rg-icon')).not.toBeNull();
    expect(folder(p, 'Plain').element.querySelector('svg')).toBeNull();
  });

  test('header: false: no title bar, always open, contents in the same inset', () => {
    const p = makePanel();
    const plain = folder(p, 'Plain');
    const bare = folder(p, 'Bare', { header: false, open: false });
    number(plain, { v: 1 }, 'v');
    number(bare, { v: 1 }, 'v');
    expect(bare.element.open).toBe(true);
    const summary = q(bare.element, 'summary');
    expect(getComputedStyle(summary).display).toBe('none');
    expect(summary.getBoundingClientRect().height).toBe(0);
    const inset = (f: typeof plain) => {
      const body = q(f.element, '.rg-children');
      const box = body.getBoundingClientRect();
      const { marginLeft, paddingTop, backgroundColor } = getComputedStyle(body);
      return [box.left, box.width, marginLeft, paddingTop, backgroundColor];
    };
    expect(inset(bare)).toEqual(inset(plain));
    // the contents start at the top of the section
    expect(q(bare.element, '.rg-children').getBoundingClientRect().top).toBe(
      bare.element.getBoundingClientRect().top,
    );
  });

  test('folders are open by default, and open(false) collapses them', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    expect(f.element.open).toBe(true);
    f.open(false);
    expect(f.element.open).toBe(false);
    f.open();
    expect(f.element.open).toBe(true);
    expect(folder(p, 'Closed', { open: false }).element.open).toBe(false);
  });

  test('dispose disposes its controls and removes them from listen()', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    const c = number(f, { v: 1 }, 'v').listen();
    expect(isLoopRunning()).toBe(true);
    f.dispose();
    expect(f.element.isConnected).toBe(false);
    expect(c.element.isConnected).toBe(false);
    expect(isLoopRunning()).toBe(false);
    expect(() => f.dispose()).not.toThrow();
  });

  test('refresh on a folder refreshes controls inside', () => {
    const p = makePanel();
    const f = folder(p, 'F');
    const obj = { v: 1 };
    number(f, obj, 'v');
    obj.v = 7;
    f.refresh();
    expect(q<HTMLInputElement>(f.element, 'input').value).toBe('7');
    obj.v = 9;
    p.refresh();
    expect(q<HTMLInputElement>(f.element, 'input').value).toBe('9');
  });
});
