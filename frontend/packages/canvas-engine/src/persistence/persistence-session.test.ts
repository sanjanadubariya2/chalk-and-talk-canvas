import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasDocument } from '../model/types';
import { BOARD_ID, PAGE_ID, emptyDocument, makeEngine, rect, uid } from '../test-support/fixtures';
import {
  FakeAdapter,
  FakeConnectivity,
  MemoryRecoveryStore,
  httpError,
} from '../test-support/persistence-doubles';
import { must } from '../util/must';
import type { SessionStart } from './open-board';
import {
  PersistenceSession,
  retryDelay,
  type PersistenceSessionOptions,
} from './persistence-session';
import { PersistenceError, type PersistenceEvent, type SaveStatus } from './types';

const REV = 5;

function setup(
  options: Partial<PersistenceSessionOptions> & { start?: Partial<SessionStart> } = {},
) {
  const { start: startOverrides, ...sessionOptions } = options;
  const doc = startOverrides?.doc ?? emptyDocument();
  const core = makeEngine(doc);
  const adapter = new FakeAdapter(doc, startOverrides?.revision ?? REV);
  const recovery = new MemoryRecoveryStore();
  const connectivity = new FakeConnectivity();
  const start: SessionStart = {
    boardId: BOARD_ID,
    doc: core.doc,
    revision: REV,
    unsaved: false,
    conflict: null,
    ...startOverrides,
  };
  const session = new PersistenceSession(core, start, {
    adapter,
    recovery,
    connectivity,
    backoff: { random: () => 1 },
    ...sessionOptions,
  });
  const statuses: SaveStatus[] = [session.getState().status];
  session.subscribe(() => {
    const s = session.getState().status;
    if (s !== statuses.at(-1)) statuses.push(s);
  });
  const events: PersistenceEvent[] = [];
  session.onEvent((e) => events.push(e));
  let n = 0;
  const edit = () => core.commands.updatePage(PAGE_ID, { title: `edit ${++n}` });
  return { core, adapter, recovery, connectivity, session, statuses, events, edit };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const status = (s: { session: PersistenceSession }) => s.session.getState().status;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('retryDelay', () => {
  it('doubles from the base up to the cap, with equal jitter', () => {
    const top = { baseMs: 1000, maxMs: 30_000, random: () => 1 };
    expect([1, 2, 3, 4, 5, 6, 7].map((a) => retryDelay(a, top))).toEqual([
      1000, 2000, 4000, 8000, 16000, 30000, 30000,
    ]);
    expect(retryDelay(3, { ...top, random: () => 0 })).toBe(2000);
    expect(retryDelay(3, { ...top, random: () => 0.5 })).toBe(3000);
  });
});

describe('PersistenceSession: autosave and status', () => {
  it('starts saved after a server load', () => {
    const s = setup();
    expect(s.session.getState()).toMatchObject({
      status: 'saved',
      revision: REV,
      hasUnsavedChanges: false,
      error: null,
      conflict: null,
    });
  });

  it('saved → unsaved → saving → saved, 2 s after the last change, with If-Match', async () => {
    const s = setup();
    s.edit();
    expect(status(s)).toBe('unsaved');
    expect(s.session.getState().hasUnsavedChanges).toBe(true);
    await tick(1999);
    expect(s.adapter.saves).toHaveLength(0);
    await tick(1);
    expect(s.adapter.saves).toHaveLength(1);
    expect(s.adapter.saves[0]?.baseRevision).toBe(REV);
    expect(s.adapter.saves[0]?.doc.pages[PAGE_ID]?.title).toBe('edit 1');
    expect(status(s)).toBe('saving');
    s.adapter.confirm();
    await tick(0);
    expect(s.session.getState()).toMatchObject({
      status: 'saved',
      revision: REV + 1,
      lastSavedAt: `rev-${REV + 1}`,
      hasUnsavedChanges: false,
    });
    expect(s.statuses).toEqual(['saved', 'unsaved', 'saving', 'saved']);
    expect(s.events).toEqual([{ type: 'saved', revision: REV + 1, updatedAt: `rev-${REV + 1}` }]);
  });

  it('never reports saved before the server confirms', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    await tick(60_000);
    expect(status(s)).toBe('saving');
    expect(s.statuses.filter((x) => x === 'saved')).toHaveLength(1); // the initial load only
  });

  it('restarts the debounce on each change', async () => {
    const s = setup();
    s.edit();
    await tick(1500);
    s.edit();
    await tick(1500);
    expect(s.adapter.saves).toHaveLength(0);
    await tick(500);
    expect(s.adapter.saves).toHaveLength(1);
  });

  it('saves at least every 10 s during continuous editing', async () => {
    const s = setup();
    for (let t = 0; t < 10_000; t += 1000) {
      s.edit();
      await tick(1000);
    }
    expect(s.adapter.saves).toHaveLength(1);
  });

  it('sends one request at a time; edits during a save stay unsaved and save next', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.edit();
    await tick(500);
    expect(s.adapter.saves).toHaveLength(1);
    s.adapter.confirm();
    await tick(0);
    expect(status(s)).toBe('unsaved');
    expect(s.session.getState().hasUnsavedChanges).toBe(true);
    await tick(1499); // 2 s after the last change, not after the save
    expect(s.adapter.saves).toHaveLength(1);
    await tick(1);
    expect(s.adapter.saves).toHaveLength(2);
    expect(s.adapter.saves[1]?.baseRevision).toBe(REV + 1);
    expect(s.adapter.saves[1]?.doc.pages[PAGE_ID]?.title).toBe('edit 2');
    s.adapter.confirm();
    await tick(0);
    expect(status(s)).toBe('saved');
  });

  it('a slow save holds back the next one; it follows as soon as the first settles', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.edit();
    await tick(30_000);
    expect(s.adapter.saves).toHaveLength(1);
    s.adapter.confirm();
    await tick(0);
    expect(s.adapter.saves).toHaveLength(2);
    expect(status(s)).toBe('saving');
  });

  it('flush() saves now, and waits for a save in flight first', async () => {
    const s = setup();
    s.edit();
    const flushed = s.session.flush();
    expect(s.adapter.saves).toHaveLength(1);
    s.edit();
    const second = s.session.flush();
    s.adapter.confirm();
    await tick(0);
    expect(s.adapter.saves).toHaveLength(2);
    s.adapter.confirm();
    expect((await second).status).toBe('saved');
    // The first flush settles with its own save; the later edit was still unsaved then.
    expect((await flushed).revision).toBeGreaterThan(REV);
    expect(s.adapter.saves.map((c) => c.doc.pages[PAGE_ID]?.title)).toEqual(['edit 1', 'edit 2']);
  });

  it('flush() with nothing to save resolves at once', async () => {
    const s = setup();
    expect((await s.session.flush()).status).toBe('saved');
    expect(s.adapter.saves).toHaveLength(0);
  });

  it('sends the serialised document (schema §2 rounding)', async () => {
    const s = setup();
    s.core.commands.insertElements([rect(uid('r1'), { pageId: PAGE_ID, x: 1.23456, index: 'a1' })]);
    void s.session.flush();
    const saved = s.adapter.saves[0]?.doc as CanvasDocument;
    expect(Object.values(saved.elements)[0]?.x).toBe(1.23);
  });
});

