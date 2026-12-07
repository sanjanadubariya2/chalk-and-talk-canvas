/**
 * The engine side of plugin rendering (plugin-api.md §3, §6): registry rules, placeholders,
 * `invalidate`, `signal`, zoom-dependent re-rendering, assets through the checked URL, and the
 * frame request after an asynchronous load. Scene-graph bookkeeping only (jsdom, no WebGL).
 */
import { Assets, Texture } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineCore } from '../../engine-core';
import type { CustomElement, ElementId, ImageElement } from '../../model/types';
import { docWith, PAGE_ID, testGeometry, uid } from '../../test-support/fixtures';
import { PixiRenderer } from '../pixi-renderer';
import type { CustomElementDefinition, RenderContext } from './plugin-api';
import { createPluginRegistry } from './registry';

const ORIGIN = 'https://board.example.test';
const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';

const accept = { safeParse: (data: unknown) => ({ success: true as const, data }) };

function custom(name: string, over: Partial<CustomElement> = {}): CustomElement {
  return {
    id: uid(name),
    type: 'custom',
    pageId: PAGE_ID,
    index: 'a0',
    x: 10,
    y: 20,
    width: 100,
    height: 50,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: 'sample/thing',
    customVersion: 1,
    data: {},
    ...over,
  };
}

interface Internals {
  entries: Map<ElementId, { texts: { text: string }[]; node: { children: unknown[] } }>;
  rerender: Set<ElementId>;
  zoomStale: Set<ElementId>;
  inViewIds: Set<ElementId>;
  now: () => number;
  flushRerender(): void;
  queueRaster(visible: { x: number; y: number; width: number; height: number }): void;
  drainRaster(): void;
}

