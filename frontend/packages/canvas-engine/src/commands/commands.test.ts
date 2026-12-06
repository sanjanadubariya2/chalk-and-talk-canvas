// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { DocumentStore } from '../store/document-store';
import { applyPatches } from '../store/patches';
import {
  PAGE_ID,
  docWith,
  emptyDocument,
  makeEngine,
  rect,
  schemaExampleDocument,
  stroke,
  uid,
} from '../test-support/fixtures';
import { CommandError } from './commands';
import { pageElementsInOrder } from '../ordering/fractional-order';
import { must } from '../util/must';

describe('patches and store', () => {
  it('applies immutably with structural sharing and an exact inverse', () => {
    const doc = docWith(rect(uid('a')), rect(uid('b')));
    const changed = { ...must(doc.elements[uid('a')]), x: 99 };
    const r = applyPatches(doc, [{ kind: 'element', id: uid('a'), value: changed }]);
    expect(r.doc).not.toBe(doc);
    expect(r.doc.elements[uid('b')]).toBe(doc.elements[uid('b')]); // untouched element keeps identity
    expect(r.doc.pages).toBe(doc.pages);
    expect(must(doc.elements[uid('a')]).x).toBe(0); // original not mutated
    expect(applyPatches(r.doc, r.inverse).doc).toEqual(doc);
    expect([...r.changes.elements]).toEqual([uid('a')]);
  });

  it('batches notifications and supports selector subscriptions', () => {
    const store = new DocumentStore(docWith(rect(uid('a'))));
    const all = vi.fn();
    const onA = vi.fn();
    store.subscribe(all);
    store.select((d) => d.elements[uid('a')], onA);
    store.beginBatch();
    store.apply([{ kind: 'element', id: uid('b'), value: rect(uid('b')) }]);
    store.apply([{ kind: 'element', id: uid('c'), value: rect(uid('c')) }]);
    expect(all).not.toHaveBeenCalled();
    store.endBatch();
    expect(all).toHaveBeenCalledTimes(1);
    expect([...must(all.mock.calls[0])[1].elements].sort()).toEqual([uid('b'), uid('c')]);
    expect(onA).not.toHaveBeenCalled(); // a was untouched
  });

  it('commits a precomputed result once and rejects a stale one', () => {
    const store = new DocumentStore(docWith(rect(uid('a'))));
    const listener = vi.fn();
    store.subscribe(listener);
    const base = store.getState();
    const result = applyPatches(base, [{ kind: 'element', id: uid('b'), value: rect(uid('b')) }]);
    expect(store.commit(result, base)).toEqual(result.inverse);
    expect(store.getState()).toBe(result.doc);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(() => store.commit(result, base)).toThrow(/stale/);
  });
});

