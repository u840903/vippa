import type { GpuPhase, GpuTimer } from './types.js';

// Queries the GPU hasn't answered yet; past this many, the oldest are dropped.
const MAX_PENDING = 64;

interface Pending {
  query: WebGLQuery;
  phase: GpuPhase;
  frame: number;
}

export interface WebglTimer extends GpuTimer {
  /**
   * Runs `draw` and times the GPU work it issues, as `compute` or `render`. Several calls for one
   * phase in a frame add up; a nested call is timed by its outer call.
   */
  time(phase: GpuPhase, draw: () => void): void;
}

/**
 * Times WebGL2 work for `fps(p, { gpu })`, with the EXT_disjoint_timer_query_webgl2 extension.
 * Without the extension, or without `gl`, `time()` only runs the work.
 */
export function webglTimer(gl: WebGL2RenderingContext | null | undefined): WebglTimer {
  const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2') as {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null;
  if (!gl || !ext) return { time: (_phase, draw) => draw(), poll() {}, dispose() {} };
  const pending: Pending[] = [];
  const spare: WebGLQuery[] = [];
  let timing = false;
  let disposed = false;
  let frame = 0;
  return {
    time(phase, draw) {
      // Only one timer query can run at a time, so a nested call is timed by its outer call.
      const query = timing || disposed ? null : (spare.pop() ?? gl.createQuery());
      if (!query) return draw();
      timing = true;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      try {
        draw();
      } finally {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        timing = false;
      }
      pending.push({ query, phase, frame });
      while (pending.length > MAX_PENDING) gl.deleteQuery((pending.shift() as Pending).query);
    },
    /**
     * Reads the answers the GPU has ready, oldest first; they arrive in the order asked. Most
     * frames have none, so the oldest's availability is asked before anything else.
     */
    poll(add) {
      frame += 1;
      let disjoint: unknown;
      while (pending.length) {
        const p = pending[0] as Pending;
        if (!gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)) break;
        // A disjoint event (power state change, context switch) makes the timings meaningless.
        disjoint ??= gl.getParameter(ext.GPU_DISJOINT_EXT);
        pending.shift();
        if (!disjoint) add(p.phase, gl.getQueryParameter(p.query, gl.QUERY_RESULT) / 1e6, p.frame);
        spare.push(p.query);
      }
    },
    dispose() {
      disposed = true;
      for (const q of [...spare, ...pending.map((p) => p.query)]) gl.deleteQuery(q);
      spare.length = pending.length = 0;
    },
  };
}
