import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineCore } from '../engine-core';
import type { CanvasDocument } from '../model/types';
import {
  BOARD_ID,
  PAGE_ID,
  emptyDocument,
  schemaExampleDocument,
  sequentialIds,
  testGeometry,
} from '../test-support/fixtures';
import { must } from '../util/must';
import { FakeAdapter, MemoryRecoveryStore } from '../test-support/persistence-doubles';
import { migrateDocument, runMigrations, type DocumentMigration } from './migrate';
import { openBoard, sameContent } from './open-board';
import { PersistenceSession } from './persistence-session';
import { PersistenceError } from './types';

const titled = (title: string): CanvasDocument => {
  const d = emptyDocument();
  return { ...d, pages: { [PAGE_ID]: { ...must(d.pages[PAGE_ID]), title } } };
};

describe('migrateDocument (migration hook on load)', () => {
  it('passes a current, valid document through unchanged', () => {
    const doc = emptyDocument();
    expect(migrateDocument(doc)).toEqual({ doc, migratedFrom: null });
  });

  it('runs the injected chain in order, without mutating the input', () => {
    const doc = emptyDocument();
    const raw = { ...doc, schemaVersion: 1, a: [] as string[] };
    const step = (from: number): DocumentMigration => ({
      from,
      migrate: (d) => ({ ...d, schemaVersion: from + 1, a: [...(d.a as string[]), `v${from}`] }),
    });
    const out = runMigrations(raw, [step(2), step(1)], 3);
    expect(out.migratedFrom).toBe(1);
    expect(out.doc).toMatchObject({ schemaVersion: 3, a: ['v1', 'v2'] });
    expect(raw.a).toEqual([]);
  });

  it('rejects a newer schemaVersion than this app supports (schema-version)', () => {
    expect(() => migrateDocument({ ...emptyDocument(), schemaVersion: 2 })).toThrow(
      expect.objectContaining({ kind: 'schema-version' }),
    );
  });

  it('rejects a version with no migration step (schema-version)', () => {
    expect(() => runMigrations({ schemaVersion: 1 }, [], 3)).toThrow(
      expect.objectContaining({ kind: 'schema-version', message: expect.stringContaining('v1') }),
    );
  });

  it('rejects a step that does not produce the next version', () => {
    const bad: DocumentMigration = { from: 1, migrate: (d) => ({ ...d }) };
    expect(() => runMigrations({ schemaVersion: 1 }, [bad], 2)).toThrow(
      /produced schemaVersion 1/u,
    );
  });

  it('rejects duplicate steps, non-objects and a missing schemaVersion', () => {
    const step: DocumentMigration = { from: 1, migrate: (d) => d };
    expect(() => runMigrations({ schemaVersion: 1 }, [step, step], 2)).toThrow(/Duplicate/u);
    for (const raw of [null, 'doc', [], { boardId: BOARD_ID }, { schemaVersion: 1.5 }])
      expect(() => migrateDocument(raw)).toThrow(expect.objectContaining({ kind: 'invalid' }));
  });

  it('rejects a document that fails the schema after migration (invalid)', () => {
    expect(() => migrateDocument({ ...emptyDocument(), pageOrder: ['nope'] })).toThrow(
      expect.objectContaining({ kind: 'invalid' }),
    );
  });
});

