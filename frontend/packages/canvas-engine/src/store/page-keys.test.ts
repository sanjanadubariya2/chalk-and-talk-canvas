// @vitest-environment node
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { describe, expect, it } from 'vitest';
import { checkInvariants } from '../commands/commands';
import { LIMITS, type CanvasDocument, type Element, type GroupElement } from '../model/types';
import { indicesOnTop } from '../ordering/fractional-order';
import {
  PAGE_ID,
  docWith,
  makeEngine,
  rect,
  sequentialIds,
  stroke,
  uid,
} from '../test-support/fixtures';
import { must } from '../util/must';
import { DocumentStore } from './document-store';
import { PageKeys } from './page-keys';
import { applyPatches, type Patch } from './patches';

const PAGE_2 = uid('page2');

/** Deterministic PRNG (mulberry32), so the random walk is the same on every run. */
function seededRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function twoPages(...elements: Element[]): CanvasDocument {
  const d = docWith(...elements);
  const first = must(d.pages[PAGE_ID]);
  return {
    ...d,
    pages: { ...d.pages, [PAGE_2]: { ...first, id: PAGE_2 } },
    pageOrder: [PAGE_ID, PAGE_2],
  };
}

function group(id: string, index: string): GroupElement {
  return {
    id,
    type: 'group',
    pageId: PAGE_ID,
    index,
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
  };
}

/** Issues reduced to what both paths agree on: a duplicate is identified by its key. */
function summary(doc: CanvasDocument, issues: ReturnType<typeof checkInvariants>): string[] {
  return [
    ...new Set(
      issues.map((i) => {
        const m = /^\/elements\/([^/]+)\/index$/u.exec(i.path);
        return m ? `index ${must(doc.elements[must(m[1])]).index}` : `${i.path}: ${i.message}`;
      }),
    ),
  ].sort();
}

describe('PageKeys', () => {
  it('counts elements per page, finds key owners and the top key', () => {
    const a = rect(uid('a'), { index: 'a1' });
    const b = rect(uid('b'), { index: 'a3' });
    const c = stroke(uid('c'), { index: 'a2', pageId: PAGE_2 });
    const keys = PageKeys.build(twoPages(a, b, c).elements);
    expect(keys.count(PAGE_ID)).toBe(2);
    expect(keys.count(PAGE_2)).toBe(1);
    expect(keys.count(uid('none'))).toBe(0);
    expect(keys.owners(PAGE_ID, 'a3')).toEqual([b.id]);
    expect(keys.owners(PAGE_2, 'a3')).toEqual([]);
    expect(keys.top(PAGE_ID)).toBe('a3');
    expect(keys.top(uid('none'))).toBeNull();
  });

  it('advances with a change set and recomputes the top key after the top one leaves', () => {
    const doc = twoPages(rect(uid('a'), { index: 'a1' }), rect(uid('b'), { index: 'a3' }));
    const keys = PageKeys.build(doc.elements);
    const r = applyPatches(doc, [
      { kind: 'element', id: uid('b'), value: undefined },
      { kind: 'element', id: uid('c'), value: rect(uid('c'), { index: 'a2' }) },
    ]);
    keys.advance(r.doc.elements, r.changes.elements);
    expect(keys.source).toBe(r.doc.elements);
    expect(keys.count(PAGE_ID)).toBe(2);
    expect(keys.owners(PAGE_ID, 'a3')).toEqual([]);
    expect(keys.top(PAGE_ID)).toBe('a2');
  });

  it('keeps every owner of a key an invalid document shares', () => {
    const doc = docWith(rect(uid('a'), { index: 'a1' }), rect(uid('b'), { index: 'a1' }));
    const keys = PageKeys.build(doc.elements);
    expect([...keys.owners(PAGE_ID, 'a1')].sort()).toEqual([uid('a'), uid('b')]);
    const r = applyPatches(doc, [{ kind: 'element', id: uid('a'), value: undefined }]);
    keys.advance(r.doc.elements, r.changes.elements);
    expect(keys.owners(PAGE_ID, 'a1')).toEqual([uid('b')]);
    expect(keys.top(PAGE_ID)).toBe('a1');
  });

  it('stays in step with the store through commands, undo, redo, rollback and replace', () => {
    const e = makeEngine(docWith(rect(uid('a'), { index: 'a1' })));
    const same = () => {
      const fresh = PageKeys.build(e.doc.elements);
      const kept = e.store.pageKeys();
      expect(kept.source).toBe(e.doc.elements);
      expect(kept.count(PAGE_ID)).toBe(fresh.count(PAGE_ID));
      expect(kept.top(PAGE_ID)).toBe(fresh.top(PAGE_ID));
      expect(e.commands.indicesOnTop(PAGE_ID, 2)).toEqual(indicesOnTop(e.doc.elements, PAGE_ID, 2));
    };
    same();
    const [k1] = e.commands.indicesOnTop(PAGE_ID, 1);
    e.commands.insertElements([stroke(uid('s1'), { index: must(k1) })]);
    same();
    e.commands.undo();
    same();
    e.commands.redo();
    same();
    expect(() =>
      e.commands.transaction(() => {
        e.commands.deleteElements([uid('s1')]);
        throw new Error('boom');
      }),
    ).toThrow('boom');
    same();
    const live = e.commands.beginLiveEdit();
    live.update([{ id: uid('a'), changes: { index: 'a9' } }]);
    same();
    live.cancel();
    same();
    e.store.replace(docWith(rect(uid('b'), { index: 'b05' })));
    same();
    expect(e.store.pageKeys().top(PAGE_ID)).toBe('b05');
  });
});

