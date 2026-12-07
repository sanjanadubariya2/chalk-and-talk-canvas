import type { Container } from 'pixi.js';
import { AlphaFilter, type Rectangle } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import type { GroupElement } from '../../model/types';
import { docWith, makeEngine, PAGE_ID, rect, testGeometry, uid } from '../../test-support/fixtures';
import { PenTool } from '../../tools/pen-tool';
import { CanvasController, type ControllerEnv } from '../canvas-controller';
import {
  exportPixelRatio,
  MAX_EXPORT_PIXELS,
  MAX_EXPORT_SIDE,
  PixiRenderer,
} from '../pixi-renderer';
import type { FrameResult, ImageExportRequest, ImageExportResult, Renderer } from '../renderer';

/**
 * No WebGL in jsdom: the scene's `extract` is stubbed, which checks what the export hands the GPU
 * (target tree, frame, resolution). The pixels themselves are checked in the browser.
 */
function exportingRenderer() {
  const renderer = new PixiRenderer({
    geometry: testGeometry,
    layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
    queryVisible: () => [],
  });
  const seen: { target: Container; frame: Rectangle; resolution: number; children: number }[] = [];
  const extract = {
    canvas: vi.fn((o: { target: Container; frame: Rectangle; resolution: number }) => {
      seen.push({ ...o, children: o.target.children.length });
      return {
        width: Math.round(o.frame.width * o.resolution),
        height: Math.round(o.frame.height * o.resolution),
        convertToBlob: async () => new Blob(['png'], { type: 'image/png' }),
      };
    }),
  };
  Object.assign(renderer as unknown as { scene: unknown }, { scene: { renderer: { extract } } });
  return { renderer, seen, extract };
}

describe('PNG export (A2-T7)', () => {
  it('caps the pixel ratio to the export size limits', () => {
    expect(exportPixelRatio({ x: 0, y: 0, width: 800, height: 600 }, 2)).toBe(2);
    const wide = exportPixelRatio({ x: 0, y: 0, width: 20_000, height: 100 }, 2);
    expect(20_000 * wide).toBeLessThanOrEqual(MAX_EXPORT_SIDE);
    const big = exportPixelRatio({ x: 0, y: 0, width: 8000, height: 8000 }, 4);
    expect(8000 * big * 8000 * big).toBeLessThanOrEqual(MAX_EXPORT_PIXELS + 1);
    expect(exportPixelRatio({ x: 0, y: 0, width: 10, height: 10 }, Number.NaN)).toBe(1);
  });

  it('draws the page offscreen into the requested frame and destroys what it built', async () => {
    const group = {
      id: uid('g'),
      type: 'group',
      pageId: PAGE_ID,
      index: 'a3',
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 0.5,
      locked: false,
    } as GroupElement;
    const doc = docWith(
      rect(uid('a'), { index: 'a1', opacity: 0.4 }),
      rect(uid('b'), { index: 'a2' }),
      group,
      rect(uid('m1'), { index: 'a4', groupId: uid('g') }),
      rect(uid('m2'), { index: 'a5', groupId: uid('g') }),
    );
    const { renderer, seen } = exportingRenderer();
    const request: ImageExportRequest = {
      doc,
      pageId: PAGE_ID,
      bounds: { x: -10, y: -10, width: 200, height: 100 },
      pixelRatio: 2,
      background: true,
      timeoutMs: 100,
    };
    const result = await renderer.exportImage(request);
    expect(result).toMatchObject({ width: 400, height: 200, pixelRatio: 2 });
    expect(result.blob.type).toBe('image/png');
    const call = seen[0];
    expect(call?.frame).toMatchObject({ x: -10, y: -10, width: 200, height: 100 });
    expect(call?.resolution).toBe(2);
    // Background, two elements, and one composited layer holding both group members.
    expect(call?.children).toBe(4);
    expect(call?.target.destroyed).toBe(true);

    seen.length = 0;
    await renderer.exportImage({ ...request, background: false });
    expect(seen[0]?.children).toBe(3);
    await expect(renderer.exportImage({ ...request, pageId: uid('nope') })).rejects.toThrow();
  });

  it('composites translucent elements with an alpha filter, not per-triangle alpha', async () => {
    const { renderer, extract } = exportingRenderer();
    let filtered: unknown[] = [];
    extract.canvas.mockImplementationOnce(
      (o: { target: Container; frame: Rectangle; resolution: number }) => {
        filtered = o.target.children.flatMap((c) =>
          c.filters ? (c.filters as AlphaFilter[]).map((f) => ({ f, alpha: f.alpha })) : [],
        );
        return { width: 1, height: 1, convertToBlob: async () => new Blob([]) };
      },
    );
    await renderer.exportImage({
      doc: docWith(rect(uid('a'), { opacity: 0.3 })),
      pageId: PAGE_ID,
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      pixelRatio: 1,
      background: false,
      timeoutMs: 10,
    });
    expect(filtered).toHaveLength(1);
    const [first] = filtered as { f: AlphaFilter; alpha: number }[];
    expect(first?.f).toBeInstanceOf(AlphaFilter);
    expect(first?.alpha).toBeCloseTo(0.3);
  });
});

describe('CanvasController.exportPng', () => {
  const env: ControllerEnv = {
    requestFrame: () => 1,
    cancelFrame: () => undefined,
    devicePixelRatio: () => 1,
    watchDpr: () => () => undefined,
    observeResize: () => () => undefined,
  };
  class Fake implements Renderer {
    exportImage?: (r: ImageExportRequest) => Promise<ImageExportResult>;
    mount = vi.fn(async () => undefined);
    resize() {
      return undefined;
    }
    setDocument() {
      return undefined;
    }
    applyChanges() {
      return undefined;
    }
    setViewport() {
      return undefined;
    }
    setPreview() {
      return undefined;
    }
    setSelection() {
      return undefined;
    }
    renderFrame(): FrameResult {
      return { scene: false, overlay: false, ink: false };
    }
    destroy() {
      return undefined;
    }
  }
  async function start(renderer: Renderer) {
    const engine = makeEngine(docWith(rect(uid('r'), { x: 10, y: 10 })));
    const host = document.createElement('div');
    host.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        x: 0,
        y: 0,
        right: 100,
        bottom: 100,
        width: 100,
        height: 100,
      }) as DOMRect;
    const c = new CanvasController({
      host,
      engine,
      pageId: PAGE_ID,
      tool: new PenTool(),
      renderer,
      env,
    });
    await c.start();
    return { c, engine };
  }

  it('exports the current page content with defaults, through the renderer', async () => {
    const renderer = new Fake();
    renderer.exportImage = vi.fn(async () => ({
      blob: new Blob([]),
      width: 1,
      height: 1,
      pixelRatio: 2,
    }));
    const { c, engine } = await start(renderer);
    await c.exportPng();
    expect(renderer.exportImage).toHaveBeenCalledWith(
      expect.objectContaining({
        doc: engine.doc,
        pageId: PAGE_ID,
        pixelRatio: 2,
        background: true,
        timeoutMs: 5000,
      }),
    );
    const bounds = vi.mocked(renderer.exportImage).mock.calls[0]?.[0].bounds;
    expect(bounds?.x).toBeLessThan(10);
    await expect(c.exportPng({ bounds: { x: 0, y: 0, width: -1, height: 1 } })).rejects.toThrow();
  });

  it('is unavailable without renderer support or after destroy', async () => {
    const { c } = await start(new Fake());
    await expect(c.exportPng()).rejects.toThrow('cannot export images');
    c.destroy();
    await expect(c.exportPng()).rejects.toThrow('not running');
  });
});
