import type { Application, Container, Graphics, RenderOptions, RenderTexture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { Box } from '../math/geometry';
import type { CanvasDocument, Element, ElementId, StrokeElement } from '../model/types';
import { indexBetween } from '../ordering/fractional-order';
import { docWith, PAGE_ID, stroke, testGeometry, uid } from '../test-support/fixtures';
import { must } from '../util/must';
import { PixiRenderer, warmUpPipelines } from './pixi-renderer';
import type { OperationGhost } from './renderer';
import type { ChangeSet } from '../store/patches';

/**
 * Scene-graph bookkeeping only: no WebGL here (jsdom), so nothing is mounted or drawn. Rendering
 * itself is checked in the browser bench (renderer-spike §6).
 */
interface Internals {
  chunks: Container[];
  entries: Map<ElementId, { node: Container }>;
  ensureOrder(): void;
}

function setup(count: number) {
  const strokes = Array.from({ length: count }, (_, i) =>
    stroke(uid(`s${i.toString(36)}`), { points: [0, 0, 0.5, 10, 10, 0.5] }),
  );
  const renderer = new PixiRenderer({
    geometry: testGeometry,
    layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
    queryVisible: () => [],
  });
  const internals = renderer as unknown as Internals;
  let doc = docWith(...strokes);
  renderer.setDocument(doc, PAGE_ID);
  internals.ensureOrder();

  const paintOrder = () => {
    const byNode = new Map([...internals.entries].map(([id, e]) => [e.node, id]));
    return internals.chunks.flatMap((c) => c.children.map((n) => byNode.get(n as Container)));
  };
  const apply = (next: CanvasDocument, ids: ElementId[]) => {
    doc = next;
    const changes: ChangeSet = { elements: new Set(ids), pages: new Set(), pageOrder: false };
    renderer.applyChanges(doc, changes);
    internals.ensureOrder();
  };
  const put = (el: StrokeElement) => {
    apply({ ...doc, elements: { ...doc.elements, [el.id]: el } }, [el.id]);
  };
  return { strokes, internals, paintOrder, put, apply, doc: () => doc };
}

describe('PixiRenderer scene graph (chunked render groups)', () => {
  it('splits elements into 256-element chunks in paint order', () => {
    const { strokes, internals, paintOrder } = setup(600);
    expect(internals.chunks.map((c) => c.children.length)).toEqual([256, 256, 88]);
    expect(internals.chunks.every((c) => c.isRenderGroup)).toBe(true);
    expect(paintOrder()).toEqual(strokes.map((s) => s.id));
  });

  it('replaces an updated element in place without touching other chunks', () => {
    const { strokes, internals, paintOrder, put } = setup(600);
    const before = internals.chunks.map((c) => [...c.children]);
    const target = strokes[10] as StrokeElement;
    put({ ...target, color: '#FF0000' });
    expect(paintOrder()).toEqual(strokes.map((s) => s.id));
    expect(internals.chunks[0]?.children[10]).not.toBe(before[0]?.[10]);
    expect([...(internals.chunks[1]?.children ?? [])]).toEqual(before[1]);
    expect([...(internals.chunks[2]?.children ?? [])]).toEqual(before[2]);
  });

  it('adds new elements on top in the last chunk and follows reordering', () => {
    const { strokes, internals, paintOrder, put } = setup(300);
    const first = internals.chunks[0]?.children.slice();
    const last = strokes[strokes.length - 1] as StrokeElement;
    const added = stroke(uid('new'), { index: indexBetween(last.index, null) });
    put(added);
    expect(paintOrder().at(-1)).toBe(added.id);
    expect(internals.chunks[0]?.children).toEqual(first);

    const bottom = strokes[0] as StrokeElement;
    put({ ...bottom, index: indexBetween(added.index, null) });
    expect(paintOrder().at(-1)).toBe(bottom.id);
    expect(paintOrder()).toHaveLength(301);
  });

  it('appends a new top element without an ordering pass, and orders a middle insert', () => {
    const { strokes, internals, paintOrder, apply, doc } = setup(300);
    const flags = internals as unknown as { orderDirty: boolean };
    const renderer = internals as unknown as PixiRenderer;
    const last = strokes[strokes.length - 1] as StrokeElement;
    // Fixture indices are plain ordered strings; a suffix sorts directly above its prefix.
    const top = stroke(uid('top'), { index: `${last.index}z` });
    const changes = (id: ElementId): ChangeSet => ({
      elements: new Set([id]),
      pages: new Set(),
      pageOrder: false,
    });
    let next = { ...doc(), elements: { ...doc().elements, [top.id]: top } };
    renderer.applyChanges(next, changes(top.id));
    expect(flags.orderDirty).toBe(false);
    expect(paintOrder().at(-1)).toBe(top.id);
    expect(internals.chunks.map((c) => c.children.length)).toEqual([256, 45]);

    const first = strokes[0] as StrokeElement;
    const second = strokes[1] as StrokeElement;
    const middle = stroke(uid('mid'), { index: `${first.index}V` });
    next = { ...next, elements: { ...next.elements, [middle.id]: middle } };
    apply(next, [middle.id]);
    expect(paintOrder().slice(0, 3)).toEqual([first.id, middle.id, second.id]);
  });

  it('removes deleted elements and drops empty chunks', () => {
    const { strokes, internals, paintOrder, apply, doc } = setup(300);
    const keep = strokes.slice(0, 100);
    const elements = Object.fromEntries(keep.map((s) => [s.id, s]));
    apply(
      { ...doc(), elements },
      strokes.slice(100).map((s) => s.id),
    );
    expect(paintOrder()).toEqual(keep.map((s) => s.id));
    expect(internals.chunks).toHaveLength(1);
  });
});

describe('PixiRenderer group opacity (schema §4.6, CR-A2-5)', () => {
  interface GroupInternals extends Internals {
    groupLayers: Map<ElementId, { layer: Container; cacheRes: number | null }>;
    orderDirty: boolean;
  }

  function groupSetup(groupOpacity: number) {
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => stroke(uid(`g-${n}`))) as [
      StrokeElement,
      StrokeElement,
      StrokeElement,
      StrokeElement,
    ];
    const group: Element = {
      id: uid('grp'),
      type: 'group',
      pageId: PAGE_ID,
      index: `${b.index}V`, // below the top-most member, as EngineCommands.group places it
      x: 0,
      y: 0,
      rotation: 0,
      opacity: groupOpacity,
      locked: false,
    };
    const members = [
      { ...a, groupId: group.id },
      { ...c, groupId: group.id },
    ];
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
    });
    const internals = renderer as unknown as GroupInternals;
    let doc = docWith(members[0] as Element, b, members[1] as Element, d, group);
    renderer.setDocument(doc, PAGE_ID);
    internals.ensureOrder();
    const nodeOf = (id: ElementId) => internals.entries.get(id)?.node;
    const update = (el: Element) => {
      doc = { ...doc, elements: { ...doc.elements, [el.id]: el } };
      renderer.applyChanges(doc, {
        elements: new Set([el.id]),
        pages: new Set(),
        pageOrder: false,
      });
      internals.ensureOrder();
    };
    return { a, b, c, d, group, internals, nodeOf, update };
  }

  it('draws a translucent group as one layer at its top-most member, at the group opacity', () => {
    const { a, b, c, d, group, internals, nodeOf } = groupSetup(0.5);
    const layer = internals.groupLayers.get(group.id)?.layer;
    expect(layer).toBeDefined();
    expect(layer?.alpha).toBe(0.5);
    // Members inside the layer keep their own paint order; the layer takes c's slot.
    expect(layer?.children).toEqual([nodeOf(a.id), nodeOf(c.id)]);
    expect(internals.chunks[0]?.children).toEqual([nodeOf(b.id), layer, nodeOf(d.id)]);
    // Members keep their own opacity inside the layer.
    expect(nodeOf(a.id)?.alpha).toBe(1);
  });

  it('renders a group at opacity 1 exactly as before: no layer, plain paint order', () => {
    const { a, b, c, d, internals, nodeOf } = groupSetup(1);
    expect(internals.groupLayers.size).toBe(0);
    expect(internals.chunks[0]?.children).toEqual([a, b, c, d].map((e) => nodeOf(e.id)));
  });

  it('rebuilds the layer when the group opacity, a member, or membership changes', () => {
    const { a, b, c, d, group, internals, nodeOf, update } = groupSetup(0.5);
    update({ ...group, opacity: 0.25 });
    expect(internals.groupLayers.get(group.id)?.layer.alpha).toBe(0.25);

    // A member restyled in place stays in the (rebuilt) layer.
    update({ ...a, groupId: group.id, color: '#FF0000' });
    expect(internals.groupLayers.get(group.id)?.layer.children).toEqual([
      nodeOf(a.id),
      nodeOf(c.id),
    ]);

    // A new member added on top is not fast-appended outside the layer.
    const e = stroke(uid('g-e'), { groupId: group.id, index: `${d.index}z` });
    update(e);
    const layer = internals.groupLayers.get(group.id)?.layer;
    expect(layer?.children).toEqual([nodeOf(a.id), nodeOf(c.id), nodeOf(e.id)]);
    expect(internals.chunks[0]?.children).toEqual([nodeOf(b.id), nodeOf(d.id), layer]);

    // Back to opacity 1: the layer goes away and members return to plain paint order.
    update({ ...group, opacity: 1 });
    expect(internals.groupLayers.size).toBe(0);
    expect(internals.chunks[0]?.children).toEqual([a, b, c, d, e].map((x) => nodeOf(x.id)));
  });
});

