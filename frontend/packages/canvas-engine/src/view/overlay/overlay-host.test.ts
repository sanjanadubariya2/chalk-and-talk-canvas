import { describe, expect, it, vi } from 'vitest';
import { docWith, makeEngine, PAGE_ID, rect, uid } from '../../test-support/fixtures';
import type { Viewport } from '../../viewport/viewport';
import { ContentViolation } from './content-guard';
import { CanvasOverlays, type OverlayHostDeps } from './overlay-host';
import { layerPlacement } from './world-transform';

const ORIGIN = 'https://app.example';
const ASSET = '0193a0b2-0000-7000-8000-0000000000aa';
const ASSET_URL = `${ORIGIN}/api/v1/assets/${ASSET}/content`;

const flushObservers = () => new Promise((r) => setTimeout(r, 0));

function setup(over: Partial<OverlayHostDeps> = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state = { vp: { x: 0, y: 0, zoom: 1 } as Viewport, tool: 'select', frames: 0 };
  const violations: ContentViolation[] = [];
  const engine = makeEngine(docWith(rect(uid('a'))));
  const preview = vi.fn(() => () => undefined);
  const overlays = new CanvasOverlays({
    host,
    engine,
    pageId: () => PAGE_ID,
    viewport: () => state.vp,
    devicePixelRatio: () => 2,
    activeToolId: () => state.tool,
    previewOperations: preview,
    focusCanvas: () => host.focus(),
    requestFrame: () => state.frames++,
    origin: ORIGIN,
    resolveAsset: async (id) =>
      id === ASSET ? ASSET_URL : id === 'evil' ? 'https://evil.example/x' : null,
    onContentViolation: (e) => violations.push(e),
    ...over,
  });
  return { host, state, overlays, violations, engine, preview };
}

describe('layerPlacement', () => {
  it('scales DOM with the zoom in scale mode and sizes in screen pixels in resize mode', () => {
    const vp = { x: 100, y: 50, zoom: 2 };
    const box = { x: 110, y: 60, width: 30, height: 20 };
    const scaled = layerPlacement(vp, box, 0, 'scale');
    expect(scaled).toMatchObject({
      width: 30,
      height: 20,
      transform: 'matrix(2, 0, 0, 2, 20, 20)',
    });
    const resized = layerPlacement(vp, box, 0, 'resize');
    expect(resized).toMatchObject({
      width: 60,
      height: 40,
      transform: 'matrix(1, 0, 0, 1, 20, 20)',
    });
    expect(resized.screen).toEqual({ x: 20, y: 20, width: 60, height: 40, rotation: 0 });
  });

  it('rotates about the box centre, like elements', () => {
    const p = layerPlacement(
      { x: 0, y: 0, zoom: 1 },
      { x: 0, y: 0, width: 20, height: 10 },
      Math.PI / 2,
      'scale',
    );
    // The top-left corner turns clockwise about (10, 5) to (15, -5).
    expect(p.transform).toBe('matrix(0, 1, -1, 0, 15, -5)');
    expect(p.screen).toEqual({ x: 0, y: 0, width: 20, height: 10, rotation: Math.PI / 2 });
  });
});