describe('PersistenceSession: retry and backoff', () => {
  it('saving → error, retries with exponential backoff, then saved', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.adapter.fail(httpError.server());
    await tick(0);
    expect(s.session.getState()).toMatchObject({ status: 'error', retryAt: Date.now() + 1000 });
    expect(s.events.at(-1)).toMatchObject({ type: 'save-error', willRetry: true });
    await tick(1000);
    expect(s.adapter.saves).toHaveLength(2);
    s.adapter.fail(httpError.server());
    await tick(1999);
    expect(s.adapter.saves).toHaveLength(2);
    await tick(1);
    expect(s.adapter.saves).toHaveLength(3);
    s.adapter.fail(new TypeError('unmapped')); // not a PersistenceError → unknown, retried
    await tick(0);
    expect(s.session.getState().error?.kind).toBe('unknown');
    await tick(4000);
    expect(s.adapter.saves).toHaveLength(4);
    s.adapter.confirm();
    await tick(0);
    expect(s.session.getState()).toMatchObject({ status: 'saved', error: null, retryAt: null });
    expect(s.statuses).toEqual([
      'saved',
      'unsaved',
      'saving',
      'error',
      'saving',
      'error',
      'saving',
      'error',
      'saving',
      'saved',
    ]);
  });

  it('resets the backoff after a success', async () => {
    const s = setup();
    s.edit();
    void s.session.flush();
    s.adapter.fail(httpError.server());
    await tick(1000);
    s.adapter.fail(httpError.server());
    await tick(2000);
    s.adapter.confirm();
    await tick(0);
    s.edit();
    await tick(2000);
    s.adapter.fail(httpError.server());
    await tick(0);
    expect(s.session.getState().retryAt).toBe(Date.now() + 1000);
  });

  it('caps the delay and keeps retrying (the edits are never dropped)', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    for (let i = 0; i < 8; i++) {
      s.adapter.fail(httpError.server());
      await tick(30_000);
    }
    expect(s.adapter.saves).toHaveLength(9);
    expect(s.session.getState().hasUnsavedChanges).toBe(true);
  });

  it('429 waits for the larger of the backoff and Retry-After', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.adapter.fail(
      new PersistenceError('rate-limited', 'slow down', { status: 429, retryAfterMs: 7000 }),
    );
    await tick(0);
    expect(s.session.getState().retryAt).toBe(Date.now() + 7000);
    await tick(6999);
    expect(s.adapter.saves).toHaveLength(1);
    await tick(1);
    expect(s.adapter.saves).toHaveLength(2);
  });

  it('an edit while a retry is pending does not reset the backoff; the retry saves it', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.adapter.fail(httpError.server());
    await tick(500);
    s.edit();
    await tick(500);
    expect(s.adapter.saves).toHaveLength(2);
    expect(s.adapter.saves[1]?.doc.pages[PAGE_ID]?.title).toBe('edit 2');
  });

  it('flush() retries at once instead of waiting for the backoff', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.adapter.fail(httpError.server());
    await tick(0);
    const flushed = s.session.flush();
    expect(s.adapter.saves).toHaveLength(2);
    s.adapter.confirm();
    expect((await flushed).status).toBe('saved');
    await tick(60_000);
    expect(s.adapter.saves).toHaveLength(2);
  });

  it.each([
    ['428', new PersistenceError('precondition-required', 'If-Match missing', { status: 428 })],
    ['422', new PersistenceError('schema-version', 'schemaVersion', { status: 422 })],
    ['400', new PersistenceError('invalid', 'invalid', { status: 400 })],
    ['413', new PersistenceError('too-large', 'too large', { status: 413 })],
    ['401', new PersistenceError('unauthenticated', 'sign in', { status: 401 })],
    ['404', new PersistenceError('not-found', 'gone', { status: 404 })],
  ])(
    '%s is an error with no automatic retry; a later edit or flush() tries again',
    async (_code, error) => {
      const s = setup();
      s.edit();
      await tick(2000);
      s.adapter.fail(error);
      await tick(0);
      expect(s.session.getState()).toMatchObject({ status: 'error', error, retryAt: null });
      expect(s.events.at(-1)).toEqual({ type: 'save-error', error, willRetry: false });
      await tick(120_000);
      expect(s.adapter.saves).toHaveLength(1);
      expect(s.session.getState().hasUnsavedChanges).toBe(true);
      s.edit();
      expect(status(s)).toBe('error'); // still the truth until the next attempt
      await tick(2000);
      expect(s.adapter.saves).toHaveLength(2);
      s.adapter.fail(error);
      await tick(0);
      const flushed = s.session.flush();
      s.adapter.confirm();
      expect((await flushed).status).toBe('saved');
    },
  );
});

