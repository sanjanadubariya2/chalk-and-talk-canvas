// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { InputRouter } from '../input/input-router';
import type { LineElement, ShapeElement, StrokeElement, TextElement } from '../model/types';
import { validateDocument } from '../model/validate';
import {
  PAGE_ID,
  docWith,
  drag,
  makeHarness,
  pe,
  rect,
  stroke,
  text,
  uid,
} from '../test-support/fixtures';
import { EraserTool } from './eraser-tool';
import { PenTool, buildStrokeElements, strokeChunkCount } from './pen-tool';
import { SelectTool } from './select-tool';
import { DEFAULT_SHAPE_SIZE, LineTool, ShapeTool } from './shape-tool';
import { TextTool, commitTextEdit, plainTextToRichText, richTextToPlainText } from './text-tool';
import { ToolController } from './tool-controller';
import { must } from '../util/must';

const elementsOf = <T>(h: ReturnType<typeof makeHarness>, type: string) =>
  Object.values(h.engine.doc.elements).filter((e) => e.type === type) as T[];

describe('PenTool', () => {
  it('draws one normalised stroke per gesture, using coalesced samples', () => {
    const h = makeHarness();
    const pen = new PenTool();
    pen.onPointerDown(pe(100, 100, { type: 'pen', pressure: 0.2 }), h.ctx);
    pen.onPointerMove(
      pe(120, 110, { type: 'pen', pressure: 0.6, samples: [{ x: 110, y: 105, pressure: 0.4 }] }),
      h.ctx,
    );
    expect(h.previews.at(-1)).toMatchObject({ kind: 'stroke', element: { isComplete: false } });
    expect(Object.keys(h.engine.doc.elements)).toHaveLength(0); // preview never enters the document
    pen.onPointerUp(pe(130, 90, { type: 'pen', pressure: 0.8, buttons: 0 }), h.ctx);

    const [s] = elementsOf<StrokeElement>(h, 'stroke');
    expect(s).toMatchObject({ x: 100, y: 90, tool: 'pen', isComplete: true, color: '#1E1E1E' });
    expect(must(s).points).toEqual([0, 10, 0.2, 10, 15, 0.4, 20, 20, 0.6, 30, 0, 0.8]);
    expect(h.previews.at(-1)).toBeNull();
    expect(validateDocument(h.engine.doc).ok).toBe(true);
    h.engine.commands.undo();
    expect(h.engine.doc.elements).toEqual({});
  });

  it('decimates samples closer than 0.75 screen px (scaled by zoom)', () => {
    const h = makeHarness(undefined, { x: 0, y: 0, zoom: 4 });
    const pen = new PenTool();
    const vp = h.viewport;
    pen.onPointerDown(pe(0, 0, { vp }), h.ctx);
    pen.onPointerMove(pe(0.5, 0, { vp }), h.ctx); // 0.125 world < 0.1875 → dropped
    pen.onPointerMove(pe(4, 0, { vp }), h.ctx);
    pen.onPointerUp(pe(4, 0, { vp, buttons: 0 }), h.ctx);
    expect(must(elementsOf<StrokeElement>(h, 'stroke')[0]).points).toEqual([0, 0, 0.5, 1, 0, 0.5]);
  });

  it('a tap makes a single-point dot', () => {
    const h = makeHarness();
    const pen = new PenTool();
    pen.onPointerDown(pe(5, 5), h.ctx);
    pen.onPointerUp(pe(5, 5, { buttons: 0 }), h.ctx);
    expect(must(elementsOf<StrokeElement>(h, 'stroke')[0]).points).toEqual([0, 0, 0.5]);
  });

  it('splits strokes above 5,000 points into continuous chunks', () => {
    expect(strokeChunkCount(5000)).toBe(1);
    expect(strokeChunkCount(5001)).toBe(2);
    const n = 12000;
    const abs = Array.from({ length: n }, (_, i) => [i, 0, 0.5]).flat();
    expect(strokeChunkCount(n)).toBe(3);
    const base = {
      type: 'stroke' as const,
      tool: 'pen' as const,
      pageId: PAGE_ID,
      rotation: 0,
      opacity: 1,
      locked: false,
      color: '#000000',
      size: 2,
      smoothing: 0.5,
    };
    const chunks = buildStrokeElements(
      abs,
      base,
      [uid('a'), uid('b'), uid('c')],
      ['a0', 'a1', 'a2'],
    );
    expect(chunks.map((c) => c.points.length / 3)).toEqual([5000, 5000, 2002]);
    expect(must(chunks[1]).x).toBe(4999); // shares the boundary point with chunk 0
    expect(
      must(chunks[0]).x + must(must(chunks[0]).points[must(chunks[0]).points.length - 3]),
    ).toBe(must(chunks[1]).x);
  });

  it('highlighter uses its own style and tool type', () => {
    const h = makeHarness();
    drag(new PenTool('highlighter'), h.ctx, [
      [0, 0],
      [50, 0],
    ]);
    expect(elementsOf<StrokeElement>(h, 'stroke')[0]).toMatchObject({
      tool: 'highlighter',
      size: 24,
      opacity: 0.4,
      color: '#FFD400',
    });
  });

  it('cancel discards the stroke', () => {
    const h = makeHarness();
    const pen = new PenTool();
    pen.onPointerDown(pe(0, 0), h.ctx);
    pen.onPointerMove(pe(50, 0), h.ctx);
    pen.onPointerCancel(h.ctx);
    pen.onPointerUp(pe(50, 0, { buttons: 0 }), h.ctx);
    expect(h.engine.doc.elements).toEqual({});
  });
});