describe('openBoard and the recovery offer', () => {
  let adapter: FakeAdapter;
  let recovery: MemoryRecoveryStore;
  const SERVER_REV = 7;

  beforeEach(() => {
    adapter = new FakeAdapter(titled('server'), SERVER_REV);
    recovery = new MemoryRecoveryStore();
  });

  const open = (extra: Parameters<typeof openBoard>[0] extends infer O ? Partial<O> : never = {}) =>
    openBoard({ boardId: BOARD_ID, adapter, recovery, ...extra });

  it('opens from the server with no offer when there is no local copy', async () => {
    const opened = await open();
    expect(opened.recovery).toBeNull();
    expect(opened.server).toMatchObject({ revision: SERVER_REV, migratedFrom: null });
    expect(opened.startFromServer()).toEqual({
      boardId: BOARD_ID,
      doc: opened.server.doc,
      revision: SERVER_REV,
      unsaved: false,
      conflict: null,
    });
  });

  it('runs the migration hook on load and refuses documents it cannot migrate', async () => {
    const migrate = vi.fn((d: Record<string, unknown>) => d);
    await open({ migrations: [{ from: 1, migrate }] });
    expect(migrate).not.toHaveBeenCalled(); // v1 is current: nothing to run
    adapter.serverDoc = { ...titled('server'), schemaVersion: 2 };
    await expect(open()).rejects.toMatchObject({ kind: 'schema-version' });
    adapter.serverDoc = { ...titled('server'), pageOrder: [] };
    await expect(open()).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('propagates a load failure and never opens from local recovery alone', async () => {
    await recovery.write({
      boardId: BOARD_ID,
      doc: titled('local'),
      baseRevision: SERVER_REV,
      savedAt: 1,
    });
    adapter.load = () => Promise.reject(new PersistenceError('offline', 'Failed to fetch'));
    await expect(open()).rejects.toMatchObject({ kind: 'offline' });
    expect(recovery.records.has(BOARD_ID)).toBe(true);
  });

  it('offers a local copy based on the current revision; restoring makes it unsaved', async () => {
    await recovery.write({
      boardId: BOARD_ID,
      doc: titled('local'),
      baseRevision: SERVER_REV,
      savedAt: 42,
    });
    const opened = await open();
    expect(opened.recovery).toEqual({
      savedAt: 42,
      baseRevision: SERVER_REV,
      serverRevision: SERVER_REV,
      basedOnCurrent: true,
      unusable: null,
    });
    expect(() => opened.startFromServer()).toThrow(/restoreRecovery\(\) or discardRecovery\(\)/u);
    const start = opened.restoreRecovery();
    expect(start).toMatchObject({ revision: SERVER_REV, unsaved: true, conflict: null });
    expect(start.doc.pages[PAGE_ID]?.title).toBe('local');
  });

  it('restoring a local copy older than the server opens in conflict (never overwrites)', async () => {
    await recovery.write({ boardId: BOARD_ID, doc: titled('local'), baseRevision: 3, savedAt: 42 });
    const opened = await open();
    expect(opened.recovery?.basedOnCurrent).toBe(false);
    const start = opened.restoreRecovery();
    expect(start.revision).toBe(3);
    expect(start.conflict).toEqual({ reason: 'stale-recovery', currentRevision: SERVER_REV });
  });

  it('edits after a stale restore stay marked stale in recovery (never offered as current)', async () => {
    vi.useFakeTimers();
    try {
      await recovery.write({
        boardId: BOARD_ID,
        doc: titled('local'),
        baseRevision: 3,
        savedAt: 1,
      });
      const start = (await open()).restoreRecovery();
      const core = new EngineCore(start.doc, testGeometry, sequentialIds());
      const session = new PersistenceSession(core, start, { adapter, recovery });
      core.commands.updatePage(PAGE_ID, { title: 'more local' });
      await vi.advanceTimersByTimeAsync(1000);
      expect(recovery.records.get(BOARD_ID)).toMatchObject({ doc: core.doc, baseRevision: 3 });
      await session.dispose();
      expect((await open()).recovery?.basedOnCurrent).toBe(false);
      expect(adapter.saves).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('discarding deletes the local copy and opens the server copy', async () => {
    await recovery.write({
      boardId: BOARD_ID,
      doc: titled('local'),
      baseRevision: SERVER_REV,
      savedAt: 1,
    });
    const opened = await open();
    const start = await opened.discardRecovery();
    expect(start.doc.pages[PAGE_ID]?.title).toBe('server');
    expect(start.unsaved).toBe(false);
    expect(recovery.records.has(BOARD_ID)).toBe(false);
  });

  it('drops a local copy identical to the server copy (key order and rounding ignored)', async () => {
    const server = titled('same');
    adapter.serverDoc = server;
    const reordered = Object.fromEntries(Object.entries(server).reverse()) as unknown;
    await recovery.write({ boardId: BOARD_ID, doc: reordered, baseRevision: 3, savedAt: 1 });
    const opened = await open();
    expect(opened.recovery).toBeNull();
    expect(recovery.records.has(BOARD_ID)).toBe(false);
  });

  it('a local copy from a newer app version is offered as unusable; it can only be discarded', async () => {
    const doc = { ...titled('future'), schemaVersion: 2 };
    await recovery.write({ boardId: BOARD_ID, doc, baseRevision: SERVER_REV, savedAt: 1 });
    const opened = await open();
    expect(opened.recovery?.unusable?.kind).toBe('schema-version');
    expect(() => opened.restoreRecovery()).toThrow(PersistenceError);
    expect(recovery.records.has(BOARD_ID)).toBe(true);
    await opened.discardRecovery();
    expect(recovery.records.has(BOARD_ID)).toBe(false);
  });

  it('an unreadable recovery store is reported and the board opens from the server', async () => {
    recovery.failReads = true;
    const onRecoveryError = vi.fn();
    const opened = await open({ onRecoveryError });
    expect(opened.recovery).toBeNull();
    expect(onRecoveryError).toHaveBeenCalledWith(expect.any(Error));
  });

  it('works without a recovery store', async () => {
    const opened = await openBoard({ boardId: BOARD_ID, adapter });
    expect(opened.recovery).toBeNull();
  });

  it('sameContent compares what would be persisted (2 dp), not object identity', () => {
    const base = schemaExampleDocument();
    const id = must(Object.keys(base.elements)[0]);
    const nudged = (x: number): CanvasDocument => ({
      ...base,
      elements: { [id]: { ...must(base.elements[id]), x } },
    });
    expect(sameContent(titled('a'), titled('a'))).toBe(true);
    expect(sameContent(nudged(120.001), nudged(119.999))).toBe(true);
    expect(sameContent(nudged(120), nudged(120.5))).toBe(false);
    expect(sameContent(titled('a'), titled('b'))).toBe(false);
  });
});

describe('end to end with a fake server: crash, reopen, restore, save', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('edits made before a crash are offered, restored and saved on the same revision', async () => {
    const adapter = new FakeAdapter(titled('server'), 7);
    const recovery = new MemoryRecoveryStore();

    // Session 1: edit, the recovery copy is written within 1 s, then the tab dies before saving.
    const start1 = (await openBoard({ boardId: BOARD_ID, adapter, recovery })).startFromServer();
    const core1 = new EngineCore(start1.doc, testGeometry, sequentialIds());
    const session1 = new PersistenceSession(core1, start1, { adapter, recovery });
    core1.commands.updatePage(PAGE_ID, { title: 'unsaved work' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(adapter.saves).toHaveLength(0);
    expect(recovery.records.get(BOARD_ID)?.doc).toBe(core1.doc); // written before the "crash"
    const writes = recovery.writes;
    await session1.dispose(); // stands in for the dead tab's timers; writes nothing new
    expect(recovery.writes).toBe(writes);

    // Session 2: the local copy is offered and restored, then autosaved with If-Match 7.
    const opened = await openBoard({ boardId: BOARD_ID, adapter, recovery });
    expect(opened.recovery?.basedOnCurrent).toBe(true);
    const start2 = opened.restoreRecovery();
    const core2 = new EngineCore(start2.doc, testGeometry, sequentialIds());
    const session2 = new PersistenceSession(core2, start2, { adapter, recovery });
    await vi.advanceTimersByTimeAsync(2000);
    expect(adapter.saves.at(-1)?.baseRevision).toBe(7);
    adapter.confirm();
    await vi.advanceTimersByTimeAsync(0);
    expect(session2.getState().status).toBe('saved');
    expect((adapter.serverDoc as CanvasDocument).pages[PAGE_ID]?.title).toBe('unsaved work');
    expect(recovery.records.has(BOARD_ID)).toBe(false);
  });
});