describe('PersistenceSession: offline then online', () => {
  it('does not attempt while the browser is offline; saves as soon as it is back', async () => {
    const s = setup();
    s.connectivity.set(false);
    expect(status(s)).toBe('offline');
    expect(s.session.getState().hasUnsavedChanges).toBe(false);
    s.edit();
    await tick(60_000);
    expect(s.adapter.saves).toHaveLength(0);
    expect(status(s)).toBe('offline');
    expect(s.session.getState().hasUnsavedChanges).toBe(true);
    s.connectivity.set(true);
    expect(s.adapter.saves).toHaveLength(1);
    expect(status(s)).toBe('saving');
    s.adapter.confirm();
    await tick(0);
    expect(status(s)).toBe('saved');
    expect(s.statuses).toEqual(['saved', 'offline', 'saving', 'saved']);
  });

  it('a network failure shows offline and retries with backoff', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.adapter.fail(httpError.offline());
    await tick(0);
    expect(s.session.getState()).toMatchObject({ status: 'offline', retryAt: Date.now() + 1000 });
    await tick(1000);
    expect(s.adapter.saves).toHaveLength(2);
    s.adapter.confirm();
    await tick(0);
    expect(status(s)).toBe('saved');
  });

  it('going back online retries at once, without waiting for the backoff', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.adapter.fail(httpError.offline());
    await tick(1000);
    s.adapter.fail(httpError.offline());
    await tick(0);
    s.connectivity.set(false);
    await tick(2000); // the retry finds the browser offline and waits
    expect(s.adapter.saves).toHaveLength(2);
    s.connectivity.set(true);
    expect(s.adapter.saves).toHaveLength(3);
    s.adapter.confirm();
    await tick(0);
    expect(status(s)).toBe('saved');
  });
});