function setup(
  render: (el: CustomElement, ctx: RenderContext) => void,
  options: {
    els?: CustomElement[];
    zoomDependent?: boolean;
    resolveAsset?: (id: string) => Promise<string | null>;
    onScreen?: ElementId[];
  } = {},
) {
  const calls: RenderContext[] = [];
  const def: CustomElementDefinition = {
    customType: 'sample/thing',
    version: 1,
    dataSchema: accept,
    ...(options.zoomDependent ? { zoomDependent: true } : {}),
    render(el, ctx) {
      calls.push(ctx);
      render(el, ctx);
    },
  };
  const plugins = createPluginRegistry();
  plugins.registerPlugin({ id: 'sample/things', elementTypes: [def] });
  const els = options.els ?? [custom('a')];
  const engine = new EngineCore(docWith(...els), { ...testGeometry, plugins }, () => uid('n'));
  const frames = vi.fn();
  const renderer = new PixiRenderer({
    geometry: engine.geometry,
    layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
    queryVisible: () => options.onScreen ?? [],
    customStatus: (el) => engine.customStatus(el),
    plugins,
    origin: ORIGIN,
    ...(options.resolveAsset ? { resolveAsset: options.resolveAsset } : {}),
  });
  renderer.setFrameRequester(frames);
  renderer.setDocument(engine.doc, PAGE_ID);
  const internals = renderer as unknown as Internals;
  const texts = (id = uid('a')) => internals.entries.get(id)?.texts.map((t) => t.text) ?? [];
  return { engine, renderer, internals, calls, frames, texts, plugins };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('plugin registry (plugin-api.md §3)', () => {
  const el = (customType: string, version = 1): CustomElementDefinition => ({
    customType,
    version,
    dataSchema: accept,
    render: () => undefined,
  });

  it('checks ids, package prefixes and versions', () => {
    const r = createPluginRegistry();
    expect(() => r.registerPlugin({ id: 'NoSlash' })).toThrow(/<package>\/<name>/u);
    expect(() => r.registerPlugin({ id: 'a/b', elementTypes: [el('other/x')] })).toThrow(
      /prefix "a\/"/u,
    );
    expect(() => r.registerPlugin({ id: 'a/b', elementTypes: [el('a/x', 0)] })).toThrow(/version/u);
    expect(() =>
      r.registerPlugin({
        id: 'a/b',
        tools: [{ id: 'b/t', label: 'T', create: () => ({}) as never }],
      }),
    ).toThrow(/prefix/u);
  });

  it('rejects duplicates without registering any part of the plugin', () => {
    const r = createPluginRegistry();
    r.registerPlugin({ id: 'a/one', elementTypes: [el('a/x')] });
    expect(() => r.registerPlugin({ id: 'a/one' })).toThrow(/already registered/u);
    expect(() =>
      r.registerPlugin({
        id: 'a/two',
        tools: [{ id: 'a/tool', label: 'T', create: () => ({}) as never }],
        elementTypes: [el('a/x')],
      }),
    ).toThrow(/already registered/u);
    expect(r.tool('a/tool')).toBeUndefined();
  });

  it('notifies on register and unregister; unregistering twice is harmless', () => {
    const r = createPluginRegistry();
    const seen = vi.fn();
    r.subscribe(seen);
    const off = r.registerPlugin({ id: 'a/one', elementTypes: [el('a/x')] });
    expect(r.elementType('a/x')).toBeDefined();
    off();
    off();
    expect(r.elementType('a/x')).toBeUndefined();
    expect(seen).toHaveBeenCalledTimes(2);
  });
});

describe('plugin rendering (plugin-api.md §6)', () => {
  it('draws in the local frame: the node sits at the element x, y', () => {
    const { internals } = setup((_el, ctx) =>
      ctx.rect({ x: 0, y: 0, width: 5, height: 5 }, { fill: { color: '#000000' } }),
    );
    const node = internals.entries.get(uid('a'))?.node as unknown as {
      children: { position: { x: number; y: number } }[];
    };
    expect(node.children[0]?.position).toMatchObject({ x: 10, y: 20 });
  });

  it('a throwing render, a bad colour or too many points become a placeholder and are reported', () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    for (const render of [
      () => {
        throw new Error('plugin bug');
      },
      (_el: CustomElement, ctx: RenderContext) =>
        ctx.rect({ x: 0, y: 0, width: 1, height: 1 }, { fill: { color: 'red' } }),
      (_el: CustomElement, ctx: RenderContext) =>
        ctx.path([Array.from({ length: 100_001 }, (_, i) => ({ x: i, y: 0 }))], {
          stroke: { color: '#000000', width: 1 },
        }),
    ]) {
      const { texts } = setup(render);
      expect(texts()).toEqual(['sample/thing could not be drawn']);
    }
    expect(report).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
  });

  it('invalid and unknown elements are placeholders, and render is not called', () => {
    const { texts, calls } = setup(() => undefined, {
      els: [custom('a', { customType: 'other/x' }), custom('b', { index: 'a1', customVersion: 5 })],
    });
    expect(texts(uid('a'))).toEqual(['other/x is not available']);
    expect(texts(uid('b'))).toEqual(['sample/thing needs a newer version of the app']);
    expect(calls).toHaveLength(0);
  });

  it('invalidate asks for a frame and renders again; the old signal is aborted', () => {
    const { calls, frames, internals } = setup(() => undefined);
    const first = calls[0];
    first?.invalidate();
    expect(frames).toHaveBeenCalledTimes(1);
    internals.flushRerender();
    expect(calls).toHaveLength(2);
    expect(first?.signal.aborted).toBe(true);
    // A stale context cannot ask again.
    first?.invalidate();
    expect(frames).toHaveBeenCalledTimes(1);
  });

  it('aborts the signal when the element is removed or the renderer is destroyed', () => {
    const { calls, renderer, engine } = setup(() => undefined, {
      els: [custom('a'), custom('b', { index: 'a1' })],
    });
    const [a, b] = calls;
    engine.commands.deleteElements([uid('a')]);
    renderer.applyChanges(engine.doc, {
      elements: new Set([uid('a')]),
      pages: new Set(),
      pageOrder: false,
    });
    expect(a?.signal.aborted).toBe(true);
    expect(b?.signal.aborted).toBe(false);
    renderer.destroy();
    expect(b?.signal.aborted).toBe(true);
  });

  it('zoomDependent elements render again when the zoom bucket changes', () => {
    const { calls, renderer, internals } = setup(() => undefined, { zoomDependent: true });
    internals.now = () => 0;
    const before = calls.length;
    renderer.setViewport({ x: 0, y: 0, zoom: 4 });
    // Queued for the re-rasterisation pass, not rendered in the frame of the zoom change.
    expect(internals.zoomStale.has(uid('a'))).toBe(true);
    internals.flushRerender();
    expect(calls).toHaveLength(before);
    internals.queueRaster({ x: 0, y: 0, width: 100, height: 100 });
    internals.drainRaster();
    expect(calls.at(-1)?.zoom).toBe(4);
    expect(internals.zoomStale.size).toBe(0);
    expect(renderer.rasterPending()).toBe(false);
  });

  it('zoomDependent re-renders run within the frame budget, on screen first', () => {
    // 30 pages: the last 5 on screen, the 15 before them in the in-view margin, the first 10
    // elsewhere on the page. Each render takes 1 ms (measured).
    const els = Array.from({ length: 30 }, (_, i) =>
      custom(`p${i.toString(36)}`, { index: `a${i.toString(36).padStart(2, '0')}` }),
    );
    const onScreen = els.slice(-5).map((e) => e.id);
    let clock = 0;
    const renderedAt = new Map<ElementId, number[]>();
    let frame = 0;
    const { renderer, internals } = setup(
      (el, ctx) => {
        clock += 1;
        if (ctx.zoom === 4) renderedAt.set(el.id, [...(renderedAt.get(el.id) ?? []), frame]);
      },
      { zoomDependent: true, els, onScreen },
    );
    internals.now = () => clock;
    renderer.setViewport({ x: 0, y: 0, zoom: 4 });
    expect(renderedAt.size).toBe(0);
    const inView = els.slice(10).map((e) => e.id);
    internals.inViewIds = new Set(inView);
    internals.queueRaster({ x: 0, y: 0, width: 100, height: 100 });
    const perFrame: number[] = [];
    while (renderer.rasterPending() && frame < 100) {
      frame++;
      clock += 16;
      const n = renderedAt.size;
      internals.drainRaster();
      perFrame.push(renderedAt.size - n);
    }
    // Every page rendered once at the new zoom, a few per frame, never all in one frame.
    expect(renderedAt.size).toBe(30);
    expect([...renderedAt.values()].every((f) => f.length === 1)).toBe(true);
    expect(Math.max(...perFrame)).toBeLessThan(30);
    expect(Math.max(...perFrame)).toBeLessThanOrEqual(2); // 1 ms + 0.15 ms + one chunk (3 ms)
    expect(perFrame.length).toBeGreaterThan(10);
    // On screen first, then the in-view margin, then the rest of the page.
    const at = (id: ElementId) => renderedAt.get(id)?.[0] ?? Infinity;
    const tiers = [
      onScreen,
      inView.filter((id) => !onScreen.includes(id)),
      els.slice(0, 10).map((e) => e.id),
    ];
    for (let t = 1; t < tiers.length; t++) {
      expect(Math.max(...(tiers[t - 1] ?? []).map(at))).toBeLessThanOrEqual(
        Math.min(...(tiers[t] ?? []).map(at)),
      );
    }
    expect(internals.zoomStale.size).toBe(0);
  });

  it('a queued page that renders for another reason (invalidate) is not rendered twice', () => {
    const els = [custom('q1', { index: 'a1' }), custom('q2', { index: 'a2' })];
    const contexts = new Map<ElementId, RenderContext>();
    const counts = new Map<ElementId, number>();
    const { renderer, internals } = setup(
      (el, ctx) => {
        contexts.set(el.id, ctx);
        if (ctx.zoom === 4) counts.set(el.id, (counts.get(el.id) ?? 0) + 1);
      },
      { zoomDependent: true, els },
    );
    let clock = 0;
    internals.now = () => clock;
    renderer.setViewport({ x: 0, y: 0, zoom: 4 });
    internals.queueRaster({ x: 0, y: 0, width: 100, height: 100 });
    contexts.get(uid('q2'))?.invalidate();
    internals.flushRerender();
    expect(counts.get(uid('q2'))).toBe(1);
    expect(internals.zoomStale.has(uid('q2'))).toBe(false);
    while (renderer.rasterPending()) {
      clock += 16;
      internals.drainRaster();
    }
    expect(counts.get(uid('q1'))).toBe(1);
    expect(counts.get(uid('q2'))).toBe(1);
  });

  it('asset() loads through the checked URL and renders again when ready', async () => {
    const texture = Texture.WHITE;
    const load = vi.spyOn(Assets, 'load').mockResolvedValue(texture as never);
    const states: string[] = [];
    const { frames } = setup((_el, ctx) => states.push(ctx.asset(ASSET).status), {
      resolveAsset: () => Promise.resolve(`/api/v1/assets/${ASSET}/content`),
    });
    await vi.waitFor(() => expect(states).toEqual(['loading', 'ready']));
    expect(load).toHaveBeenCalledWith(`${ORIGIN}/api/v1/assets/${ASSET}/content`);
    expect(frames).toHaveBeenCalled();
  });

  it('assetUrl() returns only the checked same-origin URL for that asset', async () => {
    const urls: Promise<string | null>[] = [];
    const resolve = vi.fn((id: string) =>
      Promise.resolve(id === ASSET ? `/api/v1/assets/${ASSET}/content` : 'https://evil.example/x'),
    );
    setup(
      (_el, ctx) => {
        urls.push(ctx.assetUrl(ASSET), ctx.assetUrl(ASSET), ctx.assetUrl('other'));
      },
      { resolveAsset: resolve },
    );
    expect(await Promise.all(urls)).toEqual([
      `${ORIGIN}/api/v1/assets/${ASSET}/content`,
      `${ORIGIN}/api/v1/assets/${ASSET}/content`,
      null,
    ]);
    expect(resolve).toHaveBeenCalledTimes(2); // cached per asset
  });
});

