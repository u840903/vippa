import { createControl, report } from '../core/control.js';
import { isTextEntry } from '../core/isolation.js';
import { adopt } from '../core/styles.js';
import type { ButtonControl, Container, KeysOf } from '../core/types.js';

export const BUTTON_CSS: string = `/*rg:button*/.rg-btn{flex:1;display:flex;align-items:center;justify-content:space-between;height:22px;padding:0 4px 0 8px;background:light-dark(#fff,#242427);border:0;border-radius:6px;font-weight:500;cursor:pointer;box-shadow:inset 0 0 0 1px light-dark(#0000001a,#ffffff0a),inset 0 1px light-dark(#fff,#ffffff0d),0 1px 2px #00000014;transition:background .15s}
@media (hover:hover){.rg-btn:hover:not(:disabled){background:light-dark(#f4f4f5,#2c2c30)}}
.rg-btn:disabled{opacity:.4;cursor:default}
.rg-btn kbd{display:grid;place-items:center;min-width:16px;height:16px;padding:0 3px;box-sizing:border-box;border-radius:4px;background:var(--bg);box-shadow:inset 0 -1px 0 var(--l);font:inherit;font-size:9.5px;font-weight:500;line-height:1;color:var(--mu)}`;

/**
 * A button that calls `obj[key]` with `obj` as `this`. `shortcut` is a key (as in
 * `KeyboardEvent.key`) that clicks it from anywhere on the page, except while typing in a field.
 */
export function button<T extends object, K extends KeysOf<T, () => unknown>>(
  parent: Container,
  obj: T,
  key: K,
  options: { label?: string; shortcut?: string } = {},
): ButtonControl {
  let setDisabled: (flag: boolean) => void = () => {};
  const text = options.label ?? String(key);
  const control = createControl<unknown>(
    parent,
    obj,
    key,
    'button',
    null,
    (widget, ctx) => {
      adopt(ctx.root, 'button', BUTTON_CSS);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'rg-btn';
      el.id = ctx.id;
      el.textContent = text;
      widget.append(el);
      const { shortcut } = options;
      if (shortcut) {
        const hint = document.createElement('kbd');
        hint.textContent = shortcut.length === 1 ? shortcut.toUpperCase() : shortcut;
        el.append(hint);
        el.setAttribute('aria-keyshortcuts', shortcut);
        const want = shortcut.toLowerCase();
        addEventListener(
          'keydown',
          (e) => {
            // The real target, even inside another shadow root (e.target is retargeted).
            const t = e.composedPath()[0] as HTMLElement;
            if (
              e.key.toLowerCase() !== want ||
              e.repeat ||
              e.metaKey ||
              e.ctrlKey ||
              e.altKey ||
              t.isContentEditable ||
              t instanceof HTMLSelectElement ||
              isTextEntry(t)
            ) {
              return;
            }
            e.preventDefault();
            el.click();
          },
          // Capture, so the panel's key isolation can't swallow it while a panel control has focus.
          { capture: true, signal: ctx.signal },
        );
      }
      let userDisabled = false;
      let busy = false;
      const sync = (): void => {
        el.disabled = userDisabled || busy;
      };
      setDisabled = (flag) => {
        userDisabled = flag;
        sync();
      };
      el.addEventListener(
        'click',
        () => {
          if (busy) return;
          let result: unknown;
          try {
            const fn = (obj as Record<PropertyKey, unknown>)[key] as () => unknown;
            result = fn.call(obj);
          } catch (error) {
            report(error);
            return;
          }
          if (result !== null && typeof result === 'object' && 'then' in result) {
            const then = (result as PromiseLike<unknown>).then;
            if (typeof then !== 'function') return;
            busy = true;
            sync();
            const settle = (): void => {
              busy = false;
              sync();
            };
            then.call(result, settle, (error: unknown) => {
              report(error);
              settle();
            });
          }
        },
        { signal: ctx.signal },
      );
      return { update() {}, disable: (flag) => setDisabled(flag), isEditing: () => false };
    },
    { search: `${text} ${String(key)}`, stateless: true },
  );
  return {
    element: control.element,
    disable(flag = true) {
      control.element.classList.toggle('rg-disabled', flag);
      setDisabled(flag);
    },
    dispose: () => control.dispose(),
  };
}
