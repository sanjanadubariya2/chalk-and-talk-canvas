import type { Container } from 'pixi.js';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasDocument, ElementId, StrokeElement } from '../model/types';
import type { ChangeSet } from '../store/patches';
import {
  docWith,
  makeEngine,
  PAGE_ID,
  rect,
  stroke,
  testGeometry,
  text,
  uid,
} from '../test-support/fixtures';
import { PenTool } from '../tools/pen-tool';
import { SelectTool } from '../tools/select-tool';
import type { ToolPreview } from '../tools/tool';
import { CanvasController, KEY_PAN_PX, type ControllerEnv } from './canvas-controller';
import { PixiRenderer } from './pixi-renderer';
import type { FrameResult, ImageExportRequest, ImageExportResult, Renderer } from './renderer';

/* CR-A1-10: a view-only display filter for replay (A1-T14). */

class FakeRenderer implements Renderer {
  filters: (ReadonlySet<ElementId> | null)[] = [];
  previews: (ToolPreview | null)[] = [];
  selection: unknown = null;
  documents = 0;
  mount = vi.fn(async () => undefined);
  resize = vi.fn();
  setDocument() {
    this.documents++;
  }
  applyChanges = vi.fn();
  setViewport = vi.fn();
  setPreview(p: ToolPreview | null) {
    this.previews.push(p);
  }
  setSelection(frame: unknown) {
    this.selection = frame;
  }
  setDisplayFilter?: (ids: ReadonlySet<ElementId> | null) => void = (ids) => {
    this.filters.push(ids);
  };
  exports: ImageExportRequest[] = [];
  exportImage = vi.fn(async (request: ImageExportRequest): Promise<ImageExportResult> => {
    this.exports.push(request);
    return { blob: new Blob([]), width: 1, height: 1, pixelRatio: request.pixelRatio };
  });
  renderFrame(): FrameResult {
    return { scene: true, overlay: true, ink: false };
  }
  destroy = vi.fn();
}

function fakeEnv(): ControllerEnv & { flush(): void } {
  const queue: ((t: number) => void)[] = [];
  return {
    requestFrame: (cb) => queue.push(cb),
    cancelFrame: () => undefined,
    devicePixelRatio: () => 1,
    watchDpr: () => () => undefined,
    observeResize: () => () => undefined,
    flush: () => queue.splice(0).forEach((cb) => cb(0)),
  };
}

const R1 = uid('r1');
const R2 = uid('r2');

