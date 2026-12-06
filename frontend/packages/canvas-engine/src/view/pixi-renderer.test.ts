import type { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { CanvasDocument, ElementId, StrokeElement } from '../model/types';
import { indexBetween } from '../ordering/fractional-order';
import { docWith, PAGE_ID, stroke, testGeometry, uid } from '../test-support/fixtures';
import { PixiRenderer } from './pixi-renderer';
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
