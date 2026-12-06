import type { Viewport } from '../viewport/viewport';
import type { RenderSize } from './renderer';

/** The parts of `CanvasRenderingContext2D` the ink layer uses (a fake one in tests). */
export type InkContext = Pick<
  CanvasRenderingContext2D,
  | 'setTransform'
  | 'clearRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'closePath'
  | 'fill'
  | 'fillRect'
  | 'globalAlpha'
  | 'fillStyle'
> & { getContextAttributes?: () => CanvasRenderingContext2DSettings };

/** World → backing-pixel transform for `setTransform(a, b, c, d, e, f)`. */
export function inkTransform(
  vp: Viewport,
  resolution: number,
): [number, number, number, number, number, number] {
  const s = vp.zoom * resolution;
  return [s, 0, 0, s, -vp.x * s, -vp.y * s];
}

/**
 * Live ink on its own Canvas 2D layer (ADR-004 condition 1; A2-T2 review). The context asks for
 * `desynchronized: true`, a low-latency hint that lets the browser present the canvas without
 * waiting for the WebGL compositor, where supported. Only the stroke being drawn lives here.
 * Canvas 2D fills one path with the non-zero rule, so a self-overlapping outline (a
 * highlighter's end cap) is not blended twice. Committed strokes are drawn by the scene.
 *
 * Warm-up (A2-T2 fix, renderer-spike §6.11): once this canvas updates on consecutive frames, the
 * browser reconfigures compositing for it. On Windows, Chrome then rebuilds the window's root
 * surface as a DirectComposition surface, which blocked the GPU process for 57–163 ms at the start
 * of the first stroke. A single static update does not trigger it. After every resize the layer
 * therefore updates one top-left pixel for {@link INK_WARM_FRAMES} consecutive frames, alternating
 * alpha 1/255 and 2/255 (imperceptible), so the switch happens while the board loads. The renderer
 * drives the frames; real ink ends the warm-up and clears the pixel.
 */
/** Consecutive frames of warm-up updates after a resize (3 sufficed on D1; margin included). */
export const INK_WARM_FRAMES = 8;

export class InkLayer {
  private width = 1;
  private height = 1;
  /** Real ink is on the canvas. */
  private drawn = false;
  /** Only the warm-up pixel is on the canvas. */
  private warm = false;
  private warmFramesLeft = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly ctx: InkContext,
  ) {}

  /** Creates the layer, or null when the browser provides no 2D context. */
  static create(doc: Document): InkLayer | null {
    const canvas = doc.createElement('canvas');
    const ctx = canvas.getContext('2d', { desynchronized: true, alpha: true });
    return ctx ? new InkLayer(canvas, ctx) : null;
  }

  /** Whether the browser granted the low-latency (desynchronized) context. */
  get desynchronized(): boolean {
    return this.ctx.getContextAttributes?.().desynchronized ?? false;
  }

  resize(size: RenderSize): void {
    this.width = Math.max(1, Math.round(size.width * size.resolution));
    this.height = Math.max(1, Math.round(size.height * size.resolution));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.style.width = `${String(size.width)}px`;
    this.canvas.style.height = `${String(size.height)}px`;
    this.drawn = false; // resizing clears the canvas
    this.warmFramesLeft = INK_WARM_FRAMES;
    this.warmStep();
  }

  /** Whether the warm-up pixel is currently shown (test and benchmark hook). */
  get warmedUp(): boolean {
    return this.warm;
  }

  /** Whether warm-up frames remain; the renderer then asks for another frame. */
  get warming(): boolean {
    return this.warmFramesLeft > 0;
  }

  /** One warm-up update: redraws the pixel with the other alpha. Call once per frame. */
  warmStep(): void {
    if (this.warmFramesLeft <= 0) return;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, 1, 1);
    ctx.globalAlpha = 1;
    // 1/255 and 2/255: one and two steps above transparent.
    ctx.fillStyle = this.warmFramesLeft % 2 ? 'rgba(0, 0, 0, 0.004)' : 'rgba(0, 0, 0, 0.008)';
    ctx.fillRect(0, 0, 1, 1);
    this.warm = true;
    this.warmFramesLeft--;
  }

  /** Clears the previous ink and draws `outline` (flat world-space polygon), if any. */
  draw(
    outline: readonly number[] | null,
    style: { color: string; opacity: number },
    vp: Viewport,
    resolution: number,
  ): void {
    const ctx = this.ctx;
    const hasInk = outline !== null && outline.length >= 6;
    // The warm-up pixel stays until real ink replaces it, so it is presented at least once.
    if (this.drawn || (this.warm && hasInk)) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      this.drawn = false;
      this.warm = false;
      this.warmFramesLeft = 0;
    }
    if (!hasInk) return;
    ctx.setTransform(...inkTransform(vp, resolution));
    ctx.globalAlpha = style.opacity;
    ctx.fillStyle = style.color;
    ctx.beginPath();
    ctx.moveTo(outline[0] ?? 0, outline[1] ?? 0);
    for (let i = 2; i + 1 < outline.length; i += 2) {
      ctx.lineTo(outline[i] ?? 0, outline[i + 1] ?? 0);
    }
    ctx.closePath();
    ctx.fill();
    this.drawn = true;
  }
}