describe('image loading (frame request fix)', () => {
  function imageSetup(url: string) {
    const load = vi.spyOn(Assets, 'load').mockResolvedValue(Texture.WHITE as never);
    const image: ImageElement = {
      id: uid('img'),
      type: 'image',
      pageId: PAGE_ID,
      index: 'a0',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      opacity: 1,
      locked: false,
      assetId: ASSET,
      crop: null,
    };
    const frames = vi.fn();
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
      origin: ORIGIN,
      resolveAsset: () => Promise.resolve(url),
    });
    renderer.setFrameRequester(frames);
    renderer.setDocument(docWith(image), PAGE_ID);
    return { load, frames };
  }

  it('requests a frame when an image finishes loading', async () => {
    const { load, frames } = imageSetup(`/api/v1/assets/${ASSET}/content`);
    await vi.waitFor(() => expect(frames).toHaveBeenCalledTimes(1));
    expect(load).toHaveBeenCalledWith(`${ORIGIN}/api/v1/assets/${ASSET}/content`);
  });

  it('never loads a URL that fails the check, and still requests the frame for the placeholder', async () => {
    const { load, frames } = imageSetup('https://evil.example/pic.png');
    await vi.waitFor(() => expect(frames).toHaveBeenCalledTimes(1));
    expect(load).not.toHaveBeenCalled();
  });
});