describe('EraserTool', () => {
  it('deletes every stroke the path crosses in one undo step, sparing shapes and locked strokes', () => {
    const h = makeHarness(
      docWith(
        stroke(uid('s1'), { x: 0, y: 0, points: [0, 0, 0.5, 0, 100, 0.5] }),
        stroke(uid('s2'), { x: 50, y: 0, points: [0, 0, 0.5, 0, 100, 0.5] }),
        stroke(uid('locked'), { x: 25, y: 0, points: [0, 0, 0.5, 0, 100, 0.5], locked: true }),
        stroke(uid('far'), { x: 500, y: 500 }),
        rect(uid('shape'), { x: 0, y: 40, width: 100, height: 20 }),
      ),
    );
    const before = h.engine.doc;
    drag(new EraserTool(), h.ctx, [
      [-10, 50],
      [30, 50],
      [70, 50],
    ]);
    expect(Object.keys(h.engine.doc.elements).sort()).toEqual([
      uid('far'),
      uid('locked'),
      uid('shape'),
    ]);
    expect(h.previews.some((p) => p?.kind === 'eraser' && p.pendingIds.length === 2)).toBe(true);
    h.engine.commands.undo();
    expect(h.engine.doc).toEqual(before);
  });
});

describe('ShapeTool and LineTool', () => {
  it('drag creates a shape; shift makes it square; result is selected', () => {
    const h = makeHarness();
    drag(new ShapeTool('ellipse'), h.ctx, [
      [10, 10],
      [60, 30],
      [110, 40],
    ]);
    drag(
      new ShapeTool('rectangle'),
      h.ctx,
      [
        [0, 0],
        [100, 40],
      ],
      { shift: true },
    );
    const [ell, sq] = elementsOf<ShapeElement>(h, 'shape');
    expect(ell).toMatchObject({ shape: 'ellipse', x: 10, y: 10, width: 100, height: 30 });
    expect(sq).toMatchObject({ width: 100, height: 100 });
    expect(h.engine.selection.get()).toEqual(new Set([must(sq).id]));
    expect(validateDocument(h.engine.doc).ok).toBe(true);
  });

  it('click without drag places a default-size shape centred on the point; polygons get sides', () => {
    const h = makeHarness();
    drag(new ShapeTool('polygon', 5), h.ctx, [[200, 200]]);
    const [p] = elementsOf<ShapeElement>(h, 'shape');
    expect(p).toMatchObject({
      sides: 5,
      width: DEFAULT_SHAPE_SIZE,
      x: 200 - DEFAULT_SHAPE_SIZE / 2,
    });
  });

  it('lines and arrows; shift snaps to 15°; zero-length is ignored', () => {
    const h = makeHarness();
    drag(
      new LineTool('arrow'),
      h.ctx,
      [
        [0, 0],
        [100, 3],
      ],
      { shift: true },
    );
    drag(new LineTool(), h.ctx, [
      [5, 5],
      [6, 5],
    ]);
    const lines = elementsOf<LineElement>(h, 'line');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ endArrow: 'arrow', y: 0 });
    expect(must(lines[0]).points[3]).toBe(0); // snapped horizontal
  });
});

