// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { CanvasDocument, CustomElement, ImageElement } from '../model/types';
import {
  docWith,
  line,
  makeEngine,
  PAGE_ID,
  rect,
  stroke,
  text,
  uid,
} from '../test-support/fixtures';
import { CommandError } from './commands';
import { planVisibility, type VisibilityMapping } from './visibility';

/**
 * A stand-in for `@cat/ui` `mapInkToSurface` on a dark surface: black and dark grey are not
 * visible and map to white; everything else is visible. The real mapping is A1-T2's data.
 */
const DARK: Record<string, string> = { '#000000': '#ffffff', '#333333': '#f0f0f0' };
const onDark: VisibilityMapping = (hex) => {
  const to = DARK[hex.toLowerCase()];
  return to ? { to, visible: false } : { to: hex, visible: true };
};

const OTHER_PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e03';

function board(): CanvasDocument {
  const image: ImageElement = {
    id: uid('img'),
    type: 'image',
    pageId: PAGE_ID,
    index: 'a6',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    opacity: 1,
    locked: false,
    assetId: uid('asset'),
    crop: null,
  } as ImageElement;
  const custom: CustomElement = {
    id: uid('cus'),
    type: 'custom',
    pageId: PAGE_ID,
    index: 'a7',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: 'sample/dial',
    customVersion: 1,
    data: { color: '#000000' },
  };
  const doc = docWith(
    stroke(uid('pen'), { index: 'a0', color: '#000000' }),
    stroke(uid('hl'), { index: 'a1', tool: 'highlighter', color: '#000000' }),
    text(uid('txt'), { index: 'a2', color: '#333333', locked: true }),
    line(uid('ln'), { index: 'a3' }),
    rect(uid('box'), { index: 'a4', fill: { color: '#000000' } }),
    rect(uid('blob'), { index: 'a5', stroke: null, fill: { color: '#000000' } }),
    image,
    custom,
    stroke(uid('ok'), { index: 'a8', color: '#ffcc00' }),
  );
  const page = doc.pages[PAGE_ID];
  if (!page) throw new Error('fixture page missing');
  return {
    ...doc,
    pages: { ...doc.pages, [OTHER_PAGE]: { ...page, id: OTHER_PAGE } },
    pageOrder: [...doc.pageOrder, OTHER_PAGE],
    elements: {
      ...doc.elements,
      [uid('far')]: stroke(uid('far'), { pageId: OTHER_PAGE, color: '#000000' }),
    },
  };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('setPageBackground (ADR-018)', () => {
  it('changes only the page: every element stays deep-equal and identical', () => {
    const engine = makeEngine(board());
    const before = engine.doc;
    const snapshot = clone(before.elements);
    engine.commands.setPageBackground(PAGE_ID, { color: '#1e1e1e', pattern: 'grid' });
    expect(engine.doc.pages[PAGE_ID]?.background).toEqual({ color: '#1e1e1e', pattern: 'grid' });
    expect(engine.doc.elements).toEqual(snapshot);
    for (const [id, el] of Object.entries(before.elements))
      expect(engine.doc.elements[id]).toBe(el);
    expect(engine.commands.history.undoLabel()).toBe('Change background');
    engine.commands.undo();
    expect(engine.doc.pages[PAGE_ID]).toEqual(before.pages[PAGE_ID]);
  });

  it('rejects an invalid background or page and changes nothing', () => {
    const engine = makeEngine(board());
    const before = clone(engine.doc);
    expect(() =>
      engine.commands.setPageBackground(PAGE_ID, { color: 'black', pattern: 'none' }),
    ).toThrow(CommandError);
    expect(() =>
      engine.commands.setPageBackground(uid('nope'), { color: '#000000', pattern: 'none' }),
    ).toThrow(expect.objectContaining({ code: 'not-found' }) as Error);
    expect(engine.doc).toEqual(before);
    expect(engine.commands.history.canUndo()).toBe(false);
  });
});

describe('planVisibility (A2-T5)', () => {
  it('plans content below 3:1 on the page, bottom to top, with the injected mapping', () => {
    const engine = makeEngine(board());
    const plan = engine.planVisibility(PAGE_ID, 'graphite', onDark);
    expect(plan.pageId).toBe(PAGE_ID);
    expect(plan.targetSurface).toBe('graphite');
    expect(plan.changes).toEqual([
      { id: uid('pen'), target: 'color', from: '#000000', to: '#ffffff' },
      // Locked content is included: locking guards against moves, not readability fixes.
      { id: uid('txt'), target: 'color', from: '#333333', to: '#f0f0f0' },
      { id: uid('ln'), target: 'stroke', from: '#000000', to: '#ffffff' },
      // A shape with an outline: only the outline. Without one: the fill.
      { id: uid('box'), target: 'stroke', from: '#000000', to: '#ffffff' },
      { id: uid('blob'), target: 'fill', from: '#000000', to: '#ffffff' },
    ]);
  });

  it('is pure: the document, history and selection do not change', () => {
    const engine = makeEngine(board());
    const doc = engine.doc;
    const snapshot = clone(doc);
    const listener = vi.fn();
    engine.store.subscribe(listener);
    planVisibility(doc, PAGE_ID, 'graphite', onDark);
    engine.planVisibility(PAGE_ID, 'graphite', onDark);
    expect(engine.doc).toBe(doc);
    expect(doc).toEqual(snapshot);
    expect(listener).not.toHaveBeenCalled();
    expect(engine.commands.history.canUndo()).toBe(false);
  });

  it('ignores a mapping that throws or proposes nothing usable, and unknown pages', () => {
    const doc = board();
    const bad: VisibilityMapping[] = [
      () => {
        throw new Error('bad data');
      },
      () => ({ to: 'white', visible: false }),
      (hex) => ({ to: hex.toUpperCase(), visible: false }),
      () => ({ to: '#ffffff', visible: true }),
      () => null as unknown as ReturnType<VisibilityMapping>,
    ];
    for (const mapping of bad)
      expect(planVisibility(doc, PAGE_ID, 's', mapping).changes).toEqual([]);
    expect(planVisibility(doc, uid('nope'), 's', onDark).changes).toEqual([]);
  });
});

describe('applyVisibility (A2-T5)', () => {
  it('applies the plan as one undo step; undo restores exact equality, redo reapplies', () => {
    const engine = makeEngine(board());
    const before = clone(engine.doc);
    const plan = engine.planVisibility(PAGE_ID, 'graphite', onDark);
    const ids = engine.commands.applyVisibility(plan);
    expect(ids).toEqual([uid('pen'), uid('txt'), uid('ln'), uid('box'), uid('blob')]);
    const doc = engine.doc;
    expect(doc.elements[uid('pen')]).toMatchObject({ color: '#ffffff' });
    expect(doc.elements[uid('txt')]).toMatchObject({ color: '#f0f0f0', locked: true });
    expect(doc.elements[uid('ln')]).toMatchObject({ stroke: { color: '#ffffff', width: 2 } });
    expect(doc.elements[uid('box')]).toMatchObject({
      stroke: { color: '#ffffff' },
      fill: { color: '#000000' },
    });
    expect(doc.elements[uid('blob')]).toMatchObject({ fill: { color: '#ffffff' } });
    expect(doc.elements[uid('hl')]).toEqual(before.elements[uid('hl')]);
    expect(doc.elements[uid('far')]).toEqual(before.elements[uid('far')]);
    expect(doc.pages).toEqual(before.pages);

    expect(engine.commands.history.undoLabel()).toBe('Improve visibility');
    engine.commands.undo();
    expect(engine.doc).toEqual(before);
    expect(engine.commands.history.canUndo()).toBe(false);
    engine.commands.redo();
    expect(engine.doc).toEqual(doc);
  });

  it('background change then Improve visibility are two separate undo steps', () => {
    const engine = makeEngine(board());
    const before = clone(engine.doc);
    engine.commands.setPageBackground(PAGE_ID, { color: '#1e1e1e', pattern: 'none' });
    const afterBackground = clone(engine.doc);
    engine.commands.applyVisibility(engine.planVisibility(PAGE_ID, '#1e1e1e', onDark));
    engine.commands.undo();
    expect(engine.doc).toEqual(afterBackground);
    engine.commands.undo();
    expect(engine.doc).toEqual(before);
  });

  it('rejects a stale or invalid plan as a whole and changes nothing', () => {
    const engine = makeEngine(board());
    const plan = engine.planVisibility(PAGE_ID, 'graphite', onDark);
    engine.commands.updateElements([{ id: uid('txt'), changes: { color: '#ff0000' } }]);
    const before = clone(engine.doc);
    expect(() => engine.commands.applyVisibility(plan)).toThrow(
      expect.objectContaining({ code: 'conflict' }) as Error,
    );
    engine.commands.deleteElements([uid('ln')]);
    const fresh = engine.planVisibility(PAGE_ID, 'graphite', onDark);
    expect(() =>
      engine.commands.applyVisibility({
        ...fresh,
        changes: fresh.changes.map((c) => ({ ...c, to: 'url(x)' })),
      }),
    ).toThrow(expect.objectContaining({ code: 'invalid' }) as Error);
    expect(() => engine.commands.applyVisibility(plan)).toThrow(CommandError);
    expect(() => engine.commands.applyVisibility({ ...fresh, pageId: uid('nope') })).toThrow(
      expect.objectContaining({ code: 'not-found' }) as Error,
    );
    expect(() => engine.commands.applyVisibility(null as unknown as typeof plan)).toThrow(
      expect.objectContaining({ code: 'invalid' }) as Error,
    );
    expect(engine.doc.elements[uid('pen')]).toEqual(before.elements[uid('pen')]);
    expect(engine.commands.history.undoLabel()).toBe('Delete');
  });

  it('an empty plan records nothing', () => {
    const engine = makeEngine(board());
    engine.commands.applyVisibility(
      engine.planVisibility(PAGE_ID, 'paper', () => ({ to: '#000000', visible: true })),
    );
    expect(engine.commands.history.canUndo()).toBe(false);
  });
});