async function setup(tool: 'pen' | 'select' = 'pen') {
  const engine = makeEngine(
    docWith(
      rect(R1, { x: 0, y: 0, width: 100, height: 100, fill: { color: '#000000' } }),
      rect(R2, { x: 400, y: 400, width: 100, height: 100, fill: { color: '#000000' } }),
    ),
  );
  const renderer = new FakeRenderer();
  const env = fakeEnv();
  const host = document.createElement('div');
  host.getBoundingClientRect = () =>
    ({ left: 0, top: 0, x: 0, y: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  document.body.appendChild(host);
  const controller = new CanvasController({
    host,
    engine,
    pageId: PAGE_ID,
    tool: tool === 'select' ? new SelectTool() : new PenTool(),
    renderer,
    env,
  });
  await controller.start();
  const changes: ChangeSet[] = [];
  engine.store.subscribe((_doc, c) => changes.push(c));
  return { engine, renderer, env, host, controller, changes };
}

const pointer = (
  host: HTMLElement,
  type: string,
  x: number,
  y: number,
  init: Partial<PointerEventInit> = {},
) =>
  act(() => {
    host.dispatchEvent(
      new PointerEvent(type, {
        clientX: x,
        clientY: y,
        pointerId: 1,
        pointerType: 'pen',
        pressure: 0.6,
        buttons: type === 'pointerup' ? 0 : 1,
        bubbles: true,
        ...init,
      }),
    );
  });

const strokeCount = (doc: CanvasDocument) =>
  Object.values(doc.elements).filter((e) => e.type === 'stroke').length;

describe('CanvasController.setDisplayFilter (CR-A1-10)', () => {
  it('passes the filter to the renderer and clears it with null', async () => {
    const { controller, renderer } = await setup();
    controller.setDisplayFilter([R1]);
    expect(renderer.filters.at(-1)).toEqual(new Set([R1]));
    expect(controller.displayFilter).toEqual(new Set([R1]));
    controller.setDisplayFilter([]);
    expect(renderer.filters.at(-1)).toEqual(new Set());
    controller.setDisplayFilter(null);
    expect(renderer.filters.at(-1)).toBeNull();
    expect(controller.displayFilter).toBeNull();
    const calls = renderer.filters.length;
    controller.setDisplayFilter(null); // already clear: no-op
    expect(renderer.filters).toHaveLength(calls);
  });

  it('blocks editing input while set: no stroke, no undo, document and history untouched', async () => {
    const { controller, engine, host, changes } = await setup();
    pointer(host, 'pointerdown', 10, 10);
    pointer(host, 'pointerup', 30, 20);
    expect(strokeCount(engine.doc)).toBe(1);
    changes.length = 0;
    const before = engine.doc;

    controller.setDisplayFilter([R1]);
    pointer(host, 'pointerdown', 50, 50);
    pointer(host, 'pointermove', 60, 60);
    pointer(host, 'pointerup', 70, 70);
    expect(controller.handleKey('z', { shift: false, mod: true, alt: false })).toBe(false);
    expect(controller.handleKey('y', { shift: false, mod: true, alt: false })).toBe(false);
    expect(controller.handleKey('Delete', { shift: false, mod: false, alt: false })).toBe(false);
    expect(engine.doc).toBe(before);
    expect(changes).toHaveLength(0);

    controller.setDisplayFilter(null);
    engine.commands.undo(); // the stroke from before the filter is still the last step
    expect(strokeCount(engine.doc)).toBe(0);
  });

  it('cancels a gesture in progress when the filter is set', async () => {
    const { controller, engine, host, renderer } = await setup();
    pointer(host, 'pointerdown', 10, 10);
    pointer(host, 'pointermove', 40, 40);
    expect(renderer.previews.at(-1)?.kind).toBe('stroke');
    controller.setDisplayFilter([R1]);
    expect(renderer.previews.at(-1)).toBeNull();
    pointer(host, 'pointermove', 60, 60);
    pointer(host, 'pointerup', 60, 60);
    expect(strokeCount(engine.doc)).toBe(0);
  });

  it('keeps navigation: arrow keys, zoom keys and the wheel still move the view', async () => {
    const { controller, host } = await setup();
    controller.setDisplayFilter([R1]);
    expect(controller.handleKey('ArrowLeft', { shift: false, mod: false, alt: false })).toBe(true);
    expect(controller.getViewport()).toEqual({ x: -KEY_PAN_PX, y: 0, zoom: 1 });
    controller.handleKey('+', { shift: false, mod: false, alt: false });
    expect(controller.getViewport().zoom).toBeGreaterThan(1);
    const before = controller.getViewport();
    act(() => {
      host.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true }));
    });
    expect(controller.getViewport()).not.toEqual(before);
  });

  it('opens no editor while set', async () => {
    const { controller, engine } = await setup();
    controller.setDisplayFilter([R1]);
    const open = vi.spyOn(controller, 'closeEditor');
    controller.openTextEditor({ mode: 'edit', element: text(uid('t')) });
    expect(open).not.toHaveBeenCalled();
    expect(document.querySelector('[contenteditable], textarea')).toBeNull();
    expect(engine.doc.elements[R1]).toBeDefined();
  });

  it('shows selection chrome only for selected elements inside the filter, selection kept', async () => {
    const { controller, engine, renderer } = await setup('select');
    engine.selection.set([R2]);
    expect(renderer.selection).not.toBeNull();
    controller.setDisplayFilter([R1]);
    expect(renderer.selection).toBeNull();
    expect([...engine.selection.get()]).toEqual([R2]);
    controller.setDisplayFilter([R1, R2]);
    expect(renderer.selection).not.toBeNull();
    controller.setDisplayFilter(null);
    expect(renderer.selection).not.toBeNull();
  });

  it('accepts editing input again once cleared', async () => {
    const { controller, engine, host } = await setup();
    controller.setDisplayFilter([R1]);
    controller.setDisplayFilter(null);
    pointer(host, 'pointerdown', 10, 10);
    pointer(host, 'pointerup', 30, 20);
    expect(strokeCount(engine.doc)).toBe(1);
  });

  it('leaves hit-testing on the full document', async () => {
    const { controller, engine } = await setup();
    controller.setDisplayFilter([R1]);
    const hit = engine.elementAt(PAGE_ID, { x: 450, y: 450 }, 1);
    expect(hit?.id).toBe(R2);
  });

  it('exports PNG from the whole document, ignoring the filter', async () => {
    const { controller, engine, renderer } = await setup();
    controller.setDisplayFilter([R1]);
    await controller.exportPng();
    const request = renderer.exports.at(-1);
    expect(request?.doc).toBe(engine.doc);
    expect(Object.keys(request?.doc.elements ?? {})).toEqual(expect.arrayContaining([R1, R2]));
    // The default bounds cover R2 as well (content bounds of the page, not of the filter).
    expect((request?.bounds.x ?? 0) + (request?.bounds.width ?? 0)).toBeGreaterThanOrEqual(500);
  });

  it('throws for a renderer without display filter support instead of ignoring it', async () => {
    const { controller, renderer } = await setup();
    delete renderer.setDisplayFilter;
    expect(() => controller.setDisplayFilter([R1])).toThrow(/display filter/);
    expect(controller.displayFilter).toBeNull();
  });
});

