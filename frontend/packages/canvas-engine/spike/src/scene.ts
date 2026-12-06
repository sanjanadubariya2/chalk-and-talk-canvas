// THROWAWAY spike code (A2-T1). Deterministic synthetic board shared by both renderers.
import { getStroke } from 'perfect-freehand';

export interface StrokeData {
  /** Outline polygon, flat [x0,y0,x1,y1,...] in world units. */
  outline: number[];
  color: number;
  css: string;
}

export interface TextureData {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** mulberry32 */
export function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTE = [0x1e1e1e, 0xd62828, 0x1d4ed8, 0x15803d, 0x7c3aed, 0xea580c];

/** World area the board occupies. The camera path stays over it so everything is a candidate for drawing. */
export const WORLD = { width: 6000, height: 4000 };

export function freehandOutline(points: number[][], size: number): number[] {
  const outline = getStroke(points, { size, thinning: 0.6, smoothing: 0.5, streamline: 0.5, simulatePressure: false });
  return outline.flat();
}

/** Handwriting-like strokes: random walks of 20–60 points, size 2–8. */
export function makeStrokes(count: number, seed = 7): StrokeData[] {
  const r = rng(seed);
  const out: StrokeData[] = [];
  for (let i = 0; i < count; i++) {
    let x = r() * WORLD.width;
    let y = r() * WORLD.height;
    let angle = r() * Math.PI * 2;
    const n = 20 + Math.floor(r() * 40);
    const pts: number[][] = [];
    for (let j = 0; j < n; j++) {
      angle += (r() - 0.5) * 0.9;
      x += Math.cos(angle) * 4;
      y += Math.sin(angle) * 4;
      pts.push([x, y, 0.3 + r() * 0.6]);
    }
    const color = req(PALETTE[i % PALETTE.length], 'colour');
    out.push({ outline: freehandOutline(pts, 2 + r() * 6), color, css: `#${color.toString(16).padStart(6, '0')}` });
  }
  return out;
}

/** PDF-page-sized raster textures (2000×2800) with text and lines, laid out in a grid. */
export function makeTextures(count: number): TextureData[] {
  const out: TextureData[] = [];
  const cols = 5;
  for (let i = 0; i < count; i++) {
    const c = document.createElement('canvas');
    c.width = 2000;
    c.height = 2800;
    const g = req(c.getContext('2d'), '2d context');
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, 2000, 2800);
    g.fillStyle = '#111111';
    g.font = 'bold 96px serif';
    g.fillText(`Page ${i + 1}`, 120, 220);
    g.font = '40px serif';
    for (let l = 0; l < 50; l++) g.fillText(`Line ${l + 1}: the quick brown fox jumps over the lazy dog 0123456789`, 120, 340 + l * 48);
    g.strokeStyle = '#2563EB';
    g.lineWidth = 6;
    g.strokeRect(60, 60, 1880, 2680);
    // Displayed at 1/4 scale in world units (500×700), so zooming in up to 4× stays sharp.
    out.push({ canvas: c, x: (i % cols) * 560 + 200, y: Math.floor(i / cols) * 760 + 200, width: 500, height: 700 });
  }
  return out;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

/** Continuous pan + zoom: zoom oscillates 0.25..2 (log scale) while the centre orbits the board. */
export function cameraAt(t: number, view: { width: number; height: number }): Camera {
  const zoom = Math.exp(Math.log(0.25) + ((Math.sin(t * 0.9) + 1) / 2) * (Math.log(2) - Math.log(0.25)));
  const cx = WORLD.width / 2 + Math.cos(t * 0.5) * WORLD.width * 0.3;
  const cy = WORLD.height / 2 + Math.sin(t * 0.7) * WORLD.height * 0.3;
  return { x: cx - view.width / 2 / zoom, y: cy - view.height / 2 / zoom, zoom };
}

export const SAMPLE_TEXT = 'Fractions: ½ + ¼ = ¾ — Chalk and Talk Ag Wq 0123';

/** Spike-local checked access (the workspace lint forbids non-null assertions). */
export function req<T>(value: T | null | undefined, what = 'value'): T {
  if (value === undefined || value === null) throw new Error(`spike: missing ${what}`);
  return value;
}

/**
 * Frame pacing for comparable runs across displays (`&hz=60`). One rAF loop releases queued
 * callbacks at most `hz` times per second. `hz` = 0 means the native display rate. Runs with
 * pacing are EMULATED frame rates and are labelled as such.
 */
export function createPacer(hz: number): (cb: (t: number) => void) => void {
  const queue: ((t: number) => void)[] = [];
  let last = -Infinity;
  let running = false;
  const period = hz > 0 ? 1000 / hz : 0;
  const tick = (t: number) => {
    if (t - last >= period - 1) {
      last = t;
      const due = queue.splice(0);
      for (const cb of due) cb(t);
    }
    if (queue.length > 0) requestAnimationFrame(tick);
    else running = false;
  };
  return (cb) => {
    queue.push(cb);
    if (!running) {
      running = true;
      requestAnimationFrame(tick);
    }
  };
}
