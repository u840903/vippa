import { internals, names } from '../core/registry.js';
import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';
import { folder } from './folder.js';
import { createGraph, SAMPLES } from './fps/graph.js';
import type { AddTime, GpuPhase, GpuTimer } from './fps/types.js';

const CSS = `/*rg:fps*/.rg-fps{flex-direction:column;align-items:stretch;gap:6px}
.rg-folder>.rg-children>.rg-row:has(>.rg-fps){padding-block:3px}
.rg-fps canvas{display:block;width:100%;height:40px;border-radius:5px;background:var(--f);color:var(--a)}
.rg-bars{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:4px 8px}
.rg-bars>div{display:contents}
.rg-fps [hidden]{display:none}
.rg-bars span{color:var(--mu)}
.rg-bar{position:relative;display:flex;height:6px;border-radius:3px;background:var(--f);overflow:hidden}
.rg-bar b{position:absolute;top:0;bottom:0;width:2px;translate:-50%;background:var(--bg)}
.rg-fps i{background:var(--a)}
.rg-fps i.rg-c{opacity:.45}
.rg-fps small{font-size:10px;color:var(--mu)}
.rg-bars output{min-width:4.5em;text-align:right;font-variant-numeric:tabular-nums}
.rg-bars output.rg-over{color:var(--vippa-warn,#ff6b5e)}`;

const WINDOW_MS = 500;

export interface FpsMonitor {
  /** The monitor's section. */
  readonly element: HTMLDetailsElement;
  /**
   * Counts one frame. Call it once per frame your app renders to measure those frames;
   * until the first call, the monitor counts browser animation frames.
   */
  tick(): void;
  /** Starts timing a frame's CPU work. Call `end()` when the frame's work is done. */
  begin(): void;
  /** Ends the CPU timing started by `begin()`; the monitor shows the average per frame. */
  end(): void;
  /**
   * Adds GPU time measured elsewhere, in ms, such as by an engine's own timestamp queries (wgpu,
   * Dawn, Emscripten), to this frame's `compute` or `render` time. Reports of a phase add up.
   */
  report(phase: GpuPhase, ms: number): void;
  dispose(): void;
}