interface Internals {
  entries: Map<ElementId, { node: Container }>;
}

describe('PixiRenderer.setDisplayFilter (CR-A1-10)', () => {
  function setup() {
    const strokes = Array.from({ length: 5 }, (_, i) =>
      stroke(uid(`f${i}`), { points: [0, 0, 0.5, 10, 10, 0.5] }),
    );
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
    });
    let doc = docWith(...strokes);
    renderer.setDocument(doc, PAGE_ID);
    const internals = renderer as unknown as Internals;
    const drawn = () => [...internals.entries].filter(([, e]) => e.node.visible).map(([id]) => id);
    const put = (el: StrokeElement) => {
      doc = { ...doc, elements: { ...doc.elements, [el.id]: el } };
      renderer.applyChanges(doc, {
        elements: new Set([el.id]),
        pages: new Set(),
        pageOrder: false,
      });
    };
    const ids = strokes.map((s) => s.id);
    return { renderer, drawn, put, ids, strokes, doc: () => doc };
  }

  it('draws only the filtered elements, and everything again when cleared', () => {
    const { renderer, drawn, ids } = setup();
    expect(drawn()).toEqual(ids);
    renderer.setDisplayFilter(new Set(ids.slice(0, 2)));
    expect(drawn()).toEqual(ids.slice(0, 2));
    renderer.setDisplayFilter(new Set(ids.slice(0, 4)));
    expect(drawn()).toEqual(ids.slice(0, 4));
    renderer.setDisplayFilter(new Set(ids));
    expect(drawn()).toEqual(ids);
    renderer.setDisplayFilter(null);
    expect(drawn()).toEqual(ids);
  });

  it('applies to elements added or rebuilt while set, and to a full re-sync', () => {
    const { renderer, drawn, put, ids, strokes, doc } = setup();
    renderer.setDisplayFilter(new Set(ids.slice(0, 1)));
    const extra = stroke(uid('extra'), { points: [0, 0, 0.5, 5, 5, 0.5] });
    put(extra);
    put({ ...(strokes[3] as StrokeElement), color: '#FF0000' });
    expect(drawn()).toEqual(ids.slice(0, 1));
    renderer.setDocument(doc(), PAGE_ID);
    expect(drawn()).toEqual(ids.slice(0, 1));
    renderer.setDisplayFilter(null);
    expect(new Set(drawn())).toEqual(new Set([...ids, extra.id]));
  });

  it('combines with setHidden: an element is drawn only if in the filter and not hidden', () => {
    const { renderer, drawn, ids } = setup();
    renderer.setHidden(new Set([ids[0] as ElementId]));
    renderer.setDisplayFilter(new Set(ids.slice(0, 2)));
    expect(drawn()).toEqual(ids.slice(1, 2));
    renderer.setHidden(new Set());
    expect(drawn()).toEqual(ids.slice(0, 2));
    renderer.setDisplayFilter(null);
    renderer.setHidden(new Set([ids[4] as ElementId]));
    expect(drawn()).toEqual(ids.slice(0, 4));
  });
});
