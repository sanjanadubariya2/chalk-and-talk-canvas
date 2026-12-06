/**
 * TEST DOUBLES ONLY. Not exported from the package entry point; production never uses them.
 */
import type { CanvasDocument } from '../model/types';
import {
  PersistenceError,
  type Connectivity,
  type LoadedDocument,
  type PersistenceAdapter,
  type RecoveryRecord,
  type RecoveryStore,
  type SaveResult,
} from '../persistence/types';

export interface SaveCall {
  readonly doc: CanvasDocument;
  readonly baseRevision: number;
  settled: boolean;
  resolve(result: SaveResult): void;
  reject(error: unknown): void;
}

/** A server stand-in with manual control over every save. */
export class FakeAdapter implements PersistenceAdapter {
  readonly saves: SaveCall[] = [];
  loads = 0;

  constructor(
    public serverDoc: unknown,
    public serverRevision: number,
  ) {}

  load(): Promise<LoadedDocument> {
    this.loads++;
    return Promise.resolve({ doc: this.serverDoc, revision: this.serverRevision });
  }

  save(_boardId: string, doc: CanvasDocument, baseRevision: number): Promise<SaveResult> {
    return new Promise((resolve, reject) => {
      const call: SaveCall = {
        doc,
        baseRevision,
        settled: false,
        resolve: (r) => {
          call.settled = true;
          resolve(r);
        },
        reject: (e) => {
          call.settled = true;
          reject(e);
        },
      };
      this.saves.push(call);
    });
  }

  get pending(): SaveCall[] {
    return this.saves.filter((c) => !c.settled);
  }

  /** Accept the oldest pending save, as the server would. */
  confirm(): SaveResult {
    const call = this.pending[0];
    if (!call) throw new Error('no pending save');
    if (call.baseRevision !== this.serverRevision) throw new Error('test saved a stale revision');
    this.serverRevision++;
    this.serverDoc = call.doc;
    const result = { revision: this.serverRevision, updatedAt: `rev-${this.serverRevision}` };
    call.resolve(result);
    return result;
  }

  fail(error: unknown): void {
    const call = this.pending[0];
    if (!call) throw new Error('no pending save');
    call.reject(error);
  }
}

export class MemoryRecoveryStore implements RecoveryStore {
  readonly records = new Map<string, RecoveryRecord>();
  writes = 0;
  removes = 0;
  failReads = false;
  failWrites = false;

  read(boardId: string): Promise<RecoveryRecord | null> {
    if (this.failReads) return Promise.reject(new Error('read failed'));
    return Promise.resolve(this.records.get(boardId) ?? null);
  }

  write(record: RecoveryRecord): Promise<void> {
    if (this.failWrites) return Promise.reject(new Error('quota exceeded'));
    this.writes++;
    this.records.set(record.boardId, record);
    return Promise.resolve();
  }

  remove(boardId: string): Promise<void> {
    this.removes++;
    this.records.delete(boardId);
    return Promise.resolve();
  }
}

export class FakeConnectivity implements Connectivity {
  private readonly listeners = new Set<(online: boolean) => void>();

  constructor(public online = true) {}

  subscribe(listener: (online: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(online: boolean): void {
    this.online = online;
    for (const l of [...this.listeners]) l(online);
  }
}

export const httpError = {
  conflict: (currentRevision: number) =>
    new PersistenceError('conflict', 'This board was changed elsewhere', {
      status: 412,
      code: 'REVISION_MISMATCH',
      currentRevision,
    }),
  server: () =>
    new PersistenceError('server', 'Internal error', { status: 500, code: 'INTERNAL_ERROR' }),
  offline: () => new PersistenceError('offline', 'Failed to fetch'),
};
