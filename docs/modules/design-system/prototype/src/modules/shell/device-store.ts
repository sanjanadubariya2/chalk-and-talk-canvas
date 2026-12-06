/**
 * Saves boards on this device (IndexedDB), so a reload or a lost connection never loses the lesson.
 * Prototype stand-in for local recovery (A2-T4) and the server copy (A1-T4): nothing leaves the browser.
 */
import type { Board } from '../canvas-engine/model';

const DB = 'chalk-and-talk-prototype', STORE = 'kv';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('unavailable')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error ?? new Error('open failed'));
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode); const req = fn(t.objectStore(STORE));
    req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error ?? new Error('request failed'));
    t.oncomplete = () => db.close();
  });
}
export const loadBoards = async (): Promise<Board[] | null> => ((await tx('readonly', (s) => s.get('boards'))) as Board[] | undefined) ?? null;
export const saveBoards = (b: Board[]) => tx('readwrite', (s) => s.put(b, 'boards')).then(() => undefined);
export const clearBoards = () => tx('readwrite', (s) => s.delete('boards')).then(() => undefined);

const LAST = 'cat-proto-last-board';
export const lastBoard = { get: () => { try { return localStorage.getItem(LAST); } catch { return null; } }, set: (id: string) => { try { localStorage.setItem(LAST, id); } catch { /* ignore */ } } };