// Chromium's performance.memory.
interface HeapMemory {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

interface Sum {
  ms: number;
  frames: number;
  last: number;
}

const sum = (): Sum => ({ ms: 0, frames: 0, last: -1 });
// Adds time to a sum, counting each frame once however many times it's timed.
const add = (s: Sum, ms: number, frame: number): void => {
  s.ms += ms;
  if (s.last !== frame) {
    s.last = frame;
    s.frames += 1;
  }
};
const average = (s: Sum): number => (s.frames ? s.ms / s.frames : 0);
// A share as a CSS length, capped at the full width.
const share = (v: number): string => `${Math.min(v, 1) * 100}%`;
// Adds to a history, keeping the last SAMPLES.
const push = <T>(list: T[], v: T): void => {
  list.push(v);
  if (list.length > SAMPLES) list.shift();
};
// Sets `hidden` only when it changes, so an unchanged element isn't touched.
const hide = (e: HTMLElement, v: boolean): void => {
  if (e.hidden !== v) e.hidden = v;
};
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

/**
 * Adds a collapsible section about frame rate: a graph against the display's frame budget
 * (dashed), in the warning color where it goes above, over an FPS bar whose full width is the
 * display's rate, marked with the lowest, average and highest rate of the last 30 seconds; the
 * rate turns the warning color when a frame was dropped. Once the app reports timings, the graph
 * shows the work per frame (the slower of CPU and GPU, which run side by side) and bars show the
 * CPU and GPU time per frame (GPU split into compute and render) as a share of the budget; until
 * then it shows the slowest gap between frames. GPU time comes from the `gpu` option, a
 * `webgpuTimer` or a `webglTimer`, or from the app's own measurements (`report()`), as from a wasm
 * engine. An app that aims for fewer frames than the display shows gives that rate with `target`
 * (undefined: the display's), and is measured against it instead.
 */
export function fps(
  parent: Container,
  options: {
    label?: string;
    open?: boolean;
    icon?: Element;
    gpu?: GpuTimer;
    memory?: WebAssembly.Memory;
    target?: () => number | undefined;
  } = {},
): FpsMonitor {
  const section = folder(parent, options.label ?? 'Performance', {
    open: options.open,
    icon: options.icon,
  });
  const inner = internals(section);
  adopt(inner.root, 'fps', CSS);

  const row = el('div', 'rg-row');
  row.dataset.control = 'fps';
  names.set(row, ''); // searchable by its section's title
  const widget = el('div', 'rg-widget rg-fps');
  const canvas = el('canvas');
  const bars = el('div', 'rg-bars');
  // One bar: a label, a track with one fill per phase, and its value. Updating one text node is a
  // characterData change, so it doesn't wake childList observers.
  const bar = (name: string, phases: number) => {
    const line = el('div');
    const track = el('div', 'rg-bar');
    const fills = Array.from({ length: phases }, (_, i) => el('i', i < phases - 1 ? 'rg-c' : ''));
    const out = el('output');
    const value = document.createTextNode('–');
    out.append(value);
    track.append(...fills);
    line.append(el('span', '', name), track, out);
    line.hidden = true;
    bars.append(line);
    return { line, track, fills, out, value };
  };
  // The rate, against the display's: a full bar is a new frame on every refresh. Lines mark the
  // lowest, average and highest rate of the last 30 seconds.
  const fpsBar = bar('FPS', 1);
  fpsBar.line.hidden = false;
  const ticks = [el('b'), el('b'), el('b')];
  fpsBar.track.append(...ticks);
  const cpuBar = bar('CPU', 1);
  const gpuBar = bar('GPU', 2);
  // The JavaScript heap, where the browser tells (Chromium's performance.memory): used, against
  // what's reserved, so a garbage collection empties it a little. With the `memory` option, the
  // wasm memory too (the lighter part), which the heap doesn't count. Neither WebGPU nor WebGL
  // tells GPU memory.
  const memBar = bar('MEM', 2);
  // A tapped bar's details (its tooltip, which touch screens don't show), until it's tapped again.
  const info = el('small');
  const infoText = document.createTextNode('');
  info.append(infoText);
  info.hidden = true;
  let tapped: HTMLElement | null = null;
  const explain = (): void => {
    const text = tapped?.title ?? '';
    if (infoText.data !== text) infoText.data = text;
    hide(info, !text);
  };
  // On the section's own element, so it goes with it.
  bars.addEventListener('click', (e) => {
    const line = (e.target as Element).closest<HTMLElement>('.rg-bars>div');
    tapped = line === tapped ? null : line;
    explain();
  });
  widget.append(canvas, bars, info);
  row.append(widget);

  const displays: number[] = [];
  const rates: number[] = [];
  // What the graph shows for each window, in ms: the work per frame (the slower of CPU and GPU)
  // once the app reports timings, until then the slowest gap between counted frames. `dropped`
  // is whether the last window's display waited longer than one and a half frames for a frame.
  const worst: number[] = [];
  let dropped = false;
  let lastShown = -1;
  // The gaps between animation frames in the window. The ones near the shortest
  // are frames that came on time: their average is one refresh, unaffected by timer jitter, as
  // long as some frames are on time, even when the app is slow.
  const gaps: number[] = [];
  let manual = false;
  let frames = 0;
  let frame = 0;
  let slowest = 0;
  let lastFrame = -1;
  let start = performance.now();
  let rafId = 0;
  let disposed = false;
  let cpuStart = -1;
  const cpu = sum();
  const gpu = { compute: sum(), render: sum() };
  const timer = options.gpu;
  const addGpu: AddTime = (phase, ms, at) => {
    if (disposed) return;
    hide(gpuBar.line, false);
    add(gpu[phase], ms, at);
  };

  // Counts one measured frame and keeps the longest gap between two of them (like the largest
  // of `gaps`, but between the app's frames once it calls tick()).
  const count = (now: number): void => {
    frames += 1;
    if (lastFrame >= 0) slowest = Math.max(slowest, now - lastFrame);
    lastFrame = now;
  };

  const graph = createGraph(canvas);
  let budget = 1000 / 60;
  const gpuTimed = (): number => gpu.compute.frames || gpu.render.frames;
  // GPU answers come a few frames late, so a window that has none yet uses the last one's.
  let lastGpu = 0;
  // Time between the frames of the current window, `elapsed` ms in.
  const interval = (elapsed: number): number => (frames ? elapsed / frames : Infinity);
  // The current window's value for the graph (see `worst`). Work can't take longer than the time
  // between frames while frames keep coming: GPU timers report elapsed time, which on some GPUs
  // (Apple's, which overlap one frame with the next) runs far past it. So that caps it.
  const value = (elapsed: number): number => {
    if (gpuTimed()) lastGpu = average(gpu.compute) + average(gpu.render);
    return cpu.frames || lastGpu
      ? Math.min(Math.max(average(cpu), lastGpu), interval(elapsed))
      : slowest;
  };

  // Fills a bar: each part as a share of `full`, `text` as its value, marked when `over`.
  const show = (
    b: ReturnType<typeof bar>,
    parts: number[],
    full: number,
    text: string,
    over: boolean,
    title = '',
  ): void => {
    b.value.data = text;
    b.out.classList.toggle('rg-over', over);
    for (const [i, part] of parts.entries()) {
      const fill = b.fills[i];
      if (fill) fill.style.width = share(part / full);
    }
    b.line.title = title;
    if (b.line === tapped) explain();
  };
  // A time per frame, marked when it doesn't fit the budget.
  const time = (b: ReturnType<typeof bar>, parts: number[], title?: string): void => {
    const total = parts.reduce((a, v) => a + v, 0);
    show(b, parts, budget, `${total.toFixed(2)} ms`, total > budget, title);
  };

  const showMemory = (): void => {
    const mem = (performance as { memory?: HeapMemory }).memory;
    // A wasm memory only grows, so all of it counts as used.
    const wasm = options.memory?.buffer.byteLength ?? 0;
    if (!mem && !wasm) return;
    const mb = (v: number): number => Math.round(v / 1048576);
    const used = mem?.usedJSHeapSize ?? 0;
    hide(memBar.line, false);
    show(
      memBar,
      [wasm, used],
      wasm + (mem?.totalJSHeapSize ?? 0),
      `${mb(used + wasm)} MB`,
      false,
      [
        mem &&
          `JS heap: ${mb(used)} MB used of ${mb(mem.totalJSHeapSize)} MB reserved, limit ${mb(mem.jsHeapSizeLimit)} MB`,
        wasm && `wasm: ${mb(wasm)} MB`,
      ]
        .filter(Boolean)
        .join(' · '),
    );
  };

  const flush = (now: number): void => {
    const elapsed = now - start;
    if (elapsed < WINDOW_MS) return;
    // A long gap (hidden tab, paused debugger) starts a new window instead of showing a dip.
    if (elapsed < WINDOW_MS * 4) {
      if (gaps.length) {
        const least = Math.min(...gaps) * 1.25;
        const on = gaps.filter((g) => g < least);
        push(displays, Math.round((1000 * on.length) / on.reduce((a, g) => a + g, 0)));
      }
      push(rates, (frames * 1000) / elapsed);
      push(worst, value(elapsed) || elapsed / Math.max(frames, 1));
      dropped = Math.max(...gaps) > budget * 1.5;
      if (section.element.open) {
        // The highest rate of the last ten seconds: an app slower than the display can't lower its
        // own budget unless it misses every refresh for that long. Moving to a faster screen
        // shows at once, to a slower one within ten seconds.
        const hz = Math.min(Math.max(...displays.slice(-20)), options.target?.() || Infinity);
        budget = 1000 / hz;
        const stats = [
          Math.min(...rates),
          rates.reduce((a, v) => a + v, 0) / rates.length,
          Math.max(...rates),
        ].map(Math.round);
        for (const [i, v] of stats.entries()) {
          (ticks[i] as HTMLElement).style.left = share(v / hz);
        }
        const rate = rates.at(-1) as number;
        // The rate is marked when its window dropped a frame.
        show(
          fpsBar,
          [rate],
          hz,
          `${Math.round(rate)} fps`,
          dropped,
          `min ${stats[0]} · avg ${stats[1]} · max ${stats[2]}`,
        );
        // Read before this flush's writes below, so it doesn't force a restyle of them.
        graph.measure();
        // A bar whose timings stopped coming is hidden, until they come again.
        hide(cpuBar.line, !cpu.frames);
        hide(gpuBar.line, !gpuTimed());
        if (cpu.frames) time(cpuBar, [average(cpu)]);
        showMemory();
        if (lastGpu && !gpuBar.line.hidden) {
          const c = average(gpu.compute);
          const r = average(gpu.render);
          // Capped like the graph: no more than the time between frames.
          const k = Math.min(1, interval(elapsed) / lastGpu);
          time(
            gpuBar,
            [c * k, r * k],
            `timer: compute ${c.toFixed(2)} ms · render ${r.toFixed(2)} ms`,
          );
        }
      }
    }
    frames = 0;
    slowest = 0;
    gaps.length = 0;
    start = now;
    // With no GPU answers this window, the app stopped timing the GPU: stop holding the last.
    if (!gpuTimed()) lastGpu = 0;
    for (const s of [cpu, gpu.compute, gpu.render]) Object.assign(s, sum());
  };

  const loop = (now: number): void => {
    if (!manual) count(now);
    frame += 1;
    if (lastShown >= 0) gaps.push(now - lastShown);
    lastShown = now;
    timer?.poll(addGpu);
    flush(now);
    if (section.element.open) {
      graph.draw(worst, Math.min((now - start) / WINDOW_MS, 1), budget, () => value(now - start));
    }
    rafId = requestAnimationFrame(loop);
  };

  const handle: FpsMonitor = {
    element: section.element,
    tick() {
      if (disposed) return;
      if (!manual) {
        manual = true;
        frames = 0;
        slowest = 0;
        start = lastFrame = performance.now();
        return;
      }
      count(performance.now());
    },
    begin() {
      cpuStart = performance.now();
    },
    end() {
      if (disposed || cpuStart < 0) return;
      hide(cpuBar.line, false);
      add(cpu, performance.now() - cpuStart, frame);
      cpuStart = -1;
    },
    report: (phase, ms) => addGpu(phase, ms, frame),
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      graph.dispose();
      timer?.dispose();
      section.dispose();
    },
  };
  inner.body.append(row);
  // Disposing the section (directly or through its parent) stops the loop too.
  inner.children.add({ refresh() {}, dispose: () => handle.dispose() });
  rafId = requestAnimationFrame(loop);
  return handle;
}
