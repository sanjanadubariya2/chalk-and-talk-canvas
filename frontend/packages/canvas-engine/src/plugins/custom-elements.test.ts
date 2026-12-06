// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CommandError } from '../commands/commands';
import { EngineCore } from '../engine-core';
import type { CustomElement } from '../model/types';
import { docWith, PAGE_ID, testGeometry, uid } from '../test-support/fixtures';
import { resolveCustom } from './custom-elements';
import type { CustomElementModel, DataParseResult, PluginCatalog } from './plugin-api';

interface Dial {
  value: number;
  max: number;
}

const dialModel: CustomElementModel<Dial> = {
  customType: 'sample/dial',
  version: 2,
  dataSchema: {
    safeParse(data: unknown): DataParseResult<Dial> {
      const d = data as Partial<Dial> | null;
      return typeof d?.value === 'number' && typeof d.max === 'number' && d.value <= d.max
        ? { success: true, data: { value: d.value, max: d.max } }
        : { success: false, error: { issues: [{ path: ['value'], message: 'out of range' }] } };
    },
  },
  migrate: (data, from) => (from === 1 ? { ...(data as object), max: 10 } : data),
};

function catalog(models: CustomElementModel[] = []) {
  const map = new Map(models.map((m) => [m.customType, m]));
  const listeners = new Set<() => void>();
  const cat: PluginCatalog & { register(m: CustomElementModel): void; remove(t: string): void } = {
    elementModel: (t) => map.get(t),
    snapProviders: () => [],
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    register(m) {
      map.set(m.customType, m);
      for (const l of listeners) l();
    },
    remove(t) {
      map.delete(t);
      for (const l of listeners) l();
    },
  };
  return cat;
}

function dial(name: string, over: Partial<CustomElement> = {}): CustomElement {
  return {
    id: uid(name),
    type: 'custom',
    pageId: PAGE_ID,
    index: 'a0',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: 'sample/dial',
    customVersion: 2,
    data: { value: 3, max: 10 },
    ...over,
  };
}

const engine = (els: CustomElement[], cat: PluginCatalog) =>
  new EngineCore(docWith(...els), { ...testGeometry, plugins: cat }, () => uid('new'));

describe('custom element status (plugin-api.md §4)', () => {
  it('classifies ready, unknown, newer and invalid elements', () => {
    expect(resolveCustom(dial('a'), dialModel)).toMatchObject({ kind: 'ready' });
    expect(resolveCustom(dial('a'), undefined)).toEqual({ kind: 'unknown' });
    expect(resolveCustom(dial('a', { customVersion: 3 }), dialModel)).toMatchObject({
      kind: 'newer',
    });
    expect(resolveCustom(dial('a', { data: { value: 30, max: 10 } }), dialModel)).toMatchObject({
      kind: 'invalid',
      issues: [{ path: ['value'], message: 'out of range' }],
    });
  });

  it('migrates older data in memory; a failing or missing migration makes it invalid', () => {
    const old = dial('a', { customVersion: 1, data: { value: 3 } });
    const s = resolveCustom(old, dialModel);
    expect(s).toMatchObject({
      kind: 'ready',
      element: { customVersion: 2, data: { value: 3, max: 10 } },
      migratedData: { value: 3, max: 10 },
    });
    const noMigration: CustomElementModel<Dial> = {
      customType: dialModel.customType,
      version: dialModel.version,
      dataSchema: dialModel.dataSchema,
    };
    expect(resolveCustom(old, noMigration)).toMatchObject({
      kind: 'invalid',
    });
    const throwing = {
      ...dialModel,
      migrate: () => {
        throw new Error('boom');
      },
    };
    expect(resolveCustom(old, throwing)).toMatchObject({ kind: 'invalid' });
  });

  it('a throwing validator makes the element invalid instead of breaking the engine', () => {
    const bad = {
      ...dialModel,
      dataSchema: {
        safeParse: () => {
          throw new Error('bug');
        },
      },
    };
    expect(resolveCustom(dial('a'), bad)).toMatchObject({ kind: 'invalid' });
  });
});