describe('EngineCommands', () => {
  it('insert / update / delete, each undoable and redoable to exact equality', () => {
    const e = makeEngine();
    const s0 = e.doc;
    e.commands.insertElements([stroke(uid('s1'))]);
    const s1 = e.doc;
    e.commands.updateElements([{ id: uid('s1'), changes: { color: '#FF0000', x: 5 } }]);
    const s2 = e.doc;
    e.commands.deleteElements([uid('s1')]);
    expect(e.doc.elements[uid('s1')]).toBeUndefined();

    e.commands.undo();
    expect(e.doc).toEqual(s2);
    e.commands.undo();
    expect(e.doc).toEqual(s1);
    e.commands.undo();
    expect(e.doc).toEqual(s0);
    expect(e.commands.undo()).toBe(false);
    e.commands.redo();
    e.commands.redo();
    expect(e.doc).toEqual(s2);
  });

  it('clears redo after a new command', () => {
    const e = makeEngine();
    e.commands.insertElements([stroke(uid('a'))]);
    e.commands.undo();
    e.commands.insertElements([stroke(uid('b'))]);
    expect(e.commands.history.canRedo()).toBe(false);
  });

  it('rejects invalid commands with readable errors and leaves the document untouched', () => {
    const e = makeEngine(docWith(stroke(uid('a'), { index: 'a0' })));
    const before = e.doc;
    expect(() => e.commands.insertElements([stroke(uid('a'))])).toThrow(/already exists/);
    expect(() => e.commands.insertElements([stroke(uid('b'), { index: 'a0' })])).toThrow(
      /index "a0" is already used/,
    );
    expect(() => e.commands.insertElements([stroke(uid('c'), { pageId: uid('ghost') })])).toThrow(
      /unknown page/,
    );
    expect(() => e.commands.updateElements([{ id: uid('a'), changes: { color: 'blue' } }])).toThrow(
      /must be a #RRGGBB colour/,
    );
    expect(() => e.commands.updateElements([{ id: uid('zzz'), changes: { x: 1 } }])).toThrow(
      CommandError,
    );
    expect(e.doc).toBe(before);
    expect(e.commands.history.canUndo()).toBe(false);
  });

  it('transactions are one undo step, notify once, and roll back on error', () => {
    const e = makeEngine();
    const listener = vi.fn();
    e.store.subscribe(listener);
    e.commands.transaction(
      () => {
        e.commands.insertElements([stroke(uid('a'))]);
        e.commands.updateElements([{ id: uid('a'), changes: { x: 10 } }]); // sees the insert
        e.commands.insertElements([rect(uid('b'))]);
      },
      { label: 'Paste' },
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(e.commands.history.undoLabel()).toBe('Paste');
    e.commands.undo();
    expect(e.doc.elements).toEqual({});

    const before = e.doc;
    expect(() =>
      e.commands.transaction(() => {
        e.commands.insertElements([stroke(uid('c'))]);
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(e.doc.elements).toEqual(before.elements);
    expect(e.commands.history.canUndo()).toBe(false);
  });

  it('coalesces commands with the same key inside the window', () => {
    let now = 0;
    const e = makeEngine(docWith(rect(uid('a'))), () => now);
    const original = e.doc;
    for (let i = 1; i <= 5; i++) {
      now += 100;
      e.commands.updateElements([{ id: uid('a'), changes: { x: i } }], { coalesceKey: 'nudge' });
    }
    now += 5000; // outside the window: new step
    e.commands.updateElements([{ id: uid('a'), changes: { x: 100 } }], { coalesceKey: 'nudge' });
    e.commands.undo();
    expect(must(e.doc.elements[uid('a')]).x).toBe(5);
    e.commands.undo();
    expect(e.doc).toEqual(original);
  });

  it('live edits apply immediately, commit as one exact step, and cancel cleanly', () => {
    const e = makeEngine(docWith(rect(uid('a'))));
    const original = e.doc;
    const live = e.commands.beginLiveEdit({ label: 'Move' });
    for (let i = 1; i <= 50; i++) live.update([{ id: uid('a'), changes: { x: i } }]);
    expect(must(e.doc.elements[uid('a')]).x).toBe(50);
    expect(() => e.commands.insertElements([rect(uid('b'))])).toThrow(/live edit/);
    live.commit();
    expect(e.commands.history.undoLabel()).toBe('Move');
    e.commands.undo();
    expect(e.doc).toEqual(original);
    e.commands.redo();
    expect(must(e.doc.elements[uid('a')]).x).toBe(50);

    const before = e.doc;
    const l2 = e.commands.beginLiveEdit();
    l2.update([{ id: uid('a'), changes: { y: 77 } }]);
    l2.cancel();
    expect(e.doc).toEqual(before);
    expect(e.commands.history.undoLabel()).toBe('Move');
  });

  it('reorders by fractional index without renumbering others', () => {
    const e = makeEngine(
      docWith(
        rect(uid('a'), { index: 'a0' }),
        rect(uid('b'), { index: 'a1' }),
        rect(uid('c'), { index: 'a2' }),
      ),
    );
    e.commands.reorder([uid('a')], 'bringToFront');
    expect(must(e.doc.elements[uid('a')]).index > 'a2').toBe(true);
    expect(must(e.doc.elements[uid('b')]).index).toBe('a1');
  });

  it('group makes members contiguous at the top-most member’s position (CR-A2-5 follow-up)', () => {
    const e = makeEngine(
      docWith(
        rect(uid('a'), { index: 'a0' }),
        rect(uid('x'), { index: 'a1' }),
        rect(uid('b'), { index: 'a2' }),
        rect(uid('y'), { index: 'a3' }),
        rect(uid('c'), { index: 'a4' }),
      ),
    );
    const before = Object.fromEntries(Object.values(e.doc.elements).map((el) => [el.id, el.index]));
    const gid = e.commands.group([uid('c'), uid('a')]);
    const order = pageElementsInOrder(e.doc.elements, PAGE_ID).map((el) => el.id);
    // x, b and y keep their places; a and c follow y, in their old relative order.
    expect(order).toEqual([uid('x'), uid('b'), uid('y'), gid, uid('a'), uid('c')]);
    e.commands.undo();
    expect(
      Object.fromEntries(Object.values(e.doc.elements).map((el) => [el.id, el.index])),
    ).toEqual(before);
    // Grouping below the top: the block stays under the elements above the top member.
    const g2 = e.commands.group([uid('a'), uid('b')]);
    expect(pageElementsInOrder(e.doc.elements, PAGE_ID).map((el) => el.id)).toEqual([
      uid('x'),
      g2,
      uid('a'),
      uid('b'),
      uid('y'),
      uid('c'),
    ]);
  });

  it('groups and ungroups; deleting a group deletes its members; empty groups are removed', () => {
    const e = makeEngine(docWith(rect(uid('a')), rect(uid('b')), rect(uid('c'))));
    const gid = e.commands.group([uid('a'), uid('b')]);
    expect(must(e.doc.elements[gid]).type).toBe('group');
    expect(must(e.doc.elements[uid('a')]).groupId).toBe(gid);
    expect(() => e.commands.group([gid, uid('c')])).toThrow(/ungrouped/);

    e.commands.deleteElements([gid]);
    expect(e.doc.elements[uid('a')]).toBeUndefined();
    expect(e.doc.elements[uid('b')]).toBeUndefined();
    e.commands.undo();
    expect(must(e.doc.elements[uid('a')]).groupId).toBe(gid);

    e.commands.deleteElements([uid('a'), uid('b')]); // members gone → group goes too
    expect(e.doc.elements[gid]).toBeUndefined();
    e.commands.undo();
    e.commands.ungroup(gid);
    expect(must(e.doc.elements[uid('a')]).groupId).toBeUndefined();
    expect('groupId' in must(e.doc.elements[uid('a')])).toBe(false);
    expect(e.doc.elements[gid]).toBeUndefined();
  });
});

describe('page commands', () => {
  it('adds, renames, reorders and deletes pages; delete removes page elements and is undoable', () => {
    const e = makeEngine(schemaExampleDocument());
    const start = e.doc;
    const p2 = e.commands.addPage({ title: 'Two' });
    const p0 = e.commands.addPage({ title: 'Zero' }, 0);
    expect(e.doc.pageOrder).toEqual([p0, PAGE_ID, p2]);
    e.commands.updatePage(p2, { title: 'Second' });
    expect(must(e.doc.pages[p2]).title).toBe('Second');
    e.commands.reorderPages([p2, p0, PAGE_ID]);
    expect(e.doc.pageOrder[0]).toBe(p2);
    expect(() => e.commands.reorderPages([p2, p0])).toThrow(/permutation/);

    e.commands.deletePage(PAGE_ID);
    expect(e.doc.pages[PAGE_ID]).toBeUndefined();
    expect(Object.values(e.doc.elements).some((el) => el.pageId === PAGE_ID)).toBe(false);
    e.commands.undo();
    expect(e.doc.elements['0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10']).toEqual(
      start.elements['0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10'],
    );
    while (e.commands.undo());
    expect(e.doc).toEqual(start);
  });

  it('refuses to delete the last page and to exceed 100 pages', () => {
    const e = makeEngine(emptyDocument());
    expect(() => e.commands.deletePage(PAGE_ID)).toThrow(/at least one page/);
    for (let i = 0; i < 99; i++) e.commands.addPage();
    expect(() => e.commands.addPage()).toThrow(/at most 100 pages/);
  });

  it('rejects invalid page backgrounds', () => {
    const e = makeEngine();
    expect(() =>
      e.commands.updatePage(PAGE_ID, { background: { color: 'white', pattern: 'none' } }),
    ).toThrow(/#RRGGBB/);
  });

  it('duplicates a page with new ids and remapped groups, as one step', () => {
    const e = makeEngine(docWith(rect(uid('a')), rect(uid('b'))));
    const gid = e.commands.group([uid('a'), uid('b')]);
    const copy = e.commands.duplicatePage(PAGE_ID);
    expect(e.doc.pageOrder).toEqual([PAGE_ID, copy]);
    const copies = Object.values(e.doc.elements).filter((el) => el.pageId === copy);
    expect(copies).toHaveLength(3);
    const newGroup = must(copies.find((c) => c.type === 'group'));
    expect(newGroup.id).not.toBe(gid);
    expect(copies.filter((c) => c.groupId === newGroup.id)).toHaveLength(2);
    e.commands.undo();
    expect(e.doc.pages[copy]).toBeUndefined();
  });
});

describe('EngineCore', () => {
  it('keeps the spatial index and selection in sync with the store (including undo)', () => {
    const e = makeEngine();
    e.commands.insertElements([rect(uid('a'), { fill: { color: '#000000' } })]);
    expect(e.elementAt(PAGE_ID, { x: 10, y: 10 }, 1)?.id).toBe(uid('a'));
    e.selection.set([uid('a')]);
    e.commands.undo();
    expect(e.elementAt(PAGE_ID, { x: 10, y: 10 }, 1)).toBeNull();
    expect(e.selection.get().size).toBe(0);
  });

  it('refuses to load an invalid document', () => {
    expect(() => makeEngine({ ...emptyDocument(), pageOrder: [] })).toThrow(
      /Invalid canvas document[\s\S]*pageOrder/,
    );
  });
});
