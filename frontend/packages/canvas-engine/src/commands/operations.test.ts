// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { EngineCore } from '../engine-core';
import type { CanvasDocument, CustomElement, Element, GroupElement } from '../model/types';
import { LIMITS } from '../model/types';
import { pageElementsInOrder } from '../ordering/fractional-order';
import type { CustomElementModel, PluginCatalog } from '../plugins/plugin-api';
import {
  PAGE_ID,
  docWith,
  makeEngine,
  rect,
  sequentialIds,
  testGeometry,
  text,
  uid,
} from '../test-support/fixtures';
import { must } from '../util/must';
import { CommandError, checkInvariants } from './commands';
import type { ElementOperation } from './operations';

const PAGE_2 = uid('page2');

function twoPages(...elements: Element[]): CanvasDocument {
  const d = docWith(...elements);
  const first = must(d.pages[PAGE_ID]);
  return {
    ...d,
    pages: { ...d.pages, [PAGE_2]: { ...first, id: PAGE_2, title: 'Second' } },
    pageOrder: [PAGE_ID, PAGE_2],
  };
}

function group(name: string, over: Partial<GroupElement> = {}): GroupElement {
  return {
    id: uid(name),
    type: 'group',
    pageId: PAGE_ID,
    index: 'a0',
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    ...over,
  };
}

/** Expect a typed rejection that changes neither the document nor the history. */
function expectRejected(
  engine: EngineCore,
  run: () => unknown,
  code: CommandError['code'],
  path?: RegExp,
): CommandError {
  const before = engine.doc;
  const canUndo = engine.commands.history.canUndo();
  const undoLabel = engine.commands.history.undoLabel();
  let caught: unknown;
  try {
    run();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(CommandError);
  const err = caught as CommandError;
  expect(err.code).toBe(code);
  if (path) expect(err.issues.map((i) => i.path).join('\n')).toMatch(path);
  expect(engine.doc).toBe(before);
  expect(engine.commands.history.canUndo()).toBe(canUndo);
  expect(engine.commands.history.undoLabel()).toBe(undoLabel);
  return err;
}

const insert = (element: Element): ElementOperation => ({ op: 'insert', element });

describe('applyOperations: one undo step', () => {
  it('applies insert, update and delete as one undo step, and undo/redo restore exactly', () => {
    const engine = makeEngine(docWith(rect(uid('a'), { index: 'a1' }), rect(uid('b'))));
    const before = engine.doc;
    const result = engine.applyOperations(PAGE_ID, [
      insert(rect(uid('n1'), { index: 'zz' })),
      { op: 'update', id: uid('a'), patch: { x: 40, fill: { color: '#FF0000' } } },
      { op: 'delete', id: uid('b') },
    ]);
    expect(result.inserted).toEqual([uid('n1')]);
    expect(engine.doc.elements[uid('a')]).toMatchObject({ x: 40, fill: { color: '#FF0000' } });
    expect(engine.doc.elements[uid('b')]).toBeUndefined();
    expect(engine.commands.history.undoLabel()).toBe('Apply changes');
    const after = engine.doc;

    expect(engine.commands.undo()).toBe(true);
    expect(engine.doc).toEqual(before);
    expect(engine.commands.history.canUndo()).toBe(false); // exactly one step
    expect(engine.commands.redo()).toBe(true);
    expect(engine.doc).toEqual(after);
  });

  it('uses the given undo label and notifies listeners once', () => {
    const engine = makeEngine(docWith(rect(uid('a'))));
    let notifications = 0;
    engine.store.subscribe(() => notifications++);
    engine.applyOperations(PAGE_ID, [insert(rect(uid('n1'))), insert(rect(uid('n2')))], {
      label: 'Insert suggestion',
    });
    expect(notifications).toBe(1);
    expect(engine.commands.history.undoLabel()).toBe('Insert suggestion');
  });

  it('records nothing for a batch that changes nothing (idempotent delete)', () => {
    const engine = makeEngine(docWith(rect(uid('a'))));
    const before = engine.doc;
    expect(engine.applyOperations(PAGE_ID, [{ op: 'delete', id: uid('gone') }])).toEqual({
      inserted: [],
    });
    expect(engine.doc).toBe(before);
    expect(engine.commands.history.canUndo()).toBe(false);
  });

  it('rejects a batch during a live edit', () => {
    const engine = makeEngine(docWith(rect(uid('a'))));
    const live = engine.commands.beginLiveEdit();
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, [insert(rect(uid('n')))]),
      'invalid',
    );
    live.cancel();
  });
});

