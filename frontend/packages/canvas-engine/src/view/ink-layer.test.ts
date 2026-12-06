import { describe, expect, it } from 'vitest';
import { stroke, testGeometry, uid } from '../test-support/fixtures';
import type { ToolPreview } from '../tools/tool';
import { INK_WARM_FRAMES, InkLayer, inkTransform, type InkContext } from './ink-layer';
import { PixiRenderer } from './pixi-renderer';

function fakeContext(desynchronized = true) {
  const calls: string[] = [];
  const ctx: InkContext = {
    globalAlpha: 1,
    fillStyle: '#000000',
    setTransform: (...args: unknown[]) => calls.push(`T ${args.join(',')}`),
    clearRect: () => calls.push('clear'),
    beginPath: () => calls.push('begin'),
    moveTo: (x: number, y: number) => calls.push(`M ${String(x)},${String(y)}`),
    lineTo: (x: number, y: number) => calls.push(`L ${String(x)},${String(y)}`),
    closePath: () => calls.push('close'),
    fill: () => calls.push('fill'),
    fillRect: (...args: unknown[]) => calls.push(`R ${args.join(',')}`),
    getContextAttributes: () => ({ desynchronized }) as CanvasRenderingContext2DSettings,
  } as InkContext;
  return { ctx, calls };
}

describe('InkLayer (live ink on a low-latency 2D canvas)', () => {
  it('maps world to backing pixels through the viewport and resolution', () => {
    expect(inkTransform({ x: 100, y: 50, zoom: 2 }, 1.25)).toEqual([2.5, 0, 0, 2.5, -250, -125]);
  });

  it('draws the outline as one filled path, then clears it on the next draw', () => {
    const { ctx, calls } = fakeContext();
    const layer = new InkLayer(document.createElement('canvas'), ctx);
    layer.resize({ width: 200, height: 100, resolution: 1.5, dpr: 1.5 });
    expect(layer.canvas.width).toBe(300);
    expect(layer.canvas.style.width).toBe('200px');
    calls.length = 0;

    layer.draw(
      [0, 0, 10, 0, 10, 10],
      { color: '#C0392B', opacity: 0.4 },
      { x: 0, y: 0, zoom: 1 },
      1.5,
    );
    expect(calls).toEqual([
      'T 1,0,0,1,0,0',
      'clear', // the warm-up pixel
      'T 1.5,0,0,1.5,0,0',
      'begin',
      'M 0,0',
      'L 10,0',
      'L 10,10',
      'close',
      'fill',
    ]);
    expect(ctx.globalAlpha).toBe(0.4);
    expect(ctx.fillStyle).toBe('#C0392B');

    calls.length = 0;
    layer.draw(null, { color: '#000000', opacity: 1 }, { x: 0, y: 0, zoom: 1 }, 1.5);
    expect(calls).toEqual(['T 1,0,0,1,0,0', 'clear']);
    calls.length = 0;
    layer.draw(null, { color: '#000000', opacity: 1 }, { x: 0, y: 0, zoom: 1 }, 1.5);
    expect(calls).toEqual([]); // nothing drawn, nothing to clear
  });

  it('warms up for INK_WARM_FRAMES consecutive frames after resize, alternating the pixel', () => {
    const { ctx, calls } = fakeContext();
    const layer = new InkLayer(document.createElement('canvas'), ctx);
    expect(layer.warming).toBe(false);
    layer.resize({ width: 200, height: 100, resolution: 1, dpr: 1 });
    // The first update happens in resize; the renderer drives the rest, one per frame.
    expect(calls).toEqual(['T 1,0,0,1,0,0', 'clear', 'R 0,0,1,1']);
    const styles = [ctx.fillStyle];
    while (layer.warming) {
      layer.warmStep();
      styles.push(ctx.fillStyle);
    }
    expect(styles).toHaveLength(INK_WARM_FRAMES);
    expect(new Set(styles)).toEqual(new Set(['rgba(0, 0, 0, 0.004)', 'rgba(0, 0, 0, 0.008)']));
    expect(styles[0]).not.toBe(styles[1]); // the content changes every frame
    expect(layer.warmedUp).toBe(true);

    // Clearing with no ink keeps the pixel; extra steps do nothing.
    calls.length = 0;
    layer.draw(null, { color: '#000000', opacity: 1 }, { x: 0, y: 0, zoom: 1 }, 1);
    layer.warmStep();
    expect(calls).toEqual([]);
  });

  it('ends the warm-up when real ink is drawn, and restarts it on resize', () => {
    const { ctx } = fakeContext();
    const layer = new InkLayer(document.createElement('canvas'), ctx);
    layer.resize({ width: 200, height: 100, resolution: 1, dpr: 1 });
    layer.warmStep();
    expect(layer.warming).toBe(true);
    layer.draw([0, 0, 1, 0, 1, 1], { color: '#000000', opacity: 1 }, { x: 0, y: 0, zoom: 1 }, 1);
    expect(layer.warming).toBe(false);
    expect(layer.warmedUp).toBe(false);
    layer.resize({ width: 300, height: 100, resolution: 1, dpr: 1 });
    expect(layer.warming).toBe(true);
  });

  it('reports whether the browser granted the desynchronized context', () => {
    expect(
      new InkLayer(document.createElement('canvas'), fakeContext(true).ctx).desynchronized,
    ).toBe(true);
    expect(
      new InkLayer(document.createElement('canvas'), fakeContext(false).ctx).desynchronized,
    ).toBe(false);
  });
});

describe('PixiRenderer live-ink routing', () => {
  interface Flags {
    ink: InkLayer | null;
    inkDirty: boolean;
    overlayDirty: boolean;
  }
  const preview = (): ToolPreview => ({ kind: 'stroke', element: stroke(uid('live')) });

  it('redraws only the ink layer while a stroke is in progress', () => {
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
    });
    const flags = renderer as unknown as Flags;
    flags.ink = new InkLayer(document.createElement('canvas'), fakeContext().ctx);

    renderer.setPreview(preview());
    flags.overlayDirty = false;
    flags.inkDirty = false;
    renderer.setPreview(preview());
    expect(flags.inkDirty).toBe(true);
    expect(flags.overlayDirty).toBe(false);

    renderer.setPreview(null);
    expect(flags.inkDirty).toBe(true);
    expect(renderer.inkLayerInfo()).toEqual({ layer: '2d', desynchronized: true });
  });

  it('falls back to the WebGL overlay when no 2D context is available', () => {
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
    });
    const flags = renderer as unknown as Flags;
    flags.overlayDirty = false;
    renderer.setPreview(preview());
    renderer.setPreview(preview());
    expect(flags.overlayDirty).toBe(true);
    expect(renderer.inkLayerInfo().layer).toBe('webgl');
  });
});
