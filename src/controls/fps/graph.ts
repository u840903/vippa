/** Points the graph holds. */
export const SAMPLES = 60;

// No dash, for the lines after the dashed budget line.
const SOLID: number[] = [];

export interface Graph {
  /** Reads the colors and size to draw with. Until the first call, nothing is drawn. */
  measure(): void;
  /**
   * Drawn while open, so the graph scrolls smoothly: the finished windows (`points`) move left
   * as the current one fills (`progress`, 0–1), and the newest point follows the current window
   * (`latest`). A frame that wouldn't move it a whole device pixel, the usual case at high
   * refresh rates, draws nothing.
   */
  draw(points: readonly number[], progress: number, budget: number, latest: () => number): void;
  dispose(): void;
}

/** The Performance section's graph, drawn on `canvas`. */
export function createGraph(canvas: HTMLCanvasElement): Graph {
  let ctx: CanvasRenderingContext2D | null = null;
  let color = '';
  let warn = '';
  let dash = SOLID;
  // The canvas's size in CSS pixels, kept by a ResizeObserver so no measure forces a layout, and
  // in device pixels, worked out at each measure.
  let box: DOMRectReadOnly = new DOMRect();
  const resize = new ResizeObserver(([e]) => {
    box = (e as ResizeObserverEntry).contentRect;
  });
  resize.observe(canvas);
  let width = 0;
  let height = 0;
  // The graph's fill and stroke, made after each measure (when the colors or size may change), and
  // the scroll offset last drawn, in device pixels: -1 when the next frame must draw.
  let paint: CanvasGradient | string = '';
  let drawn = -1;
  return {
    measure() {
      const scale = devicePixelRatio || 1;
      width = Math.round(box.width * scale);
      height = Math.round(box.height * scale);
      dash = [3 * scale, 3 * scale];
      const style = getComputedStyle(canvas);
      color = style.color;
      warn = style.getPropertyValue('--vippa-warn') || '#ff6b5e';
      paint = '';
      drawn = -1;
    },
    draw(points, progress, budget, latest) {
      ctx ??= canvas.getContext('2d');
      // A closed parent folder leaves the canvas without size: nothing to draw.
      if (!ctx || !width || !color) return;
      const step = width / (SAMPLES - 1);
      const offset = Math.round(progress * step);
      if (offset === drawn) return;
      drawn = offset;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const scale = devicePixelRatio || 1;
      const n = points.length;
      // Point i of the finished windows; the current window's point is at the right edge.
      const x = (i: number): number => width - (n - 1 - i + progress) * step;
      // Twice the budget fills the graph, so the budget line sits in the middle.
      const y = (v: number): number => height - Math.min(v / (budget * 2), 1) * (height - scale);
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = color;
      ctx.lineWidth = scale;
      ctx.globalAlpha = 0.5;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      ctx.setLineDash(SOLID);
      ctx.globalAlpha = 1;
      if (!n) return;
      if (!paint) {
        // The usual color below the budget line, the warning color above.
        paint = ctx.createLinearGradient(0, 0, 0, height);
        paint.addColorStop(0.5, warn);
        paint.addColorStop(0.5, color);
      }
      ctx.strokeStyle = ctx.fillStyle = paint;
      ctx.beginPath();
      for (let i = 0; i < n; i++) ctx.lineTo(x(i), y(points[i] as number));
      ctx.lineTo(width, y(latest() || (points[n - 1] as number)));
      ctx.lineWidth = 1.5 * scale;
      ctx.stroke();
      ctx.lineTo(width, height);
      ctx.lineTo(x(0), height);
      ctx.globalAlpha = 0.18;
      ctx.fill();
      ctx.globalAlpha = 1;
    },
    dispose: () => resize.disconnect(),
  };
}