describe('applyOperations: re-keying and selection', () => {
  it('re-keys inserts above the top element in operation order, ignoring incoming indexes', () => {
    const engine = makeEngine(
      docWith(rect(uid('a'), { index: 'a5' }), rect(uid('b'), { index: 'a9' })),
    );
    engine.applyOperations(PAGE_ID, [
      insert(rect(uid('n1'), { index: 'a0' })), // would collide below the existing content
      insert(rect(uid('n2'), { index: 'a5' })), // collides with `a`
      insert(rect(uid('n3'), { index: 'a1' })),
    ]);
    const order = pageElementsInOrder(engine.doc.elements, PAGE_ID).map((e) => e.id);
    expect(order).toEqual([uid('a'), uid('b'), uid('n1'), uid('n2'), uid('n3')]);
  });

  it('keeps an inserted group and its members contiguous, the group just below them', () => {
    const engine = makeEngine(docWith(rect(uid('a'), { index: 'a5' })));
    const g = uid('g');
    const result = engine.applyOperations(PAGE_ID, [
      insert(rect(uid('m1'), { groupId: g })), // member before its group in operation order
      insert(rect(uid('solo'))),
      insert(group('g')),
      insert(rect(uid('m2'), { groupId: g })),
    ]);
    const order = pageElementsInOrder(engine.doc.elements, PAGE_ID).map((e) => e.id);
    expect(order).toEqual([uid('a'), g, uid('m1'), uid('m2'), uid('solo')]);
    expect(result.inserted).toEqual([uid('solo'), g]); // top-level only, operation order
  });

  it('selects the inserted top-level elements, or nothing when selectInserted is false', () => {
    const engine = makeEngine(docWith(rect(uid('a'))));
    engine.selection.set([uid('a')]);
    const g = uid('g');
    engine.applyOperations(PAGE_ID, [
      insert(group('g')),
      insert(rect(uid('m1'), { groupId: g })),
      insert(rect(uid('m2'), { groupId: g })),
      insert(text(uid('t'))),
    ]);
    expect([...engine.selection.get()].sort()).toEqual([g, uid('t')].sort());

    engine.selection.set([uid('a')]);
    engine.applyOperations(PAGE_ID, [insert(rect(uid('n')))], { selectInserted: false });
    expect([...engine.selection.get()]).toEqual([uid('a')]);
  });

  it('selects the existing group when a member is inserted into it', () => {
    const g = uid('g');
    const engine = makeEngine(
      docWith(group('g', { index: 'a1' }), rect(uid('m1'), { groupId: g, index: 'a2' })),
    );
    engine.applyOperations(PAGE_ID, [insert(rect(uid('m2'), { groupId: g }))]);
    expect([...engine.selection.get()]).toEqual([g]);
  });

  it('drops the inserted selection on undo (pruned with the elements)', () => {
    const engine = makeEngine(docWith(rect(uid('a'))));
    engine.applyOperations(PAGE_ID, [insert(rect(uid('n')))]);
    expect(engine.selection.has(uid('n'))).toBe(true);
    engine.commands.undo();
    expect(engine.selection.get().size).toBe(0);
  });

  it('does not alias the caller objects', () => {
    const engine = makeEngine(docWith());
    const el = rect(uid('n'));
    engine.applyOperations(PAGE_ID, [insert(el)]);
    (el as { x: number }).x = 999;
    expect(must(engine.doc.elements[uid('n')]).x).toBe(0);
  });
});

