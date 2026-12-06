import type { RecoveryRecord, RecoveryStore } from '../../persistence/types';

export const RECOVERY_DB_NAME = 'cat-canvas-recovery';
const STORE = 'boards';
const DB_VERSION = 1;
/** Bumped if the stored record shape changes. */
const RECORD_FORMAT = 1;

interface StoredRecord extends RecoveryRecord {
  readonly format: number;
}

/**
 * Local recovery in IndexedDB (ADR-020): one record per board, keyed by `boardId`, holding the
 * document as a structured clone. Every failure (no IndexedDB, private mode, quota) surfaces
 * as a rejected promise; `PersistenceSession` and `openBoard` catch and report it, and saving
 * to the server carries on.
 *
 * Records are cleared when the server confirms a save. They are not tied to a signed-in user,
 * so the shell should call `clear()` on sign-out (shared classroom computers).
 */
export class IndexedDbRecoveryStore implements RecoveryStore {
  private db: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly options: { readonly factory?: IDBFactory; readonly name?: string } = {},
  ) {}

  async read(boardId: string): Promise<RecoveryRecord | null> {
    const value = await this.run('readonly', (s) => s.get(boardId));
    if (value === undefined) return null;
    if (!isStoredRecord(value)) throw new Error('Unrecognised recovery record');
    return {
      boardId: value.boardId,
      doc: value.doc,
      baseRevision: value.baseRevision,
      savedAt: value.savedAt,
    };
  }

  async write(record: RecoveryRecord): Promise<void> {
    const stored: StoredRecord = { ...record, format: RECORD_FORMAT };
    await this.run('readwrite', (s) => s.put(stored));
  }

  async remove(boardId: string): Promise<void> {
    await this.run('readwrite', (s) => s.delete(boardId));
  }

  /** Delete every board's local recovery (sign-out). */
  async clear(): Promise<void> {
    await this.run('readwrite', (s) => s.clear());
  }

  close(): void {
    const db = this.db;
    this.db = null;
    void db?.then((d) => d.close()).catch(() => undefined);
  }

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const factory = this.options.factory ?? globalThis.indexedDB;
      if (!factory) {
        reject(new Error('IndexedDB is not available'));
        return;
      }
      const request = factory.open(this.options.name ?? RECOVERY_DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE))
          request.result.createObjectStore(STORE, { keyPath: 'boardId' });
      };
      request.onsuccess = () => {
        const db = request.result;
        // Another tab upgrading the database: step aside, reopen on next use.
        db.onversionchange = () => {
          db.close();
          this.db = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
      request.onblocked = () => reject(new Error('IndexedDB open blocked'));
    }).catch((error: unknown) => {
      this.db = null;
      throw error;
    });
    return this.db;
  }

  /** One request in its own transaction; resolves when the transaction has committed. */
  private async run(
    mode: IDBTransactionMode,
    request: (store: IDBObjectStore) => IDBRequest,
  ): Promise<unknown> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = request(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error ?? new Error('IndexedDB request failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }
}

function isStoredRecord(v: unknown): v is StoredRecord {
  if (v === null || typeof v !== 'object') return false;
  const r = v as Partial<StoredRecord>;
  return (
    r.format === RECORD_FORMAT &&
    typeof r.boardId === 'string' &&
    typeof r.baseRevision === 'number' &&
    typeof r.savedAt === 'number' &&
    'doc' in r
  );
}
