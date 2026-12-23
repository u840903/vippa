import { describe, expect, test } from 'vitest';
import { folder, fps, webglTimer, webgpuTimer } from '../src/index.ts';
import { frames, makePanel, nextFrame, q } from './helpers.ts';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const barOf = (el: Element, name: string): HTMLElement => {
  const line = [...el.querySelectorAll<HTMLElement>('.rg-bars > div')].find(
    (d) => d.querySelector('span')?.textContent === name,
  );
  if (!line) throw new Error(`no bar ${name}`);
  return line;
};
const timeOf = (el: Element, name: string): string =>
  barOf(el, name).querySelector('output')?.textContent ?? '';
// Runs `work` once per animation frame for `ms`, then a couple more frames to flush.
async function everyFrame(work: () => void, ms = 700): Promise<void> {
  let running = true;
  const loop = (): void => {
    if (!running) return;
    work();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  await wait(ms);
  await frames(2);
  running = false;
}

// A stand-in for a WebGL2 context with EXT_disjoint_timer_query_webgl2: every query answers
// at once with the nanoseconds given for the phase that was last marked in `next`.
function fakeGl(ns: { compute: number; render: number } | null) {
  const answers = new Map<object, number>();
  let open: object | null = null;
  const gl = {
    QUERY_RESULT: 1,
    QUERY_RESULT_AVAILABLE: 2,
    next: 'render' as 'compute' | 'render',
    live: 0,
    getExtension: () => (ns ? { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 } : null),
    getParameter: () => false,
    createQuery: () => {
      gl.live += 1;
      return {};
    },
    deleteQuery: () => {
      gl.live -= 1;
    },
    beginQuery: (_: number, query: object) => {
      open = query;
    },
    endQuery: () => {
      if (open && ns) answers.set(open, ns[gl.next]);
      open = null;
    },
    getQueryParameter: (query: object, name: number) =>
      name === gl.QUERY_RESULT_AVAILABLE ? answers.has(query) : answers.get(query),
  };
  return gl;
}

// A stand-in for a WebGPU device with the timestamp-query feature. `pass(writes, phase)` plays a
// pass the app encoded with those timestampWrites: it writes the two timestamps the GPU would,
// `ns[phase]` apart. Resolving, copying and mapping copy the values the way the GPU would.
function fakeDevice(ns: { compute: number; render: number }, features = ['timestamp-query']) {
  let clock = 1000n;
  const device = {
    live: 0,
    submits: 0,
    features: new Set(features),
    createQuerySet: ({ count }: { count: number }) => {
      device.live += 1;
      return { values: new BigInt64Array(count), destroy: () => (device.live -= 1) };
    },
    createBuffer: ({ size }: { size: number }) => {
      device.live += 1;
      const data = new ArrayBuffer(size);
      return {
        data,
        destroy: () => (device.live -= 1),
        mapAsync: () => Promise.resolve(),
        getMappedRange: (offset: number, length: number) => data.slice(offset, offset + length),
        unmap: () => {},
      };
    },
    createCommandEncoder: () => {
      const work: (() => void)[] = [];
      return {
        resolveQuerySet: (
          set: { values: BigInt64Array },
          first: number,
          count: number,
          to: { data: ArrayBuffer },
          at: number,
        ) =>
          work.push(() =>
            new BigInt64Array(to.data, at).set(set.values.subarray(first, first + count)),
          ),
        copyBufferToBuffer: (
          from: { data: ArrayBuffer },
          a: number,
          to: { data: ArrayBuffer },
          b: number,
          size: number,
        ) =>
          work.push(() => new Uint8Array(to.data, b, size).set(new Uint8Array(from.data, a, size))),
        finish: () => work,
      };
    },
    queue: {
      submit: (buffers: (() => void)[][]) => {
        device.submits += 1;
        for (const run of buffers.flat()) run();
      },
    },
    pass(writes: GPURenderPassTimestampWrites | undefined, phase: 'compute' | 'render') {
      if (!writes) return;
      const { values } = writes.querySet as unknown as { values: BigInt64Array };
      values[writes.beginningOfPassWriteIndex as number] = clock;
      clock += BigInt(ns[phase]);
      values[writes.endOfPassWriteIndex as number] = clock;
      clock += 1000n;
    },
  };
  return device;
}

describe('fps', () => {
  test('takes an icon before its title', () => {
    const p = makePanel();
    const mark = document.createElement('span');
    const m = fps(p, { icon: mark });
    expect(m.element.querySelector('summary')?.firstElementChild).toBe(mark);
    m.dispose();
  });

  test('is its own section, titled Performance by default', () => {
    const p = makePanel();
    const m = fps(p);
    expect(m.element.tagName).toBe('DETAILS');
    expect(m.element.open).toBe(true);
    expect(q(m.element, 'summary > span').textContent).toBe('Performance');
    const named = fps(p, { label: 'Render', open: false });
    expect(q(named.element, 'summary > span').textContent).toBe('Render');
    expect(named.element.open).toBe(false);
  });

  test('an FPS bar shows the rate, with min, avg and max marked', async () => {
    const p = makePanel();
    const m = fps(p);
    expect(q(m.element, 'summary').textContent).toBe('Performance');
    expect(timeOf(m.element, 'FPS')).toBe('–');
    // A loaded machine can start late; wait for the first windows rather than a fixed time.
    await expect.poll(() => timeOf(m.element, 'FPS'), { timeout: 5000 }).toMatch(/^\d+ fps$/);
    await wait(600);
    expect(Number.parseInt(timeOf(m.element, 'FPS'), 10)).toBeGreaterThan(0);
    const line = barOf(m.element, 'FPS');
    expect(line.title).toMatch(/^min \d+ · avg \d+ · max \d+$/);
    const [lo, avg, hi] = (line.title.match(/\d+/g) ?? []).map(Number);
    expect(lo).toBeLessThanOrEqual(avg as number);
    expect(avg).toBeLessThanOrEqual(hi as number);
    expect(line.querySelectorAll('.rg-bar b')).toHaveLength(3);
  });

  test('the graph spans the full row', () => {
    const p = makePanel();
    const m = fps(p);
    const canvas = q(m.element, 'canvas');
    expect(canvas.getBoundingClientRect().width).toBe(
      q(m.element, '.rg-fps').getBoundingClientRect().width,
    );
  });

  test('counts only tick() calls once the app calls tick()', async () => {
    const p = makePanel();
    const m = fps(p);
    m.tick();
    await wait(600);
    await frames(2);
    expect(timeOf(m.element, 'FPS')).toMatch(/^0 fps/);
  });

  test('shows no CPU or GPU bar until the app reports timings, and no legend', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(600);
    expect(barOf(m.element, 'CPU').hidden).toBe(true);
    expect(barOf(m.element, 'GPU').hidden).toBe(true);
    // No compute/render legend; the only note is a tapped bar's details, hidden until a tap.
    expect(m.element.textContent).not.toContain('compute');
    expect(q(m.element, 'small').hidden).toBe(true);
  });

  test('begin() and end() show the average CPU time per frame against the budget', async () => {
    const p = makePanel();
    const m = fps(p);
    const busy = (ms: number): void => {
      const until = performance.now() + ms;
      while (performance.now() < until);
    };
    await everyFrame(() => {
      m.begin();
      busy(1);
      m.end();
    });
    expect(barOf(m.element, 'CPU').hidden).toBe(false);
    expect(barOf(m.element, 'GPU').hidden).toBe(true);
    const ms = Number.parseFloat(timeOf(m.element, 'CPU'));
    expect(ms).toBeGreaterThanOrEqual(1);
    expect(timeOf(m.element, 'CPU')).toMatch(/ ms$/);
  });

  test('webglTimer.time() splits the GPU bar into compute and render, with the GPU-only rate', async () => {
    const gl = fakeGl({ compute: 2e6, render: 3e6 });
    const p = makePanel();
    const timer = webglTimer(gl as unknown as WebGL2RenderingContext);
    const m = fps(p, { gpu: timer });
    let ran = 0;
    await everyFrame(() => {
      timer.time('compute', () => {
        ran += 1;
        gl.next = 'compute';
      });
      timer.time('render', () => {
        ran += 1;
        gl.next = 'render';
        // A nested call runs, but isn't timed on its own.
        timer.time('render', () => {
          ran += 1;
        });
      });
    });
    expect(ran).toBeGreaterThan(0);
    const line = barOf(m.element, 'GPU');
    expect(line.hidden).toBe(false);
    expect(timeOf(m.element, 'GPU')).toBe('5.00 ms');
    expect(line.title).toBe('timer: compute 2.00 ms · render 3.00 ms');
    const [c, r] = [...line.querySelectorAll<HTMLElement>('i')].map((i) =>
      Number.parseFloat(i.style.width),
    );
    expect((c as number) / (r as number)).toBeCloseTo(2 / 3);
    m.dispose();
    expect(gl.live).toBe(0);
  });

  test('timestampWrites() times WebGPU passes, split into compute and render', async () => {
    const device = fakeDevice({ compute: 1e6, render: 2.5e6 });
    const p = makePanel();
    const timer = webgpuTimer(device as unknown as GPUDevice);
    const m = fps(p, { gpu: timer });
    await everyFrame(() => {
      // Two compute passes add up; render is one.
      device.pass(timer.timestampWrites('compute'), 'compute');
      device.pass(timer.timestampWrites('compute'), 'compute');
      device.pass(timer.timestampWrites('render'), 'render');
    });
    const line = barOf(m.element, 'GPU');
    expect(line.hidden).toBe(false);
    expect(timeOf(m.element, 'GPU')).toBe('4.50 ms');
    expect(line.title).toBe('timer: compute 2.00 ms · render 2.50 ms');
    m.dispose();
    expect(device.live).toBe(0);
  });

  test('timestampWrites() hands out at most 8 passes a frame, on a few reused query sets', async () => {
    const device = fakeDevice({ compute: 0, render: 1e6 });
    const p = makePanel();
    const timer = webgpuTimer(device as unknown as GPUDevice);
    const m = fps(p, { gpu: timer });
    const handed: (GPURenderPassTimestampWrites | undefined)[] = [];
    for (let i = 0; i < 10; i++) handed.push(timer.timestampWrites('render'));
    expect(handed.filter(Boolean)).toHaveLength(8);
    expect(handed.map((w) => w?.beginningOfPassWriteIndex)).toEqual([
      0,
      2,
      4,
      6,
      8,
      10,
      12,
      14,
      undefined,
      undefined,
    ]);
    // Passes that aren't written resolve to 0 and are skipped.
    await frames(2);
    await everyFrame(() => device.pass(timer.timestampWrites('render'), 'render'), 300);
    expect(device.live).toBeLessThanOrEqual(4 * 3);
    m.dispose();
    expect(device.live).toBe(0);
  });

  test('timestampWrites() is undefined without a device or its timestamp-query feature', async () => {
    const p = makePanel();
    const device = fakeDevice({ compute: 0, render: 1e6 }, []);
    const timer = webgpuTimer(device as unknown as GPUDevice);
    const none = fps(p, { gpu: timer });
    expect(webgpuTimer(undefined).timestampWrites('render')).toBeUndefined();
    expect(timer.timestampWrites('compute')).toBeUndefined();
    await frames(2);
    expect(device.submits).toBe(0);
    expect(barOf(none.element, 'GPU').hidden).toBe(true);
  });

  test('times passes on a real WebGPU device, where the browser has one', async (ctx) => {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter?.features.has('timestamp-query')) return ctx.skip();
    const device = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] });
    const module = device.createShaderModule({
      code: '@group(0) @binding(0) var<storage, read_write> v: array<f32>;\n@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) i: vec3u) { v[i.x] = sin(f32(i.x)); }',
    });
    const pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: 'main' },
    });
    const data = device.createBuffer({ size: 4 * 65536, usage: GPUBufferUsage.STORAGE });
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: data } }],
    });
    const target = device.createTexture({
      size: [64, 64],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const p = makePanel();
    const timer = webgpuTimer(device);
    const m = fps(p, { gpu: timer });
    await everyFrame(() => {
      const encoder = device.createCommandEncoder();
      const c = encoder.beginComputePass({ timestampWrites: timer.timestampWrites('compute') });
      c.setPipeline(pipeline);
      c.setBindGroup(0, group);
      c.dispatchWorkgroups(1024);
      c.end();
      encoder
        .beginRenderPass({
          colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }],
          timestampWrites: timer.timestampWrites('render'),
        })
        .end();
      device.queue.submit([encoder.finish()]);
    }, 1200);
    expect(barOf(m.element, 'GPU').hidden).toBe(false);
    expect(timeOf(m.element, 'GPU')).toMatch(/^\d+\.\d\d ms$/);
    expect(barOf(m.element, 'GPU').title).toMatch(/^timer: compute [\d.]+ ms · render [\d.]+ ms$/);
    m.dispose();
    device.destroy();
  });

  test('report() adds GPU time measured elsewhere, split into compute and render', async () => {
    const p = makePanel();
    const m = fps(p);
    await everyFrame(() => {
      // Two reports of a phase in one frame add up.
      m.report('compute', 0.5);
      m.report('compute', 0.5);
      m.report('render', 2);
    });
    const line = barOf(m.element, 'GPU');
    expect(line.hidden).toBe(false);
    expect(timeOf(m.element, 'GPU')).toBe('3.00 ms');
    expect(line.title).toBe('timer: compute 1.00 ms · render 2.00 ms');
    m.dispose();
    m.report('render', 1);
  });

  test('with a wasm memory, the MEM bar adds it to the JavaScript heap', async () => {
    const memory = new WebAssembly.Memory({ initial: 160 }); // 10 MB
    const p = makePanel();
    const m = fps(p, { memory });
    await wait(700);
    await frames(2);
    const line = barOf(m.element, 'MEM');
    expect(line.hidden).toBe(false);
    const [wasm, heap] = [...line.querySelectorAll<HTMLElement>('i')].map((i) =>
      Number.parseFloat(i.style.width),
    );
    expect(wasm).toBeGreaterThan(0);
    if ('memory' in performance) {
      expect(line.title).toMatch(
        /^JS heap: \d+ MB used of \d+ MB reserved, limit \d+ MB · wasm: 10 MB$/,
      );
      expect(Number.parseInt(timeOf(m.element, 'MEM'), 10)).toBeGreaterThanOrEqual(10);
      expect(heap).toBeGreaterThan(0);
    } else {
      // Only the wasm memory is known: it fills the bar.
      expect(line.title).toBe('wasm: 10 MB');
      expect(timeOf(m.element, 'MEM')).toBe('10 MB');
      expect(wasm).toBe(100);
    }
    // Growing it shows at the next window.
    memory.grow(160);
    await wait(700);
    await frames(2);
    expect(line.title).toMatch(/wasm: 20 MB$/);
    m.dispose();
  });

  test('the rate is marked when a frame was dropped', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(1200);
    // Block the page for longer than a frame, so the display drops at least one.
    const until = performance.now() + 100;
    while (performance.now() < until);
    let marked = false;
    for (let i = 0; i < 60 && !marked; i++) {
      await nextFrame();
      marked = !!barOf(m.element, 'FPS').querySelector('output.rg-over');
    }
    expect(marked).toBe(true);
  });

  test('target sets the budget for an app that aims under the display rate', async () => {
    const p = makePanel();
    // 20 ms of GPU work a frame: too much for 60 a second, well within 30.
    const make = (target?: () => number | undefined) => {
      const gl = fakeGl({ compute: 0, render: 20e6 });
      const timer = webglTimer(gl as unknown as WebGL2RenderingContext);
      const m = fps(folder(p, `f${Math.random()}`), { gpu: timer, target });
      return { m, draw: () => timer.time('render', () => {}) };
    };
    let aim: number | undefined = 30;
    const plain = make();
    const fixed = make(() => 30);
    const live = make(() => aim);
    const above = make(() => 1000);
    const all = [plain, fixed, live, above];
    // Drawn every other refresh, as an app that aims for half the display's rate does.
    let n = 0;
    const draw = (): void => {
      n += 1;
      if (n % 2) return;
      for (const { m, draw } of all) {
        m.tick();
        draw();
      }
    };
    const over = ({ m }: { m: { element: Element } }): boolean =>
      !!barOf(m.element, 'GPU').querySelector('output.rg-over');
    const full = ({ m }: { m: { element: Element } }): number =>
      Number.parseFloat(q(barOf(m.element, 'FPS'), 'i').style.width);
    await everyFrame(draw, 1300);
    expect(all.map(over)).toEqual([true, false, false, true]);
    expect(full(plain)).toBeLessThan(75);
    expect(full(fixed)).toBeGreaterThan(75);
    // The function is asked again as it runs; undefined is the display's rate.
    aim = undefined;
    await everyFrame(draw, 1300);
    expect(over(live)).toBe(true);
  });

  test('GPU time is capped by the time between frames, and marked when frames come late', async () => {
    // The timer reports 50 ms a frame, more than the frames take.
    const gl = fakeGl({ compute: 0, render: 50e6 });
    const p = makePanel();
    const timer = webglTimer(gl as unknown as WebGL2RenderingContext);
    const m = fps(p, { gpu: timer });
    // Every other frame blocks the page for 40 ms, so frames come late but some on time.
    let odd = false;
    await everyFrame(() => {
      odd = !odd;
      if (odd) {
        const until = performance.now() + 40;
        while (performance.now() < until);
      }
      timer.time('render', () => {});
    }, 1200);
    const shown = Number.parseFloat(timeOf(m.element, 'GPU'));
    expect(shown).toBeLessThan(50);
    expect(barOf(m.element, 'GPU').querySelector('output')?.classList.contains('rg-over')).toBe(
      true,
    );
    expect(barOf(m.element, 'GPU').title).toBe('timer: compute 0.00 ms · render 50.00 ms');
    // The graph goes above the budget line, there in the warning color.
    const canvas = q<HTMLCanvasElement>(m.element, 'canvas');
    const { data } = canvas
      .getContext('2d')
      ?.getImageData(0, 0, canvas.width, canvas.height / 2) ?? {
      data: [],
    };
    let warm = false;
    for (let i = 0; i < data.length && !warm; i += 4) {
      warm =
        (data[i] as number) > 200 && (data[i + 1] as number) < 140 && (data[i + 3] as number) > 0;
    }
    expect(warm).toBe(true);
  });

  test('a MEM bar shows the JavaScript heap where the browser tells it', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(700);
    await frames(2);
    const line = barOf(m.element, 'MEM');
    if ('memory' in performance) {
      expect(line.hidden).toBe(false);
      expect(timeOf(m.element, 'MEM')).toMatch(/^\d+ MB$/);
      expect(line.title).toMatch(/^JS heap: \d+ MB used of \d+ MB reserved, limit \d+ MB$/);
    } else {
      expect(line.hidden).toBe(true);
    }
  });

  test('an app slower than the display is still marked, not taken as the display rate', async () => {
    const p = makePanel();
    const m = fps(p);
    await wait(1200);
    // Every frame now takes longer than a refresh, so none comes on time. Long enough that a
    // display rate taken from these frames alone would have dropped to the app's.
    await everyFrame(() => {
      const until = performance.now() + 30;
      while (performance.now() < until);
    }, 3000);
    expect(barOf(m.element, 'FPS').querySelector('output.rg-over')).not.toBeNull();
  });

  test('CPU time adds up every begin()/end() pair in a frame', async () => {
    const p = makePanel();
    const m = fps(p);
    const busy = (ms: number): void => {
      const until = performance.now() + ms;
      while (performance.now() < until);
    };
    await everyFrame(() => {
      for (let i = 0; i < 2; i++) {
        m.begin();
        busy(1);
        m.end();
      }
    });
    expect(Number.parseFloat(timeOf(m.element, 'CPU'))).toBeGreaterThanOrEqual(2);
  });

  test('a bar is hidden once its timings stop coming', async () => {
    const p = makePanel();
    const m = fps(p);
    await everyFrame(() => {
      m.begin();
      m.end();
    });
    expect(barOf(m.element, 'CPU').hidden).toBe(false);
    await wait(1200);
    await frames(2);
    expect(barOf(m.element, 'CPU').hidden).toBe(true);
  });

  test('reads the disjoint flag only once a GPU answer is ready', async () => {
    const gl = fakeGl({ compute: 0, render: 1e6 });
    let reads = 0;
    gl.getParameter = () => {
      reads += 1;
      return false;
    };
    const answer = gl.getQueryParameter;
    let ready = false;
    gl.getQueryParameter = (query, name) =>
      name === gl.QUERY_RESULT_AVAILABLE && !ready ? false : answer(query, name);
    const p = makePanel();
    const timer = webglTimer(gl as unknown as WebGL2RenderingContext);
    const m = fps(p, { gpu: timer });
    timer.time('render', () => {});
    await frames(3);
    expect(reads).toBe(0);
    ready = true;
    await frames(2);
    expect(reads).toBe(1);
    m.dispose();
  });

  test('timing every frame writes hidden only when it changes', async () => {
    const p = makePanel();
    const m = fps(p);
    m.begin();
    m.end();
    const writes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => writes.push(...records));
    observer.observe(m.element, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    await everyFrame(() => {
      m.begin();
      m.end();
    }, 300);
    observer.disconnect();
    expect(writes).toHaveLength(0);
    m.dispose();
  });

  test('webglTimer.time() only runs the work without a context or the timer extension', () => {
    const p = makePanel();
    const timer = webglTimer(fakeGl(null) as unknown as WebGL2RenderingContext);
    const none = fps(p, { gpu: timer });
    let ran = 0;
    webglTimer(null).time('render', () => ran++);
    timer.time('compute', () => ran++);
    expect(ran).toBe(2);
    expect(barOf(none.element, 'GPU').hidden).toBe(true);
  });

  test('a disposed monitor disposes its timer, which then only runs the work', () => {
    const p = makePanel();
    const gl = fakeGl({ compute: 0, render: 1e6 });
    const device = fakeDevice({ compute: 0, render: 1e6 });
    const web = webglTimer(gl as unknown as WebGL2RenderingContext);
    const gpu = webgpuTimer(device as unknown as GPUDevice);
    const monitors = [fps(p, { gpu: web }), fps(p, { gpu })];
    web.time('render', () => {});
    expect(gpu.timestampWrites('render')).toBeDefined();
    for (const m of monitors) m.dispose();
    let ran = 0;
    web.time('render', () => ran++);
    expect(ran).toBe(1);
    expect(gpu.timestampWrites('render')).toBeUndefined();
    expect(gl.live).toBe(0);
    expect(device.live).toBe(0);
  });

  test('dispose removes the section, and disposing the parent disposes it', () => {
    const p = makePanel();
    const f = folder(p, 'Stats');
    const m = fps(f);
    const n = fps(p);
    expect(m.element.isConnected).toBe(true);
    f.dispose();
    expect(m.element.isConnected).toBe(false);
    n.dispose();
    expect(n.element.isConnected).toBe(false);
    expect(() => n.dispose()).not.toThrow();
  });
});