describe('applyOperations: update patches', () => {
  it('removes an optional field with null and nulls a nullable one', () => {
    const label = { paragraphs: [{ runs: [{ text: 'A' }] }] };
    const engine = makeEngine(docWith(rect(uid('a'), { label, fill: { color: '#00FF00' } })));
    engine.applyOperations(PAGE_ID, [
      { op: 'update', id: uid('a'), patch: { label: null, fill: null } },
    ]);
    const a = must(engine.doc.elements[uid('a')]);
    expect('label' in a).toBe(false);
    expect(a).toMatchObject({ fill: null });
  });

  it('rejects id, type and pageId in a patch, unknown fields and an invalid result', () => {
    const engine = makeEngine(twoPages(rect(uid('a'))));
    const upd = (patch: Record<string, unknown>): ElementOperation[] => [
      { op: 'update', id: uid('a'), patch },
    ];
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, upd({ id: uid('z') })),
      'invalid',
      /patch\/id/,
    );
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, upd({ type: 'text' })),
      'invalid',
      /patch\/type/,
    );
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, upd({ pageId: PAGE_2 })),
      'invalid',
      /patch\/pageId/,
    );
    expectRejected(engine, () => engine.applyOperations(PAGE_ID, upd({ bogus: 1 })), 'invalid');
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, upd({ opacity: 4 })),
      'invalid',
      /opacity/,
    );
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, upd({ width: null })),
      'invalid',
      /width/,
    );
    expectRejected(
      engine,
      () =>
        engine.applyOperations(
          PAGE_ID,
          upd(JSON.parse('{"__proto__": {"x": 5}}') as Record<string, unknown>),
        ),
      'invalid',
      /__proto__/,
    );
  });

  it('applies an update to an element inserted earlier in the same batch', () => {
    const engine = makeEngine(docWith());
    engine.applyOperations(PAGE_ID, [
      insert(rect(uid('n'))),
      { op: 'update', id: uid('n'), patch: { x: 12 } },
    ]);
    expect(must(engine.doc.elements[uid('n')]).x).toBe(12);
  });
});

describe('applyOperations: invariant 2 (groupId)', () => {
  const g = uid('g');
  const grouped = () =>
    makeEngine(
      docWith(
        group('g', { index: 'a1' }),
        rect(uid('m1'), { groupId: g, index: 'a2' }),
        rect(uid('m2'), { groupId: g, index: 'a3' }),
        rect(uid('x'), { index: 'a4' }),
      ),
    );

  it('deleting a group deletes its members', () => {
    const engine = grouped();
    engine.applyOperations(PAGE_ID, [{ op: 'delete', id: g }]);
    expect(Object.keys(engine.doc.elements)).toEqual([uid('x')]);
    engine.commands.undo();
    expect(engine.doc.elements[uid('m1')]?.groupId).toBe(g);
  });

  it('deleting the last members deletes the group', () => {
    const engine = grouped();
    engine.applyOperations(PAGE_ID, [
      { op: 'delete', id: uid('m1') },
      { op: 'delete', id: uid('m2') },
    ]);
    expect(Object.keys(engine.doc.elements)).toEqual([uid('x')]);
  });

  it('rejects an update that points groupId at a missing or non-group element', () => {
    const engine = grouped();
    expectRejected(
      engine,
      () =>
        engine.applyOperations(PAGE_ID, [
          { op: 'update', id: uid('x'), patch: { groupId: uid('nope') } },
        ]),
      'invalid',
      /groupId/,
    );
    expectRejected(
      engine,
      () =>
        engine.applyOperations(PAGE_ID, [
          { op: 'update', id: uid('x'), patch: { groupId: uid('m1') } },
        ]),
      'invalid',
      /groupId/,
    );
  });

  it('rejects an insert whose group is missing, and accepts one into an existing group', () => {
    const engine = grouped();
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, [insert(rect(uid('n'), { groupId: uid('nope') }))]),
      'invalid',
      /groupId/,
    );
    engine.applyOperations(PAGE_ID, [insert(rect(uid('n'), { groupId: g }))]);
    expect(engine.doc.elements[uid('n')]?.groupId).toBe(g);
  });

  it('rejects a batch that deletes a group while another operation keeps a member in it', () => {
    const engine = grouped();
    expectRejected(
      engine,
      () =>
        engine.applyOperations(PAGE_ID, [
          { op: 'delete', id: g },
          insert(rect(uid('n'), { groupId: g })),
        ]),
      'invalid',
      /groupId/,
    );
  });

  it('checkInvariants reports a member left pointing at a deleted group', () => {
    const doc = docWith(rect(uid('m1'), { groupId: g, index: 'a2' }));
    const changes = { elements: new Set([g]), pages: new Set<string>(), pageOrder: false };
    expect(checkInvariants(doc, changes)).toEqual([
      { path: `/elements/${uid('m1')}/groupId`, message: `"${g}" is not a group` },
    ]);
  });
});