describe('CanvasOverlays (plugin-api.md §8)', () => {
  it('puts the root above the canvases and places layers with one transform each', () => {
    const { overlays, state } = setup();
    expect(overlays.root.style.zIndex).toBe('3');
    expect(overlays.root.style.pointerEvents).toBe('none');
    const a = overlays.api.createWorldLayer({ box: { x: 10, y: 10, width: 100, height: 50 } });
    const b = overlays.api.createWorldLayer({ box: { x: 0, y: 0, width: 1, height: 1 } });
    expect([...overlays.root.children]).toEqual([a.element, b.element]); // creation order
    expect(a.element.style.transform).toBe('matrix(1, 0, 0, 1, 10, 10)');
    expect(a.element.style.width).toBe('100px');
    expect(a.element.style.pointerEvents).toBe('none');

    state.vp = { x: 0, y: 0, zoom: 2 };
    overlays.viewportChanged();
    expect(a.element.style.transform).toBe('matrix(1, 0, 0, 1, 10, 10)'); // not until the frame
    overlays.flush();
    expect(a.element.style.transform).toBe('matrix(2, 0, 0, 2, 20, 20)');

    a.update({ box: { x: 0, y: 0, width: 100, height: 50 } });
    expect(state.frames).toBeGreaterThan(0);
    overlays.flush();
    expect(a.element.style.transform).toBe('matrix(2, 0, 0, 2, 0, 0)');
    a.destroy();
    expect(a.element.isConnected).toBe(false);
  });

  it('reports screen rects with the DPR for resize layers', () => {
    const { overlays, state } = setup();
    const layer = overlays.api.createWorldLayer({
      box: { x: 0, y: 0, width: 100, height: 50 },
      sizing: 'resize',
    });
    const rects: unknown[] = [];
    layer.onScreenRect((r) => rects.push(r));
    expect(rects).toEqual([
      { x: 0, y: 0, width: 100, height: 50, rotation: 0, devicePixelRatio: 2 },
    ]);
    state.vp = { x: 0, y: 0, zoom: 3 };
    overlays.viewportChanged();
    overlays.flush();
    expect(rects.at(-1)).toMatchObject({ width: 300, height: 150 });
    expect(layer.element.style.width).toBe('300px');
    overlays.flush(); // nothing changed: no new report
    expect(rects).toHaveLength(2);
  });

  it('makes interactive layers receive input, with a required accessible name', () => {
    const { overlays } = setup();
    expect(() =>
      overlays.api.createWorldLayer({
        box: { x: 0, y: 0, width: 1, height: 1 },
        interactive: true,
      }),
    ).toThrow(/accessible label/u);
    const layer = overlays.api.createWorldLayer({
      box: { x: 0, y: 0, width: 1, height: 1 },
      interactive: true,
      label: 'Ruler',
    });
    expect(layer.element.style.pointerEvents).toBe('auto');
    expect(layer.element.getAttribute('aria-label')).toBe('Ruler');
    const child = layer.element.appendChild(document.createElement('button'));
    const seen: boolean[] = [];
    overlays.deps.host.addEventListener('keydown', (e) => seen.push(overlays.owns(e)));
    child.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    overlays.root.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    overlays.deps.host.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    expect(seen).toEqual([true, false, false]);
    layer.update({ interactive: false });
    expect(layer.element.style.pointerEvents).toBe('none');
  });

  it('notifies viewport listeners once per frame and tool listeners at once', () => {
    const { overlays, state } = setup();
    const onVp = vi.fn();
    const onTool = vi.fn();
    overlays.api.onViewportChange(onVp);
    const off = overlays.api.onToolChange(onTool);
    state.vp = { x: 5, y: 0, zoom: 1 };
    overlays.viewportChanged();
    overlays.viewportChanged();
    overlays.flush();
    overlays.flush();
    expect(onVp).toHaveBeenCalledTimes(1);
    expect(onVp).toHaveBeenCalledWith(state.vp);
    overlays.toolChanged('teaching-tools/ruler');
    expect(onTool).toHaveBeenCalledWith('teaching-tools/ruler');
    off();
    overlays.toolChanged('select');
    expect(onTool).toHaveBeenCalledTimes(1);
    expect(overlays.api.worldToScreen({ x: 10, y: 0 })).toEqual({ x: 5, y: 0 });
    expect(overlays.api.activeToolId()).toBe('select');
  });

  it('mounts overlays, unmounts removed ones, and isolates their errors', () => {
    const { overlays } = setup();
    const unmountA = vi.fn();
    const a = { id: 'sample/a', mount: vi.fn(() => unmountA) };
    const broken = {
      id: 'sample/b',
      mount: () => {
        throw new Error('plugin bug');
      },
    };
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    overlays.sync([a, broken]);
    expect(a.mount).toHaveBeenCalledWith(overlays.api);
    expect(report).toHaveBeenCalled();
    overlays.sync([a]);
    expect(a.mount).toHaveBeenCalledTimes(1);
    overlays.sync([]);
    expect(unmountA).toHaveBeenCalledTimes(1);
    overlays.destroy();
    expect(overlays.root.isConnected).toBe(false);
    vi.unstubAllGlobals();
  });

  it('delegates previewOperations to the canvas', () => {
    const { overlays, preview } = setup();
    overlays.api.previewOperations(PAGE_ID, []);
    expect(preview).toHaveBeenCalledWith(PAGE_ID, []);
  });
});