describe('EngineCore with plugins', () => {
  it('persists migrations on load, outside undo history', () => {
    const e = engine([dial('a', { customVersion: 1, data: { value: 3 } })], catalog([dialModel]));
    expect(e.doc.elements[uid('a')]).toMatchObject({
      customVersion: 2,
      data: { value: 3, max: 10 },
    });
    expect(e.commands.history.canUndo()).toBe(false);
  });

  it('validates data on insert and on data changes (fatal, nothing changes)', () => {
    const e = engine([], catalog([dialModel]));
    expect(() =>
      e.commands.insertElements([dial('bad', { data: { value: 30, max: 10 } })]),
    ).toThrow(CommandError);
    expect(() => e.commands.insertElements([dial('old', { customVersion: 1 })])).toThrow(
      /must be 2/u,
    );
    expect(Object.keys(e.doc.elements)).toEqual([]);

    e.commands.insertElements([dial('a')]);
    const before = e.doc;
    expect(() =>
      e.commands.updateElements([{ id: uid('a'), changes: { data: { value: 99, max: 10 } } }]),
    ).toThrow(/elements\/.*\/data\/value: out of range/u);
    expect(e.doc).toBe(before);
    e.commands.updateElements([{ id: uid('a'), changes: { data: { value: 5, max: 10 } } }]);
    expect(e.doc.elements[uid('a')]).toMatchObject({ data: { value: 5 } });
  });

  it('keeps invalid, unknown and newer elements; they move but their data cannot change', () => {
    const invalid = dial('inv', { data: { value: 30, max: 10 } });
    const unknown = dial('unk', { index: 'a1', customType: 'other/thing', data: { any: true } });
    const newer = dial('new', { index: 'a2', customVersion: 7, data: { future: 1 } });
    const e = engine([invalid, unknown, newer], catalog([dialModel]));
    expect(e.customStatus(must(e.doc.elements[invalid.id]) as CustomElement)).toMatchObject({
      kind: 'invalid',
    });
    expect(e.customStatus(must(e.doc.elements[unknown.id]) as CustomElement)).toEqual({
      kind: 'unknown',
    });
    expect(e.customStatus(must(e.doc.elements[newer.id]) as CustomElement)).toMatchObject({
      kind: 'newer',
    });
    expect(e.doc.elements[invalid.id]).toEqual(invalid);

    for (const id of [invalid.id, unknown.id, newer.id]) {
      e.commands.updateElements([{ id, changes: { x: 50 } }]);
      expect(e.doc.elements[id]).toMatchObject({ x: 50 });
    }
    expect(() => e.commands.updateElements([{ id: unknown.id, changes: { data: {} } }])).toThrow(
      /not registered/u,
    );
    expect(() => e.commands.updateElements([{ id: newer.id, changes: { data: {} } }])).toThrow(
      /newer version/u,
    );
    // Deleting and undoing restores an unknown element unchanged (preserved, schema §1.5).
    e.commands.deleteElements([unknown.id]);
    e.commands.undo();
    expect(e.doc.elements[unknown.id]).toMatchObject({ data: { any: true } });
  });

  it('a late registration migrates, re-indexes and notifies; unregistering makes it unknown', () => {
    const cat = catalog();
    const e = engine([dial('a', { customVersion: 1, data: { value: 3 }, x: 0 })], cat);
    const element = () => must(e.doc.elements[uid('a')]) as CustomElement;
    expect(e.customStatus(element())).toEqual({ kind: 'unknown' });
    let notified = 0;
    e.onPluginsChange(() => notified++);

    // A plugin whose bounds extend past the element box: the index must pick them up.
    cat.register({
      ...dialModel,
      getBounds: (el) => ({ x: el.x, y: el.y, width: 300, height: 100 }),
    });
    expect(notified).toBe(1);
    expect(element()).toMatchObject({ customVersion: 2, data: { value: 3, max: 10 } });
    expect(e.commands.history.canUndo()).toBe(false);
    expect(e.visibleIds(PAGE_ID, { x: 250, y: 10, width: 10, height: 10 })).toEqual([uid('a')]);

    cat.remove('sample/dial');
    expect(notified).toBe(2);
    expect(e.customStatus(element())).toEqual({ kind: 'unknown' });
  });

  it('hit-tests through the plugin, with the point relative to x, y (§4.1)', () => {
    const ring: CustomElementModel<Dial> = {
      ...dialModel,
      hitTest: (_el, p) => {
        const d = Math.hypot(p.x - 50, p.y - 50);
        return d >= 40 && d <= 50;
      },
    };
    const e = engine([dial('a', { x: 1000, y: 500 })], catalog([ring]));
    expect(e.elementAt(PAGE_ID, { x: 1050, y: 550 }, 0)).toBeNull(); // the hole
    expect(e.elementAt(PAGE_ID, { x: 1095, y: 550 }, 0)?.id).toBe(uid('a'));
  });
});

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('missing');
  return v;
}