describe('applyOperations: bounded to one page and LIMITS', () => {
  it('rejects an insert on another page', () => {
    const engine = makeEngine(twoPages());
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, [insert(rect(uid('n'), { pageId: PAGE_2 }))]),
      'invalid',
      /element\/pageId/,
    );
  });

  it('rejects an update or delete of an element on another page', () => {
    const engine = makeEngine(twoPages(rect(uid('o'), { pageId: PAGE_2 })));
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, [{ op: 'update', id: uid('o'), patch: { x: 1 } }]),
      'invalid',
      /operations\/0\/id/,
    );
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, [{ op: 'delete', id: uid('o') }]),
      'invalid',
      /operations\/0\/id/,
    );
  });

  it('rejects an unknown page', () => {
    const engine = makeEngine(docWith());
    expectRejected(engine, () => engine.applyOperations(uid('nope'), []), 'not-found');
  });

  it('rejects a batch that would exceed the per-page element limit', () => {
    const elements = Array.from({ length: LIMITS.maxElementsPerPage - 1 }, (_, i) =>
      rect(`0193a0b2-0000-7000-8000-${i.toString(16).padStart(12, '0')}`, {
        index: `a${i.toString(36).padStart(4, '0')}`,
      }),
    );
    const engine = makeEngine(docWith(...elements));
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, [insert(rect(uid('n1'))), insert(rect(uid('n2')))]),
      'limit',
    );
    // A delete in the same batch makes room.
    engine.applyOperations(PAGE_ID, [
      { op: 'delete', id: must(elements[0]).id },
      insert(rect(uid('n1'))),
      insert(rect(uid('n2'))),
    ]);
    expect(Object.keys(engine.doc.elements)).toHaveLength(LIMITS.maxElementsPerPage);
  });

  it('rejects a batch that would exceed the document size limit', () => {
    const engine = makeEngine(docWith());
    const big: CustomElement = {
      id: uid('big'),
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
      customType: 'unknown/blob', // unregistered: preserved, data unchecked
      customVersion: 1,
      data: { blob: 'x'.repeat(LIMITS.maxDocumentBytes) },
    };
    expectRejected(engine, () => engine.applyOperations(PAGE_ID, [insert(big)]), 'limit');
  });
});

