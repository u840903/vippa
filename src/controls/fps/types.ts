/** The two kinds of GPU work a frame's GPU time is split into. */
export type GpuPhase = 'compute' | 'render';

/** Adds measured GPU time, in ms, to the frame it was issued in. */
export type AddTime = (phase: GpuPhase, ms: number, frame: number) => void;

/**
 * Times a frame's GPU work for `fps(p, { gpu })`: one from `webgpuTimer` or `webglTimer`. Its
 * answers come back frames later. The monitor that takes it polls and disposes it.
 */
export interface GpuTimer {
  /** Starts a new frame, and adds the answers that are ready. */
  poll(add: AddTime): void;
  dispose(): void;
}