describe('checkInvariants with base page keys', () => {
  it('rejects a duplicate key and a full page without scanning the document', () => {
    const keys = generateNKeysBetween(null, null, LIMITS.maxElementsPerPage);
    const full = docWith(...keys.map((index, i) => rect(sequentialIds(i)(), { index })));
    const e = makeEngine(twoPages(...Object.values(full.elements)));
    const top = must(keys[keys.length - 1]);
    expect(() => e.commands.insertElements([rect(uid('dup'), { index: top })])).toThrow(
      /at most 10000 elements/,
    );
    const firstId = must(Object.keys(e.doc.elements)[0]);
    // Deleting one and adding one in the same step keeps the page at the limit.
    e.commands.transaction(() => {
      e.commands.deleteElements([firstId]);
      e.commands.insertElements(
        e.commands.indicesOnTop(PAGE_ID, 1).map((index) => rect(uid('n'), { index })),
      );
    });
    expect(Object.keys(e.doc.elements)).toHaveLength(LIMITS.maxElementsPerPage);
    // A key already held on the page, by an unchanged element.
    expect(() =>
      e.commands.updateElements([{ id: uid('n'), changes: { index: must(keys[5]) } }]),
    ).toThrow(/index ".*" is already used by/);
    // Moving an element from another page onto the full page.
    e.commands.insertElements([stroke(uid('p2'), { pageId: PAGE_2, index: 'a0' })]);
    expect(() =>
      e.commands.updateElements([
        { id: uid('p2'), changes: { pageId: PAGE_ID, index: generateKeyBetween(top, null) } },
      ]),
    ).toThrow(/at most 10000 elements/);
  });

  it('agrees with the full scan on random changes', () => {
    const random = seededRandom(7);
    const pick = <T>(xs: readonly T[]): T => must(xs[Math.floor(random() * xs.length)]);
    const keys = generateNKeysBetween(null, null, 30);
    const g = uid('g');
    const elements: Element[] = [group(g, must(keys[29]))];
    for (let i = 0; i < 28; i++) {
      const pageId = i % 3 === 0 ? PAGE_2 : PAGE_ID;
      const groupId = i < 3 && pageId === PAGE_ID ? g : undefined;
      elements.push(
        rect(uid(`e${i}`), {
          index: must(keys[i]),
          pageId,
          ...(groupId === undefined ? {} : { groupId }),
        }),
      );
    }
    const doc = twoPages(...elements);
    const store = new DocumentStore(doc);
    const ids = elements.filter((el) => el.type !== 'group').map((el) => el.id);
    let checked = 0;
    let rejected = 0;
    for (let round = 0; round < 400; round++) {
      const base = store.getState();
      const patches: Patch[] = [];
      for (let n = 1 + Math.floor(random() * 3); n > 0; n--) {
        const id = pick([...ids, uid(`x${round % 50}`)]);
        const prev = base.elements[id] ?? rect(id, { index: pick(keys) });
        const r = random();
        const value: Element | undefined =
          r < 0.25
            ? undefined
            : r < 0.5
              ? { ...prev, index: pick(keys) }
              : r < 0.75
                ? { ...prev, pageId: pick([PAGE_ID, PAGE_2]) }
                : { ...prev, x: prev.x + 1 };
        patches.push({ kind: 'element', id, value });
      }
      const result = applyPatches(base, patches);
      const fast = checkInvariants(result.doc, result.changes, {
        doc: base,
        keys: store.pageKeys(),
      });
      const scan = checkInvariants(result.doc, result.changes);
      expect(summary(result.doc, fast)).toEqual(summary(result.doc, scan));
      checked++;
      if (scan.length > 0) rejected++;
      else store.commit(result, base);
    }
    expect(checked).toBe(400);
    // The random walk exercises both outcomes.
    expect(rejected).toBeGreaterThan(20);
    expect(rejected).toBeLessThan(380);
  });
});