describe('warmUpPipelines (A2-T2 fix, renderer-spike §6.10)', () => {
  it('draws one batched and one non-batched Graphics offscreen, then releases them', () => {
    const seen: { modes: string[]; target: RenderTexture; container: Container }[] = [];
    const app = {
      renderer: {
        render: (o: RenderOptions) => {
          const graphics = o.container.children as Graphics[];
          seen.push({
            modes: graphics.map((g) => g.context.batchMode),
            target: o.target as RenderTexture,
            container: o.container,
          });
        },
      },
    } as unknown as Pick<Application, 'renderer'>;
    warmUpPipelines(app);
    expect(seen).toHaveLength(1);
    const [call] = seen;
    // 'auto' with tiny geometry is batched (the batch program); 'no-batch' uses the graphics program.
    expect(call?.modes).toEqual(['auto', 'no-batch']);
    expect([call?.target.width, call?.target.height]).toEqual([4, 4]);
    expect(call?.container.destroyed).toBe(true);
  });
});

describe('PixiRenderer operation ghosts (plugin-api.md §7)', () => {
  interface GhostInternals {
    ghostContent: Container;
    ghostOutline: Graphics;
    drawOverlay(): void;
    setViewport(vp: { x: number; y: number; zoom: number }): void;
  }
  const make = () => {
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
    });
    renderer.setDocument(docWith(stroke(uid('s'))), PAGE_ID);
    return { renderer, internals: renderer as unknown as GhostInternals };
  };
  const ghostOf = (over: Partial<OperationGhost> = {}): OperationGhost => ({
    pageId: PAGE_ID,
    shown: [stroke(uid('n'), { points: [0, 0, 0.5, 10, 10, 0.5] })],
    deleted: [stroke(uid('s'))],
    ...over,
  });

  it('draws shown elements translucent and outlines both kinds, only on their page', () => {
    const { renderer, internals } = make();
    renderer.setGhosts([ghostOf()]);
    internals.drawOverlay();
    expect(internals.ghostContent.children).toHaveLength(1);
    expect(internals.ghostContent.alpha).toBeLessThan(1);
    expect(internals.ghostOutline.context.instructions.length).toBeGreaterThanOrEqual(2);

    renderer.setGhosts([ghostOf({ pageId: uid('other') })]);
    internals.drawOverlay();
    expect(internals.ghostContent.children).toHaveLength(0);
    expect(internals.ghostOutline.context.instructions).toHaveLength(0);
  });

  it('runs no plugin code for custom elements, and clears when the ghosts are removed', () => {
    const { renderer, internals } = make();
    renderer.setGhosts([
      ghostOf({
        deleted: [],
        shown: [
          {
            id: uid('c'),
            type: 'custom',
            pageId: PAGE_ID,
            index: 'a0',
            x: 0,
            y: 0,
            width: 10,
            height: 10,
            rotation: 0,
            opacity: 1,
            locked: false,
            customType: 'sample/x',
            customVersion: 1,
            data: {},
          },
        ],
      }),
    ]);
    internals.drawOverlay();
    expect(internals.ghostContent.children).toHaveLength(0);
    expect(internals.ghostOutline.context.instructions.length).toBeGreaterThan(0);
    renderer.setGhosts([]);
    internals.drawOverlay();
    expect(internals.ghostOutline.context.instructions).toHaveLength(0);
  });

  it('rebuilds only when the ghosts, page or zoom change', () => {
    const { renderer, internals } = make();
    renderer.setGhosts([ghostOf()]);
    internals.drawOverlay();
    const node = internals.ghostContent.children[0];
    internals.drawOverlay();
    expect(internals.ghostContent.children[0]).toBe(node);
    renderer.setViewport({ x: 0, y: 0, zoom: 2 });
    internals.drawOverlay();
    expect(internals.ghostContent.children[0]).not.toBe(node);
  });
});