describe('PersistenceSession: 412 conflict', () => {
  it('enters conflict, emits an event, stops autosave and keeps the local edits', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    const local = s.core.doc;
    s.adapter.fail(httpError.conflict(9));
    await tick(0);
    expect(s.session.getState()).toMatchObject({
      status: 'conflict',
      revision: REV,
      hasUnsavedChanges: true,
      conflict: { reason: 'revision-mismatch', currentRevision: 9 },
    });
    expect(s.events.at(-1)).toEqual({
      type: 'conflict',
      conflict: { reason: 'revision-mismatch', currentRevision: 9 },
    });
    expect(s.core.doc).toBe(local);
    // Local recovery holds the edits at the revision they were made on.
    expect(s.recovery.records.get(BOARD_ID)).toMatchObject({ doc: local, baseRevision: REV });

    // More edits and time: nothing is sent, and flush() does not override the conflict.
    s.edit();
    await tick(120_000);
    await s.session.flush();
    s.connectivity.set(false);
    s.connectivity.set(true);
    expect(s.adapter.saves).toHaveLength(1);
    expect(status(s)).toBe('conflict');
    expect(s.core.doc.pages[PAGE_ID]?.title).toBe('edit 2');
    expect(s.recovery.records.get(BOARD_ID)?.doc).toBe(s.core.doc);
  });

  it('reload() takes the server copy, clears history and recovery, and resumes', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    const server = { ...emptyDocument(), pageOrder: [PAGE_ID] };
    server.pages = { [PAGE_ID]: { ...must(server.pages[PAGE_ID]), title: 'from elsewhere' } };
    s.adapter.serverDoc = server;
    s.adapter.serverRevision = 9;
    s.adapter.fail(httpError.conflict(9));
    await tick(0);
    await s.session.reload();
    expect(s.core.doc.pages[PAGE_ID]?.title).toBe('from elsewhere');
    expect(s.core.commands.history.canUndo()).toBe(false);
    expect(s.session.getState()).toMatchObject({
      status: 'saved',
      revision: 9,
      hasUnsavedChanges: false,
      conflict: null,
      error: null,
    });
    expect(s.recovery.records.has(BOARD_ID)).toBe(false);
    s.edit();
    await tick(2000);
    expect(s.adapter.saves.at(-1)?.baseRevision).toBe(9);
  });

  it('reload() that fails to load changes nothing', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.adapter.fail(httpError.conflict(9));
    await tick(0);
    const local = s.core.doc;
    s.adapter.load = () => Promise.reject(httpError.offline());
    await expect(s.session.reload()).rejects.toMatchObject({ kind: 'offline' });
    expect(s.core.doc).toBe(local);
    expect(status(s)).toBe('conflict');
    expect(s.recovery.records.get(BOARD_ID)?.doc).toBe(local);
  });

  it('a session started from stale recovery is in conflict and never autosaves', async () => {
    const doc = emptyDocument();
    const s = setup({
      start: {
        doc,
        unsaved: true,
        conflict: { reason: 'stale-recovery', currentRevision: REV },
      },
    });
    expect(status(s)).toBe('conflict');
    s.edit();
    await tick(60_000);
    expect(s.adapter.saves).toHaveLength(0);
  });
});

