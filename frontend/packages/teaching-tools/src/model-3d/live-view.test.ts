/**
 * A4-T4 live view through `openEditor`, with a real `EngineCore`, real Three.js scene objects and a
 * recording fake in place of the WebGL renderer (jsdom has no WebGL).
 */
import { createDocument, EngineCore, type CustomElement } from '@cat/canvas-engine';
import {
  createPluginRegistry,
  type OverlayHost,
  type ScreenRect,
  type WorldLayer,
  type WorldLayerOptions,
} from '@cat/canvas-engine/view';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fake2dCanvas, fakeRendererDeps } from '../test-support/model-3d-fakes';
import type { Model3dData } from './data';
import {
  createModel3dElement,
  model3dElementDefinition,
  model3dPlugin,
  setModelRenderer,
} from './element';
import { closeLiveView, isLiveViewOpen, openLiveView, type LiveViewDeps } from './live-view';
import { createModelRenderer } from './renderer';
import type { Three } from './scene';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const A = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';
const B = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11';

function setup() {
  const plugins = createPluginRegistry();
  plugins.registerPlugin(model3dPlugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-07T00:00:00.000Z',
  });
  const engine = new EngineCore(
    doc,
    { measureText: () => ({ width: 0, height: 0 }), plugins },
    () => A,
  );
  const make = (id: string, modelId: string, x: number) =>
    createModel3dElement({
      id,
      pageId: PAGE,
      index: id === A ? 'a0' : 'a1',
      centre: { x, y: 0 },
      modelId,
    });
  engine.commands.insertElements([make(A, 'methane', 0), make(B, 'cube', 500)]);
  const get = (id: string) => engine.doc.elements[id] as CustomElement<Model3dData>;
  return { engine, get };
}

function fakeHost(engine: EngineCore) {
  const root = document.createElement('div');
  document.body.append(root);
  const layers: {
    options: WorldLayerOptions;
    updates: Partial<WorldLayerOptions>[];
    destroyed: boolean;
    rect: ((r: ScreenRect) => void) | null;
    element: HTMLElement;
  }[] = [];
  const focusCanvas = vi.fn();
  const host: OverlayHost = {
    engine,
    pageId: () => PAGE,
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    onViewportChange: () => () => undefined,
    worldToScreen: (p) => p,
    screenToWorld: (p) => p,
    activeToolId: () => 'select',
    onToolChange: () => () => undefined,
    createWorldLayer(options) {
      const element = document.createElement('div');
      root.append(element);
      const record = {
        options,
        updates: [],
        destroyed: false,
        rect: null,
        element,
      } as (typeof layers)[number];
      layers.push(record);
      const layer: WorldLayer = {
        element,
        update: (o) => record.updates.push(o),
        onScreenRect: (l) => {
          record.rect = l;
          return () => {
            record.rect = null;
          };
        },
        destroy: () => {
          record.destroyed = true;
          element.remove();
        },
      };
      return layer;
    },
    previewOperations: () => () => undefined,
    asset: () => Promise.resolve(null),
    focusCanvas,
  };
  return { host, root, layers, focusCanvas };
}

function fakeDeps(options: { reducedMotion?: boolean; failWebGl?: boolean } = {}) {
  const fake = fakeRendererDeps(THREE as unknown as Three, options);
  const models = createModelRenderer(fake.deps);
  const frames: ((t: number) => void)[] = [];
  const deps: LiveViewDeps = {
    prefersReducedMotion: () => options.reducedMotion ?? false,
    requestFrame: (cb) => frames.push(cb),
    cancelFrame: () => undefined,
  };
  const flush = (time = 0) => {
    const run = frames.splice(0);
    run.forEach((f) => f(time));
  };
  const open = (el: CustomElement<Model3dData>, host: OverlayHost) =>
    openLiveView(el, host, models, deps);
  return { ...fake, models, deps, flush, open };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const key = (target: Element, k: string) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
};
const RECT: ScreenRect = { x: 0, y: 0, width: 320, height: 320, rotation: 0, devicePixelRatio: 2 };