describe('TextTool', () => {
  it('requests a create editor on empty canvas and an edit editor on existing text', () => {
    const h = makeHarness(docWith(text(uid('t'), { x: 100, y: 100 })));
    const tool = new TextTool();
    drag(tool, h.ctx, [[10, 10]]);
    drag(tool, h.ctx, [[110, 110]]);
    expect(h.textRequests[0]).toMatchObject({ mode: 'create', position: { x: 10, y: 10 } });
    expect(h.textRequests[1]).toMatchObject({ mode: 'edit', element: { id: uid('t') } });
  });

  it('commits create, edit and empty-to-delete', () => {
    const h = makeHarness();
    const c = h.engine.commands;
    const style = h.ctx.style.text;
    expect(
      commitTextEdit(c, {
        mode: 'create',
        id: uid('x'),
        pageId: PAGE_ID,
        position: { x: 0, y: 0 },
        style,
        text: plainTextToRichText('  '),
      }),
    ).toBeNull();
    const id = must(
      commitTextEdit(c, {
        mode: 'create',
        id: uid('n1'),
        pageId: PAGE_ID,
        position: { x: 1, y: 2 },
        style,
        text: plainTextToRichText('a\nb'),
      }),
    );
    const el = h.engine.doc.elements[id] as TextElement;
    expect(richTextToPlainText(el.text)).toBe('a\nb');
    commitTextEdit(c, { mode: 'edit', id, text: plainTextToRichText('changed') });
    expect(richTextToPlainText((h.engine.doc.elements[id] as TextElement).text)).toBe('changed');
    commitTextEdit(c, { mode: 'edit', id, text: plainTextToRichText('') });
    expect(h.engine.doc.elements[id]).toBeUndefined();
  });
});