describe('applyOperations: untrusted input never crashes', () => {
  const engine = makeEngine(docWith(rect(uid('a'))));
  const cyclic: Record<string, unknown> = { ...rect(uid('cyc')) };
  cyclic.self = cyclic;
  const cases: [string, unknown, CommandError['code']][] = [
    ['not an array', { op: 'insert' }, 'invalid'],
    ['null operation', [null], 'invalid'],
    ['unknown op', [{ op: 'replace', id: uid('a') }], 'invalid'],
    ['insert without element', [{ op: 'insert' }], 'invalid'],
    ['insert of a primitive', [{ op: 'insert', element: 7 }], 'invalid'],
    [
      'insert with a non-UUID id',
      [{ op: 'insert', element: { ...rect(uid('n')), id: 'x' } }],
      'invalid',
    ],
    [
      'insert of an invalid element',
      [{ op: 'insert', element: { ...rect(uid('n')), color: 5 } }],
      'invalid',
    ],
    [
      'insert with NaN',
      [{ op: 'insert', element: { ...rect(uid('n')), x: Number.NaN } }],
      'invalid',
    ],
    ['insert of a cyclic object', [{ op: 'insert', element: cyclic }], 'invalid'],
    ['insert of an existing id', [insert(rect(uid('a')))], 'conflict'],
    ['the same id inserted twice', [insert(rect(uid('n'))), insert(rect(uid('n')))], 'conflict'],
    [
      're-insert of a deleted id',
      [{ op: 'delete', id: uid('a') }, insert(rect(uid('a')))],
      'conflict',
    ],
    ['update of a missing element', [{ op: 'update', id: uid('nope'), patch: {} }], 'not-found'],
    ['update with a non-object patch', [{ op: 'update', id: uid('a'), patch: [1] }], 'invalid'],
    ['delete with a numeric id', [{ op: 'delete', id: 3 }], 'invalid'],
  ];
  it.each(cases)('%s → CommandError', (_name, ops, code) => {
    expectRejected(
      engine,
      () => engine.applyOperations(PAGE_ID, ops as readonly ElementOperation[]),
      code,
    );
  });

  it('turns a throwing plugin validator into a typed rejection', () => {
    const model: CustomElementModel = {
      customType: 'sample/thrower',
      version: 1,
      dataSchema: {
        safeParse() {
          throw new Error('validator bug');
        },
      },
    };
    const catalog: PluginCatalog = {
      elementModel: (t) => (t === model.customType ? model : undefined),
      snapProviders: () => [],
      subscribe: () => () => undefined,
    };
    const e = new EngineCore(docWith(), { ...testGeometry, plugins: catalog }, sequentialIds());
    const el: CustomElement = {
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
      customType: model.customType,
      customVersion: 1,
      data: {},
    };
    expectRejected(e, () => e.applyOperations(PAGE_ID, [insert(el)]), 'invalid');
  });

  it('validates custom data through the plugin schema', () => {
    const model: CustomElementModel<{ n: number }> = {
      customType: 'sample/num',
      version: 1,
      dataSchema: {
        safeParse: (d: unknown) =>
          typeof (d as { n?: unknown } | null)?.n === 'number'
            ? { success: true, data: d as { n: number } }
            : {
                success: false,
                error: { issues: [{ path: ['n'], message: 'n must be a number' }] },
              },
      },
    };
    const catalog: PluginCatalog = {
      elementModel: (t) => (t === model.customType ? (model as CustomElementModel) : undefined),
      snapProviders: () => [],
      subscribe: () => () => undefined,
    };
    const e = new EngineCore(docWith(), { ...testGeometry, plugins: catalog }, sequentialIds());
    const el = (data: unknown): CustomElement => ({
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
      customType: model.customType,
      customVersion: 1,
      data,
    });
    expectRejected(
      e,
      () => e.applyOperations(PAGE_ID, [insert(el({ n: 'x' }))]),
      'invalid',
      /data/,
    );
    e.applyOperations(PAGE_ID, [insert(el({ n: 1 }))]);
    expectRejected(
      e,
      () =>
        e.applyOperations(PAGE_ID, [{ op: 'update', id: uid('c'), patch: { data: { n: 'y' } } }]),
      'invalid',
      /data/,
    );
  });
});