describe('PersistenceSession: local recovery', () => {
  it('writes within 1 s of a change, on the base revision, and removes it once saved', async () => {
    const s = setup();
    s.edit();
    expect(s.recovery.records.size).toBe(0);
    await tick(999);
    expect(s.recovery.records.size).toBe(0);
    await tick(1);
    expect(s.recovery.records.get(BOARD_ID)).toMatchObject({
      boardId: BOARD_ID,
      doc: s.core.doc,
      baseRevision: REV,
      savedAt: Date.now(),
    });
    await tick(1000);
    s.adapter.confirm();
    await tick(0);
    expect(s.recovery.records.has(BOARD_ID)).toBe(false);
  });

  it('throttles writes during continuous editing (at most one per second)', async () => {
    const s = setup();
    for (let i = 0; i < 20; i++) {
      s.edit();
      await tick(100);
    }
    expect(s.recovery.writes).toBe(2);
  });

  it('re-bases the recovery copy when edits remain after a save', async () => {
    const s = setup();
    s.edit();
    await tick(2000);
    s.edit();
    s.adapter.confirm();
    await tick(0);
    expect(s.recovery.records.get(BOARD_ID)).toMatchObject({
      doc: s.core.doc,
      baseRevision: REV + 1,
    });
  });

  it('a recovery failure is reported and never blocks saving', async () => {
    const s = setup();
    s.recovery.failWrites = true;
    s.edit();
    await tick(1000);
    expect(s.events).toContainEqual({
      type: 'recovery-error',
      operation: 'write',
      error: expect.any(Error),
    });
    await tick(1000);
    s.adapter.confirm();
    await tick(0);
    expect(status(s)).toBe('saved');
  });

  it('flushRecovery() writes now (page hide)', async () => {
    const s = setup();
    s.edit();
    await s.session.flushRecovery();
    expect(s.recovery.records.get(BOARD_ID)?.doc).toBe(s.core.doc);
  });

  it('dispose() keeps unsaved edits in recovery and stops autosave', async () => {
    const s = setup();
    s.edit();
    await s.session.dispose();
    expect(s.recovery.records.get(BOARD_ID)?.doc).toBe(s.core.doc);
    s.edit();
    await tick(60_000);
    expect(s.adapter.saves).toHaveLength(0);
  });

  it('dispose({ discardLocalChanges }) removes the recovery copy', async () => {
    const s = setup();
    s.edit();
    await tick(1000);
    await s.session.dispose({ discardLocalChanges: true });
    expect(s.recovery.records.has(BOARD_ID)).toBe(false);
  });

  it('a restored start saves on its base revision without waiting for an edit', async () => {
    const doc = emptyDocument();
    const s = setup({ start: { doc, unsaved: true } });
    expect(status(s)).toBe('unsaved');
    await tick(2000);
    expect(s.adapter.saves).toHaveLength(1);
    expect(s.adapter.saves[0]?.baseRevision).toBe(REV);
  });

  it('requires the engine to be created from the start document', () => {
    const core = makeEngine(emptyDocument());
    const adapter = new FakeAdapter(core.doc, REV);
    expect(
      () =>
        new PersistenceSession(
          core,
          {
            boardId: BOARD_ID,
            doc: emptyDocument(),
            revision: REV,
            unsaved: false,
            conflict: null,
          },
          { adapter },
        ),
    ).toThrow(/start\.doc/u);
  });
});