describe('SelectTool', () => {
  const filled = { fill: { color: '#000000' } };
  const setup = () =>
    makeHarness(
      docWith(
        rect(uid('a'), { ...filled, x: 0, y: 0 }),
        rect(uid('b'), { ...filled, x: 200, y: 0 }),
        rect(uid('lock'), { ...filled, x: 400, locked: true }),
      ),
    );

  it('click selects, shift-click toggles, empty click clears, locked is not selectable', () => {
    const h = setup();
    const sel = new SelectTool();
    drag(sel, h.ctx, [[10, 10]]);
    expect(h.engine.selection.get()).toEqual(new Set([uid('a')]));
    drag(sel, h.ctx, [[210, 10]], { shift: true });
    expect(h.engine.selection.get()).toEqual(new Set([uid('a'), uid('b')]));
    drag(sel, h.ctx, [[210, 10]], { shift: true });
    expect(h.engine.selection.get()).toEqual(new Set([uid('a')]));
    drag(sel, h.ctx, [[410, 10]]);
    expect(h.engine.selection.get().size).toBe(0);
  });

  it('marquee selects fully contained elements', () => {
    const h = setup();
    drag(new SelectTool(), h.ctx, [
      [-10, -10],
      [150, 60],
      [310, 60],
    ]);
    expect(h.engine.selection.get()).toEqual(new Set([uid('a'), uid('b')]));
    expect(h.previews.some((p) => p?.kind === 'marquee')).toBe(true);
  });

  it('drag-move is one undo step and moves the whole selection', () => {
    const h = setup();
    const sel = new SelectTool();
    h.engine.selection.set([uid('a'), uid('b')]);
    const before = h.engine.doc;
    // Grab clear of the corner handles' 44 px targets (ADR-025).
    drag(sel, h.ctx, [
      [40, 30],
      [50, 40],
      [70, 50],
      [90, 80],
    ]);
    expect(h.engine.doc.elements[uid('a')]).toMatchObject({ x: 50, y: 50 });
    expect(h.engine.doc.elements[uid('b')]).toMatchObject({ x: 250, y: 50 });
    h.engine.commands.undo();
    expect(h.engine.doc).toEqual(before);
  });

  it('dragging an unselected element selects and moves it; clicking a grouped member selects the group', () => {
    const h = setup();
    drag(new SelectTool(), h.ctx, [
      [210, 10],
      [230, 10],
    ]);
    expect(must(h.engine.doc.elements[uid('b')]).x).toBe(220);
    const gid = h.engine.commands.group([uid('a'), uid('b')]);
    h.engine.selection.clear();
    drag(new SelectTool(), h.ctx, [[10, 10]]);
    expect(h.engine.selection.get()).toEqual(new Set([gid]));
  });

  it('resize via the se handle, and rotate via the rotate handle', () => {
    const h = setup();
    const sel = new SelectTool();
    h.engine.selection.set([uid('a')]); // a: 100×50 at 0,0
    drag(sel, h.ctx, [
      [100, 50],
      [150, 75],
      [200, 100],
    ]);
    expect(h.engine.doc.elements[uid('a')]).toMatchObject({ x: 0, y: 0, width: 200, height: 100 });
    // Rotate handle sits 28 px above the top-centre (100, 0) → (100, -28).
    drag(sel, h.ctx, [
      [100, -28],
      [300, 50],
    ]);
    const r = must(h.engine.doc.elements[uid('a')]).rotation;
    expect(r).toBeCloseTo(Math.PI / 2);
  });

  it('Escape during a drag restores the original state', () => {
    const h = setup();
    const sel = new SelectTool();
    h.engine.selection.set([uid('a')]);
    const before = h.engine.doc;
    sel.onPointerDown(pe(10, 10), h.ctx);
    sel.onPointerMove(pe(80, 80), h.ctx);
    expect(sel.onKeyDown('Escape', { shift: false, mod: false, alt: false }, h.ctx)).toBe(true);
    expect(h.engine.doc).toEqual(before);
    expect(h.engine.commands.history.canUndo()).toBe(false);
  });

  it('keyboard: delete, nudge (coalesced), select all, group/ungroup', () => {
    const h = setup();
    const sel = new SelectTool();
    const k = (key: string, mods = {}) =>
      sel.onKeyDown(key, { shift: false, mod: false, alt: false, ...mods }, h.ctx);
    k('a', { mod: true });
    expect(h.engine.selection.get()).toEqual(new Set([uid('a'), uid('b')])); // locked excluded
    k('ArrowRight');
    k('ArrowRight', { shift: true });
    expect(must(h.engine.doc.elements[uid('a')]).x).toBe(11);
    h.engine.commands.undo();
    expect(must(h.engine.doc.elements[uid('a')]).x).toBe(0); // both nudges were one step
    k('g', { mod: true });
    const [gid] = [...h.engine.selection.get()];
    expect(must(h.engine.doc.elements[must(gid)]).type).toBe('group');
    k('g', { mod: true, shift: true });
    expect(h.engine.selection.get()).toEqual(new Set([uid('a'), uid('b')]));
    k('Delete');
    expect(Object.keys(h.engine.doc.elements)).toEqual([uid('lock')]);
  });

  it('double-click on text requests the editor', () => {
    const h = makeHarness(docWith(text(uid('t'))));
    const sel = new SelectTool();
    drag(sel, h.ctx, [[25, 12]], { time: 1000 });
    drag(sel, h.ctx, [[25, 12]], { time: 1200 });
    expect(h.textRequests).toEqual([{ mode: 'edit', element: h.engine.doc.elements[uid('t')] }]);
  });
});

describe('ToolController + InputRouter end to end', () => {
  it('draw with a pen, then undo via mod+z', () => {
    const h = makeHarness();
    const router = new InputRouter(() => h.viewport);
    const ctl = new ToolController(new PenTool(), h.ctx, (vp) => (h.viewport = vp));
    ctl.dispatch(router.pointerDown(pe(0, 0, { type: 'pen' })));
    ctl.dispatch(router.pointerMove(pe(40, 40, { type: 'pen' })));
    ctl.dispatch(router.pointerUp(pe(80, 0, { type: 'pen', buttons: 0 })));
    expect(Object.keys(h.engine.doc.elements)).toHaveLength(1);
    ctl.keyDown('z', { shift: false, mod: true, alt: false });
    expect(h.engine.doc.elements).toEqual({});
    ctl.keyDown('z', { shift: true, mod: true, alt: false });
    expect(Object.keys(h.engine.doc.elements)).toHaveLength(1);
  });

  it('switching tools cancels in-progress work', () => {
    const h = makeHarness();
    const ctl = new ToolController(new PenTool(), h.ctx, () => undefined);
    const router = new InputRouter(() => h.viewport);
    ctl.dispatch(router.pointerDown(pe(0, 0)));
    ctl.dispatch(router.pointerMove(pe(50, 0)));
    ctl.setTool(new SelectTool());
    expect(h.previews.at(-1)).toBeNull();
    expect(h.engine.doc.elements).toEqual({});
  });
});
