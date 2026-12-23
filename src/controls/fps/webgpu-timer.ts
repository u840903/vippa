import type { GpuPhase, GpuTimer } from './types.js';

// The passes timed in one frame, and the frames read back at once. Past either, passes aren't
// timed until a batch comes back.
const PASSES = 8;
const BATCHES = 4;

// One frame's timestamp queries, two per pass, and the buffers they're read through.
interface Batch {
  set: GPUQuerySet;
  resolve: GPUBuffer;
  read: GPUBuffer;
  passes: { phase: GpuPhase; frame: number }[];
}

export interface WebgpuTimer extends GpuTimer {
  /**
   * The `timestampWrites` for one compute or render pass, timing it as `compute` (simulation
   * passes) or `render` (drawing). Past 8 passes in a frame it returns `undefined`, which times
   * nothing. Submit the pass in the same animation frame. Passes of a phase add up.
   */
  timestampWrites(phase: GpuPhase): GPURenderPassTimestampWrites | undefined;
}

/**
 * Times WebGPU passes for `fps(p, { gpu })`. The device must be created with the `timestamp-query`
 * feature; without it, or without a device, nothing is timed.
 */
export function webgpuTimer(device: GPUDevice | null | undefined): WebgpuTimer {
  if (!device?.features.has('timestamp-query')) {
    return { timestampWrites: () => undefined, poll() {}, dispose() {} };
  }
  const batches: Batch[] = [];
  const free: Batch[] = [];
  let batch: Batch | undefined;
  let disposed = false;
  let frame = 0;
  const buffer = (usage: number): GPUBuffer => device.createBuffer({ size: PASSES * 16, usage });
  return {
    timestampWrites(phase) {
      if (disposed) return;
      if (!batch && !free.length && batches.length < BATCHES) {
        const b: Batch = {
          set: device.createQuerySet({ type: 'timestamp', count: PASSES * 2 }),
          // QUERY_RESOLVE | COPY_SRC, then MAP_READ | COPY_DST, as numbers since browsers
          // without WebGPU don't define them.
          resolve: buffer(0x204),
          read: buffer(0x9),
          passes: [],
        };
        batches.push(b);
        free.push(b);
      }
      batch ??= free.pop();
      if (!batch || batch.passes.length >= PASSES) return;
      const i = batch.passes.length * 2;
      batch.passes.push({ phase, frame });
      return { querySet: batch.set, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 };
    },
    /**
     * Resolves the queries handed out since the last call and reads them back. The app submitted
     * its passes earlier in this animation frame or the one before, and the queue runs in order.
     * Queries a pass didn't write resolve to 0 and are skipped.
     */
    poll(add) {
      frame += 1;
      const b = batch;
      if (!b) return;
      batch = undefined;
      const size = b.passes.length * 16;
      const encoder = device.createCommandEncoder();
      encoder.resolveQuerySet(b.set, 0, b.passes.length * 2, b.resolve, 0);
      encoder.copyBufferToBuffer(b.resolve, 0, b.read, 0, size);
      device.queue.submit([encoder.finish()]);
      // 1 is GPUMapMode.READ.
      b.read.mapAsync(1, 0, size).then(
        () => {
          if (disposed) return;
          const t = new BigInt64Array(b.read.getMappedRange(0, size));
          for (const [i, p] of b.passes.entries()) {
            const from = t[i * 2] as bigint;
            const to = t[i * 2 + 1] as bigint;
            if (from && to >= from) add(p.phase, Number(to - from) / 1e6, p.frame);
          }
          b.read.unmap();
          b.passes.length = 0;
          free.push(b);
        },
        // Disposed, or the device was lost: the batch isn't used again.
        () => {},
      );
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const b of batches) {
        b.set.destroy();
        b.resolve.destroy();
        b.read.destroy();
      }
    },
  };
}