let canvas2d: ReturnType<typeof fake2dCanvas>;
beforeEach(() => {
  canvas2d = fake2dCanvas();
});
afterEach(() => {
  closeLiveView();
  document.body.replaceChildren();
  canvas2d.restore();
});

describe('model-3d live view', () => {
  it('opens an interactive, labelled, screen-sized layer and draws the model', async () => {
    const { engine, get } = setup();
    const { host, layers } = fakeHost(engine);
    const { render, flush, open } = fakeDeps();
    open(get(A), host);
    expect(layers[0]?.options).toMatchObject({
      interactive: true,
      label: 'methane, 3D view',
      sizing: 'resize',
      box: { x: -160, y: -160, width: 320, height: 320 },
    });
    const group = layers[0]?.element.querySelector('[role="group"]');
    expect(document.activeElement).toBe(group);
    expect(layers[0]?.element.textContent).toContain('Loading methane');
    layers[0]?.rect?.(RECT);
    await settle();
    flush();
    expect(render).toHaveBeenCalledTimes(1);
    expect(layers[0]?.element.textContent).not.toContain('Loading');
    expect(isLiveViewOpen()).toBe(true);
  });

  it('turns and zooms with keys and buttons, announcing the camera', async () => {
    const { engine, get } = setup();
    const { host, layers } = fakeHost(engine);
    fakeDeps().open(get(A), host);
    const el = layers[0]?.element;
    const group = el?.querySelector('[role="group"]') as HTMLElement;
    const status = el?.querySelector('[role="status"]') as HTMLElement;
    expect(status.textContent).toBe('methane: turned 30° left, tilted 20° down, distance 3');
    expect(key(group, 'ArrowLeft').defaultPrevented).toBe(true);
    expect(status.textContent).toBe('methane: turned 45° left, tilted 20° down, distance 3');
    (el?.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement).click();
    expect(status.textContent).toContain('distance 2.4');
    (el?.querySelector('[aria-label="Reset view"]') as HTMLButtonElement).click();
    expect(status.textContent).toBe('methane: turned 30° left, tilted 20° down, distance 3');
    // Escape is not handled here: it bubbles to the canvas, which closes the editor.
    expect(key(group, 'Escape').defaultPrevented).toBe(false);
    for (const b of el?.querySelectorAll('button') ?? []) {
      expect(b.getAttribute('aria-label')).toBeTruthy();
      expect(b.style.minWidth).toBe('44px');
      expect(b.style.minHeight).toBe('44px');
    }
  });

  it('writes the camera back on close as one undo step', () => {
    const { engine, get } = setup();
    const { host, layers } = fakeHost(engine);
    const close = fakeDeps().open(get(A), host);
    const group = layers[0]?.element.querySelector('[role="group"]') as HTMLElement;
    key(group, 'ArrowLeft');
    key(group, 'ArrowLeft');
    key(group, 'ArrowUp');
    close();
    expect(layers[0]?.destroyed).toBe(true);
    expect(get(A).data.camera).toEqual({ yaw: 60, pitch: 35, distance: 3 });
    expect(engine.commands.undo()).toBe(true);
    expect(get(A).data.camera).toEqual({ yaw: 30, pitch: 20, distance: 3 });
    expect(isLiveViewOpen()).toBe(false);
  });

  it('changes nothing when the camera did not move', () => {
    const { engine, get } = setup();
    const { host } = fakeHost(engine);
    const before = engine.doc;
    fakeDeps().open(get(A), host)();
    expect(engine.doc).toBe(before);
  });

  it('keeps one live view at a time', async () => {
    const { engine, get } = setup();
    const { host, layers } = fakeHost(engine);
    const { open, created, dispose, flush, render } = fakeDeps();
    const closeA = open(get(A), host);
    layers[0]?.rect?.(RECT);
    await settle();
    key(layers[0]?.element.querySelector('[role="group"]') as HTMLElement, 'ArrowRight');
    open(get(B), host);
    expect(layers[0]?.destroyed).toBe(true);
    expect(layers[1]?.destroyed).toBe(false);
    layers[1]?.rect?.(RECT);
    await settle();
    flush();
    expect(render).toHaveBeenCalled();
    // Both views drew with the one shared context, and closing a view does not free it.
    expect(created).toHaveLength(1);
    expect(dispose).not.toHaveBeenCalled();
    // The first view's camera was kept; closing it again is harmless.
    expect(get(A).data.camera.yaw).toBe(15);
    closeA();
    expect(layers[1]?.destroyed).toBe(false);
  });

  it('opens through openEditor and Done gives focus back to the canvas', () => {
    const { engine, get } = setup();
    const { host, layers, focusCanvas } = fakeHost(engine);
    const previous = setModelRenderer(fakeDeps().models);
    model3dElementDefinition.openEditor?.(get(B), host);
    setModelRenderer(previous);
    const done = layers[0]?.element.querySelector(
      '[aria-label="Close 3D view"]',
    ) as HTMLButtonElement;
    done.click();
    expect(layers[0]?.destroyed).toBe(true);
    expect(focusCanvas).toHaveBeenCalled();
  });

  it('follows the element when it moves', () => {
    const { engine, get } = setup();
    const { host, layers } = fakeHost(engine);
    fakeDeps().open(get(A), host);
    engine.commands.updateElements([{ id: A, changes: { x: 10, rotation: 0.5 } }]);
    expect(layers[0]?.updates.at(-1)).toEqual({
      box: { x: 10, y: -160, width: 320, height: 320 },
      rotation: 0.5,
    });
  });

  it('says so when WebGL is missing', async () => {
    const { engine, get } = setup();
    const { host, layers } = fakeHost(engine);
    fakeDeps({ failWebGl: true }).open(get(A), host);
    await settle();
    expect(layers[0]?.element.textContent).toContain('needs WebGL');
  });

  it('auto-rotates only without reduced motion, and saves the switch', async () => {
    const { engine, get } = setup();
    const reduced = fakeHost(engine);
    fakeDeps({ reducedMotion: true }).open(get(A), reduced.host);
    expect(reduced.layers[0]?.element.querySelector('[aria-label="Auto-rotate"]')).toBeNull();
    closeLiveView();

    const { host, layers } = fakeHost(engine);
    const { render, flush, open } = fakeDeps();
    const close = open(get(A), host);
    layers[0]?.rect?.(RECT);
    await settle();
    flush(0);
    const spin = layers[0]?.element.querySelector(
      '[aria-label="Auto-rotate"]',
    ) as HTMLButtonElement;
    expect(spin.getAttribute('aria-pressed')).toBe('false');
    spin.click();
    expect(spin.getAttribute('aria-pressed')).toBe('true');
    flush(0);
    flush(500);
    flush(1000);
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(4);
    close();
    expect(get(A).data.autoRotate).toBe(true);
    expect(get(A).data.camera).toEqual({ yaw: 30, pitch: 20, distance: 3 });
  });

  it('pauses while the context is lost and closes when it is disposed', async () => {
    const { engine, get } = setup();
    const { host, layers } = fakeHost(engine);
    const { open, contextEvent, flush, render, models } = fakeDeps();
    open(get(A), host);
    layers[0]?.rect?.(RECT);
    await settle();
    flush();
    expect(render).toHaveBeenCalledTimes(1);
    contextEvent('webglcontextlost');
    expect(layers[0]?.element.textContent).toContain('paused');
    key(layers[0]?.element.querySelector('[role="group"]') as HTMLElement, 'ArrowLeft');
    flush();
    expect(render).toHaveBeenCalledTimes(1);
    contextEvent('webglcontextrestored');
    expect(layers[0]?.element.textContent).not.toContain('paused');
    flush();
    expect(render).toHaveBeenCalledTimes(2);
    models.dispose();
    expect(layers[0]?.destroyed).toBe(true);
    expect(isLiveViewOpen()).toBe(false);
    expect(get(A).data.camera.yaw).toBe(45);
  });
});
