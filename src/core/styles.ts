const sheets = new Map<string, CSSStyleSheet>();
const adopted = new WeakMap<ShadowRoot, Set<string>>();

/** Adopts the sheet `id` into `root` once, creating and caching it on first use. */
export function adopt(root: ShadowRoot, id: string, cssText: string): void {
  let ids = adopted.get(root);
  if (!ids) {
    ids = new Set();
    adopted.set(root, ids);
  }
  if (ids.has(id)) return;
  let sheet = sheets.get(id);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(cssText);
    sheets.set(id, sheet);
  }
  ids.add(id);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

// A floating panel: the host scrolls, not the panel, so the scrollbar sits in the host's right
// padding, outside the panel. The scroll area starts and ends 16px from the window edges. A mask
// rounds its corners like the panel's (two crossed rectangles plus a circle in each corner, all in
// the content box) and keeps the scrollbar strip, so rows scrolling past the pinned header or the
// bottom edge never show in the corners. On a narrow screen it is a sheet along the bottom
// instead, as tall as --rg-sheet (set by dragging its title bar).
// On a touch screen the whole panel is zoomed, so text is 16px (Safari zooms the page into
// smaller inputs) and targets grow.
export const BASE_CSS: string = `:host{all:initial;display:block;--r:var(--vippa-radius,12px)}
:host(.rg-host){position:fixed;top:16px;right:6px;z-index:2147483000;box-sizing:border-box;max-height:calc(100dvh - 32px);padding-right:10px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;mask:linear-gradient(#000 0 0) 50%/calc(100% - calc(2*var(--r))) 100% no-repeat content-box,linear-gradient(#000 0 0) 50%/100% calc(100% - calc(2*var(--r))) no-repeat content-box,radial-gradient(closest-side,#000 97%,#0000) 0 0/calc(2*var(--r)) calc(2*var(--r)) no-repeat content-box,radial-gradient(closest-side,#000 97%,#0000) 100% 0/calc(2*var(--r)) calc(2*var(--r)) no-repeat content-box,radial-gradient(closest-side,#000 97%,#0000) 0 100%/calc(2*var(--r)) calc(2*var(--r)) no-repeat content-box,radial-gradient(closest-side,#000 97%,#0000) 100% 100%/calc(2*var(--r)) calc(2*var(--r)) no-repeat content-box,linear-gradient(#000 0 0) 100% 0/10px 100% no-repeat border-box}
[hidden]{display:none!important}
.rg-panel{all:initial;color-scheme:var(--vippa-scheme,dark);--bg:var(--vippa-bg,light-dark(#fff,#1c1c1e));--fg:var(--vippa-fg,light-dark(#1c1c1e,#f2f2f2));--mu:var(--vippa-muted,light-dark(#6e6e73,#98989d));--a:var(--vippa-accent,light-dark(#3f3f46,#d4d4d8));--f:var(--vippa-input-bg,light-dark(#f2f2f4,#ffffff0d));--l:var(--vippa-border,light-dark(#e5e5ea,#ffffff1a));--hh:36px;--in:var(--vippa-inset,light-dark(#0000000d,#00000040));--h:var(--vippa-row-height,24px);--hd:linear-gradient(var(--vippa-header-bg,light-dark(#00000008,#ffffff0a)) 0 0),var(--bg);display:block;box-sizing:border-box;width:var(--vippa-width,260px);font:400 11.5px/1.3 var(--vippa-font,system-ui,sans-serif);color:var(--fg);background:var(--bg);border-radius:var(--r);box-shadow:0 8px 16px -8px #0007,0 0 0 1px #0000000f;-webkit-font-smoothing:antialiased;overflow:clip}
summary{display:flex;align-items:center;gap:2px;cursor:pointer;list-style:none;padding:0 12px;height:32px;user-select:none;font-size:12px;font-weight:500}
summary::-webkit-details-marker{display:none}
summary>span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
summary::after{content:"";flex:none;width:20px;height:20px;margin-right:-2px;background:linear-gradient(var(--mu) 0 0) 50%/10px 1.5px no-repeat,linear-gradient(var(--mu) 0 0) 50%/1.5px 10px no-repeat}
details[open]>summary::after{background-size:10px 1.5px,0 0}
.rg-fixed>summary{position:sticky;top:0;z-index:1;border-radius:var(--r) var(--r) 0 0}
.rg-panel>summary{height:var(--hh);font-size:12.5px;font-weight:600;background:var(--hd)}
:focus-visible{outline:2px solid var(--a);outline-offset:-2px}
.rg-children{display:flex;flex-direction:column}
.rg-row{display:flex;gap:8px;padding:2px 10px;min-width:0}
.rg-panel>.rg-children{background:var(--hd)}
.rg-panel>.rg-children>.rg-row{margin-left:6px;background:var(--in)}
.rg-panel>.rg-children>.rg-row:first-child,.rg-panel>.rg-children>:not(.rg-row)+.rg-row{padding-top:9px;border-top-left-radius:8px}
.rg-panel>.rg-children>.rg-row:is(:last-child,:has(+:not(.rg-row))){padding-bottom:9px;border-bottom-left-radius:8px}
.rg-panel>.rg-children>.rg-row:last-child{margin-bottom:6px}
.rg-row>label{flex:0 0 var(--vippa-label-width,38%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:var(--h);color:var(--mu)}
.rg-widget{flex:1;display:flex;align-items:center;gap:6px;min-width:0;min-height:var(--h)}
.rg-disabled{opacity:.4;pointer-events:none}
.rg-driven>label{color:var(--a)}
input,select,textarea,button{box-sizing:border-box;font:inherit;color:inherit;margin:0;min-width:0}
input[type=text],input[type=search],textarea,select{width:100%;height:22px;background:var(--f);border:1px solid var(--l);border-radius:6px;padding:0 7px;text-overflow:ellipsis}
:is(input[type=text],input[type=search],textarea,select):focus{outline:0;border-color:var(--a)}
input[type=range]{border-radius:5px}
input[type=range]::-webkit-slider-thumb{appearance:none;width:10px;height:10px;margin-top:-4px;border:2px solid var(--fg);border-radius:50%;box-sizing:border-box;background:var(--rg-thumb,var(--a))}
input[type=range]::-moz-range-thumb{width:10px;height:10px;border:2px solid var(--fg);border-radius:50%;box-sizing:border-box;background:var(--rg-thumb,var(--a))}
canvas{border-radius:5px}
@media (max-width:600px){:host(.rg-host){inset:auto 0 0;max-height:var(--rg-sheet,50dvh);padding:0;mask:none}
.rg-fixed{width:auto;border-radius:var(--r) var(--r) 0 0;padding-bottom:env(safe-area-inset-bottom)}
.rg-fixed>summary{touch-action:none}
.rg-fixed>summary::before{content:"";position:absolute;top:4px;left:calc(50% - 18px);width:36px;height:4px;border-radius:2px;background:var(--l)}}
@media (pointer:coarse){.rg-panel{zoom:1.4}
.rg-panel input[type=range]{height:22px}
.rg-panel input[type=range]::-webkit-slider-thumb{width:16px;height:16px;margin-top:-7px}
.rg-panel input[type=range]::-moz-range-thumb{width:16px;height:16px}}
`;