describe('OverlayHost.asset and the content guard (plugin-api.md §1.6, §8)', () => {
  it('returns only checked asset URLs', async () => {
    const { overlays } = setup();
    await expect(overlays.api.asset(ASSET)).resolves.toBe(ASSET_URL);
    await expect(overlays.api.asset('evil')).resolves.toBeNull();
    await expect(overlays.api.asset('missing')).resolves.toBeNull();
    const none = setup();
    delete (none.overlays.deps as { resolveAsset?: unknown }).resolveAsset;
    await expect(none.overlays.api.asset(ASSET)).resolves.toBeNull();
  });

  it('lets asset URLs and plain text through', async () => {
    const { overlays, violations } = setup();
    const layer = overlays.api.createWorldLayer({ box: { x: 0, y: 0, width: 10, height: 10 } });
    const url = await overlays.api.asset(ASSET);
    const img = document.createElement('img');
    img.src = url ?? '';
    const label = document.createElement('span');
    label.textContent = '<img src=x onerror=alert(1)>';
    layer.element.append(img, label);
    await flushObservers();
    expect(violations).toEqual([]);
    expect(img.getAttribute('src')).toBe(ASSET_URL);
    expect(label.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(label.children).toHaveLength(0);
  });

  it.each([
    ['a script element', (el: HTMLElement) => el.appendChild(document.createElement('script'))],
    ['an iframe', (el: HTMLElement) => el.appendChild(document.createElement('iframe'))],
    ['an embed', (el: HTMLElement) => el.appendChild(document.createElement('embed'))],
    ['an object', (el: HTMLElement) => el.appendChild(document.createElement('object'))],
    [
      'an inline handler',
      (el: HTMLElement) =>
        el.appendChild(document.createElement('div')).setAttribute('onclick', 'x()'),
    ],
    [
      'a javascript: link',
      (el: HTMLElement) =>
        el.appendChild(document.createElement('a')).setAttribute('href', ' javascript:alert(1)'),
    ],
    [
      'an image URL taken from data',
      (el: HTMLElement) =>
        el
          .appendChild(document.createElement('img'))
          .setAttribute('src', 'https://evil.example/p.png'),
    ],
    [
      'a data: URL',
      (el: HTMLElement) =>
        el
          .appendChild(document.createElement('img'))
          .setAttribute('src', 'data:image/png;base64,AA'),
    ],
    [
      'a srcset with a foreign URL',
      (el: HTMLElement) =>
        el
          .appendChild(document.createElement('img'))
          .setAttribute('srcset', `${ASSET_URL} 1x, https://evil.example/2.png 2x`),
    ],
  ])('removes %s and reports it', async (_name, inject) => {
    const { overlays, violations } = setup();
    const layer = overlays.api.createWorldLayer({ box: { x: 0, y: 0, width: 10, height: 10 } });
    inject(layer.element);
    await flushObservers();
    expect(violations).toHaveLength(1);
    expect(violations[0]).toBeInstanceOf(ContentViolation);
    const html = layer.element.getElementsByTagName('*');
    for (const el of html) {
      expect(['script', 'iframe', 'embed', 'object']).not.toContain(el.localName);
      expect(el.getAttribute('onclick')).toBeNull();
      expect(el.getAttribute('href')).toBeNull();
      expect(el.getAttribute('src')).toBeNull();
      expect(el.getAttribute('srcset')).toBeNull();
    }
  });

  it('checks attributes changed later, not only new elements', async () => {
    const { overlays, violations } = setup();
    const layer = overlays.api.createWorldLayer({ box: { x: 0, y: 0, width: 10, height: 10 } });
    const img = layer.element.appendChild(document.createElement('img'));
    await flushObservers();
    expect(violations).toHaveLength(0);
    img.setAttribute('src', 'https://evil.example/late.png');
    await flushObservers();
    expect(violations).toHaveLength(1);
    expect(img.getAttribute('src')).toBeNull();
  });
});
