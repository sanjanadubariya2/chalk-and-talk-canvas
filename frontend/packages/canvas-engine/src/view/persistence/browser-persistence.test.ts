import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { BOARD_ID, emptyDocument } from '../../test-support/fixtures';
import { bindPageLifecycle, browserConnectivity } from './browser';
import { IndexedDbRecoveryStore } from './indexeddb-recovery-store';

const OTHER = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9eff';
const record = (boardId = BOARD_ID, savedAt = 1) => ({
  boardId,
  doc: emptyDocument(),
  baseRevision: 4,
  savedAt,
});

describe('IndexedDbRecoveryStore', () => {
  it('writes, reads back a structured clone, overwrites and removes per board', async () => {
    const store = new IndexedDbRecoveryStore({ factory: new IDBFactory() });
    expect(await store.read(BOARD_ID)).toBeNull();
    const r = record();
    await store.write(r);
    const back = await store.read(BOARD_ID);
    expect(back).toEqual(r);
    expect(back?.doc).not.toBe(r.doc);
    await store.write(record(OTHER));
    await store.write(record(BOARD_ID, 2));
    expect((await store.read(BOARD_ID))?.savedAt).toBe(2);
    await store.remove(BOARD_ID);
    expect(await store.read(BOARD_ID)).toBeNull();
    expect(await store.read(OTHER)).not.toBeNull();
    store.close();
  });

  it('persists across instances (a reopened tab)', async () => {
    const factory = new IDBFactory();
    await new IndexedDbRecoveryStore({ factory }).write(record());
    expect(await new IndexedDbRecoveryStore({ factory }).read(BOARD_ID)).toEqual(record());
  });

  it('clear() removes every board (sign-out)', async () => {
    const store = new IndexedDbRecoveryStore({ factory: new IDBFactory() });
    await store.write(record());
    await store.write(record(OTHER));
    await store.clear();
    expect(await store.read(BOARD_ID)).toBeNull();
    expect(await store.read(OTHER)).toBeNull();
  });

  it('rejects (and does not throw synchronously) when IndexedDB is unavailable', async () => {
    const broken = {
      open: () => {
        throw new Error('SecurityError');
      },
    } as unknown as IDBFactory;
    const store = new IndexedDbRecoveryStore({ factory: broken });
    await expect(store.write(record())).rejects.toThrow('SecurityError');
    await expect(store.read(BOARD_ID)).rejects.toThrow('SecurityError');
  });

  it('rejects an unrecognised record instead of guessing', async () => {
    const factory = new IDBFactory();
    const store = new IndexedDbRecoveryStore({ factory });
    await store.write(record());
    // Corrupt it through a second connection.
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = factory.open('cat-canvas-recovery', 1);
      req.onsuccess = () => resolve(req.result);
    });
    await new Promise<void>((resolve) => {
      const tx = db.transaction('boards', 'readwrite');
      tx.objectStore('boards').put({ boardId: BOARD_ID, junk: true });
      tx.oncomplete = () => resolve();
    });
    await expect(store.read(BOARD_ID)).rejects.toThrow(/Unrecognised/u);
  });
});

describe('browserConnectivity', () => {
  it('reads navigator.onLine and forwards online and offline events', () => {
    const target = new EventTarget() as unknown as Window;
    const nav = { onLine: false };
    const c = browserConnectivity(target, nav);
    expect(c.online).toBe(false);
    nav.onLine = true;
    expect(c.online).toBe(true);
    const seen: boolean[] = [];
    const off = c.subscribe((o) => seen.push(o));
    target.dispatchEvent(new Event('offline'));
    target.dispatchEvent(new Event('online'));
    off();
    target.dispatchEvent(new Event('offline'));
    expect(seen).toEqual([false, true]);
  });
});

describe('bindPageLifecycle', () => {
  it('flushes recovery when the page is hidden or hidden away, and unbinds', () => {
    const flushRecovery = vi.fn(() => Promise.resolve());
    const win = new EventTarget() as unknown as Window;
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' }) as unknown as {
      visibilityState: DocumentVisibilityState;
    } & Document;
    const unbind = bindPageLifecycle({ flushRecovery }, win, doc);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(flushRecovery).not.toHaveBeenCalled();
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    win.dispatchEvent(new Event('pagehide'));
    expect(flushRecovery).toHaveBeenCalledTimes(2);
    unbind();
    win.dispatchEvent(new Event('pagehide'));
    expect(flushRecovery).toHaveBeenCalledTimes(2);
  });
});