describe('PixiRenderer re-rasterisation over frames (performance.md §6)', () => {
  interface RasterInternals {
    entries: Map<ElementId, { node: Container; cacheRes: number | null }>;
    inViewIds: Set<ElementId>;
    textRes: number;
    queueRaster(visible: Box): void;
    drainRaster(): void;
    now: () => number;
    chunks: Container[];
    ensureOrder(): void;
  }

  it('re-caches what is on screen first and spreads the rest over frames', () => {
    const strokes = Array.from({ length: 120 }, (_, i) =>
      stroke(uid(`t${i.toString(36)}`), { opacity: 0.5 }),
    );
    const onScreen = strokes.slice(-20).map((s) => s.id);
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => onScreen,
    });
    const internals = renderer as unknown as RasterInternals;
    let clock = 0;
    internals.now = () => clock;
    const tick = () => {
      clock += 16;
      internals.drainRaster();
    };
    renderer.setDocument(docWith(...strokes), PAGE_ID);
    const res = (id: ElementId) => internals.entries.get(id)?.cacheRes;
    expect(strokes.every((s) => res(s.id) === 1)).toBe(true);

    // The zoom bucket changes to 4: every translucent element in view needs a new cache.
    internals.textRes = 4;
    internals.inViewIds = new Set(strokes.map((s) => s.id));
    internals.queueRaster({ x: 0, y: 0, width: 100, height: 100 });
    const doneAt = new Map<ElementId, number>();
    let frames = 0;
    do {
      tick();
      frames++;
      for (const s of strokes) if (res(s.id) === 4 && !doneAt.has(s.id)) doneAt.set(s.id, frames);
    } while (renderer.rasterPending() && frames < 1_000);
    expect(strokes.every((s) => res(s.id) === 4)).toBe(true);
    // Spread over frames, and everything on screen is done before anything off screen starts.
    expect(frames).toBeGreaterThan(2);
    const lastOnScreen = Math.max(...onScreen.map((id) => doneAt.get(id) ?? Infinity));
    const firstOffScreen = Math.min(
      ...strokes.filter((s) => !onScreen.includes(s.id)).map((s) => doneAt.get(s.id) ?? 0),
    );
    expect(lastOnScreen).toBeLessThanOrEqual(firstOffScreen);
    expect(doneAt.get(must(onScreen[0]))).toBe(1);
    // Settled: a new pass finds nothing to re-cache.
    internals.queueRaster({ x: 0, y: 0, width: 100, height: 100 });
    tick();
    expect(renderer.rasterPending()).toBe(false);
  });

  it('works chunk by chunk, so one frame invalidates few chunks', () => {
    const strokes = Array.from({ length: 600 }, (_, i) =>
      stroke(uid(`u${i.toString(36)}`), { opacity: 0.5 }),
    );
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
    });
    const internals = renderer as unknown as RasterInternals;
    let clock = 0;
    internals.now = () => clock;
    const tick = () => {
      clock += 16;
      internals.drainRaster();
    };
    renderer.setDocument(docWith(...strokes), PAGE_ID);
    internals.ensureOrder();
    expect(internals.chunks).toHaveLength(3);
    internals.textRes = 4;
    // In-view order interleaves the chunks; the queue regroups them.
    internals.inViewIds = new Set(
      strokes.map((s, i) => strokes[(i * 257) % strokes.length]?.id ?? s.id),
    );
    internals.queueRaster({ x: 0, y: 0, width: 1, height: 1 });
    const parentsPerFrame: number[] = [];
    while (true) {
      const before = new Set(strokes.filter((s) => internals.entries.get(s.id)?.cacheRes === 4));
      tick();
      const now = strokes.filter(
        (s) => !before.has(s) && internals.entries.get(s.id)?.cacheRes === 4,
      );
      parentsPerFrame.push(new Set(now.map((s) => internals.entries.get(s.id)?.node.parent)).size);
      if (!renderer.rasterPending()) break;
    }
    expect(Math.max(...parentsPerFrame)).toBeLessThanOrEqual(2);
    expect(strokes.every((s) => internals.entries.get(s.id)?.cacheRes === 4)).toBe(true);
  });

  it('spends at most one budget per interval, whatever the refresh rate', () => {
    const strokes = Array.from({ length: 300 }, (_, i) =>
      stroke(uid(`v${i.toString(36)}`), { opacity: 0.5 }),
    );
    const renderer = new PixiRenderer({
      geometry: testGeometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
    });
    const internals = renderer as unknown as RasterInternals;
    let clock = 0;
    internals.now = () => clock;
    renderer.setDocument(docWith(...strokes), PAGE_ID);
    internals.textRes = 4;
    internals.inViewIds = new Set(strokes.map((s) => s.id));
    internals.queueRaster({ x: 0, y: 0, width: 1, height: 1 });
    const done = () => strokes.filter((s) => internals.entries.get(s.id)?.cacheRes === 4).length;
    internals.drainRaster();
    const first = done();
    expect(first).toBeGreaterThan(0);
    // 300 Hz frames: nothing more until 16 ms have passed.
    for (let i = 0; i < 4; i++) {
      clock += 3.3;
      internals.drainRaster();
    }
    expect(done()).toBe(first);
    clock += 3.3;
    internals.drainRaster();
    expect(done()).toBeGreaterThan(first);
  });
});
