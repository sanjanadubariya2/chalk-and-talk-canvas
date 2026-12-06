// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  BOARD_ID,
  PAGE_ID,
  rect,
  schemaExampleDocument,
  stroke,
  uid,
} from '../test-support/fixtures';
import { createDocument } from './factories';
import { createUuidV7Generator, UUID_PATTERN } from './ids';
import { serializeDocument, toJson } from './serialize';
import type { CanvasDocument, CustomElement, Element } from './types';
import { validateDocument } from './validate';
import { must } from '../util/must';

const by = (...els: Element[]) => Object.fromEntries(els.map((e) => [e.id, e]));

function issues(doc: CanvasDocument): string[] {
  const r = validateDocument(doc);
  return r.ok ? [] : r.issues.map((i) => `${i.path}: ${i.message}`);
}

describe('validateDocument', () => {
  it('accepts the schema example document', () => {
    expect(validateDocument(schemaExampleDocument())).toEqual({ ok: true });
  });

  it('accepts a freshly created document', () => {
    const doc = createDocument({
      boardId: BOARD_ID,
      firstPageId: PAGE_ID,
      now: '2026-11-22T00:00:00Z',
    });
    expect(validateDocument(doc).ok).toBe(true);
  });

  it('§5.1 rejects empty, duplicate or mismatched pageOrder', () => {
    const d = schemaExampleDocument();
    expect(issues({ ...d, pageOrder: [] }).join()).toMatch(/^\/pageOrder: /);
    expect(issues({ ...d, pageOrder: [PAGE_ID, PAGE_ID] }).join()).toMatch(/duplicates page/);
    expect(issues({ ...d, pageOrder: [uid('nope')] }).join()).toMatch(
      /is not in pages.*must list page/,
    );
  });

  it('§5.2 rejects unknown pages and bad group references', () => {
    const d = {
      ...schemaExampleDocument(),
      elements: by(stroke(uid('s1'), { pageId: uid('ghost') })),
    };
    expect(issues(d).join()).toMatch(new RegExp(`/pageId: page ${uid('ghost')} does not exist`));
    const notGroup = {
      ...schemaExampleDocument(),
      elements: by(rect(uid('a')), stroke(uid('b'), { groupId: uid('a') })),
    };
    expect(issues(notGroup).join()).toMatch(/is not a group element/);
  });

  it('§5.3 rejects element keys that differ from ids', () => {
    const d = { ...schemaExampleDocument(), elements: { [uid('wrong')]: stroke(uid('right')) } };
    expect(issues(d).join()).toMatch(
      new RegExp(`/elements/${uid('wrong')}/id: must equal its key`),
    );
  });

  it('§5.4 rejects duplicate indices on a page', () => {
    const d = {
      ...schemaExampleDocument(),
      elements: by(stroke(uid('a'), { index: 'a1' }), stroke(uid('b'), { index: 'a1' })),
    };
    expect(issues(d).join()).toMatch(/index a1 is already used on this page/);
  });

  it('§5.5 rejects bad colours and §4 value ranges', () => {
    const d = {
      ...schemaExampleDocument(),
      elements: by(
        stroke(uid('a'), { color: 'red' }),
        stroke(uid('b'), { size: 0 }),
        rect(uid('e'), { width: 0 }),
      ),
    };
    const msgs = issues(d).join('|');
    expect(msgs).toContain(`/elements/${uid('a')}/color: must be a #RRGGBB colour`);
    expect(msgs).toContain(`/elements/${uid('b')}/size: `);
    expect(msgs).toContain(`/elements/${uid('e')}/width: `);
  });

  it('§5.6 enforces the stroke point limit', () => {
    const big = stroke(uid('a'), {
      points: Array.from({ length: 5001 * 3 }, (_, i) => (i % 3 === 2 ? 0.5 : i)),
    });
    expect(issues({ ...schemaExampleDocument(), elements: by(big) }).join()).toContain(
      `/elements/${uid('a')}/points: `,
    );
  });
});

describe('serialisation', () => {
  it('round-trips the example document to deep equality', () => {
    const doc = schemaExampleDocument();
    expect(serializeDocument(doc)).toEqual(doc);
    expect(JSON.parse(toJson(doc))).toEqual(doc);
  });

  it('preserves unknown custom elements and never rounds their data', () => {
    const custom: CustomElement = {
      id: uid('c1'),
      type: 'custom',
      pageId: PAGE_ID,
      index: 'b0',
      x: 1.239,
      y: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      customType: 'future-plugin/thing',
      customVersion: 3,
      width: 10,
      height: 10,
      data: { precise: 0.123456, nested: { list: [1.11111] }, flag: true },
    };
    const doc = { ...schemaExampleDocument(), elements: by(custom) };
    const out = serializeDocument(doc).elements[uid('c1')] as CustomElement;
    expect(out.x).toBe(1.24);
    expect(out.data).toEqual(custom.data);
    expect(out.customType).toBe('future-plugin/thing');
    expect(validateDocument(doc).ok).toBe(true);
  });

  it('rounds element numbers to 2 dp', () => {
    const doc = {
      ...schemaExampleDocument(),
      elements: by(stroke(uid('a'), { x: 1.006, points: [0, 0, 0.555, 1.234, 5.678, 0.5] })),
    };
    const out = must(serializeDocument(doc).elements[uid('a')]);
    expect(out.x).toBe(1.01);
    expect((out as { points: number[] }).points).toEqual([0, 0, 0.56, 1.23, 5.68, 0.5]);
  });

  it('keeps rotation at full precision (CR-A2-2)', () => {
    const fifteen = Math.PI / 12;
    const doc = {
      ...schemaExampleDocument(),
      elements: by(stroke(uid('a'), { rotation: fifteen, x: 1.006 })),
    };
    const out = must(serializeDocument(doc).elements[uid('a')]);
    expect(out.rotation).toBe(fifteen);
    expect(out.x).toBe(1.01);
  });
});

describe('uuid v7', () => {
  it('produces RFC 9562 v7 ids with the timestamp prefix, monotonic within a millisecond', () => {
    const gen = createUuidV7Generator({ now: () => 0x0193a0b27c1e, random: (b) => b.fill(0xab) });
    const a = gen();
    const b = gen();
    expect(a).toMatch(UUID_PATTERN);
    expect(a.startsWith('0193a0b2-7c1e-7')).toBe(true);
    expect(b > a).toBe(true);
  });

  it('uses the platform CSPRNG by default', () => {
    const gen = createUuidV7Generator();
    const ids = new Set(Array.from({ length: 1000 }, gen));
    expect(ids.size).toBe(1000);
    for (const id of ids) expect(id).toMatch(UUID_PATTERN);
  });
});
