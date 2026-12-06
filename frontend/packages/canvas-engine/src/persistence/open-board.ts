import type { CanvasDocument } from '../model/types';
import { serializeDocument } from '../model/serialize';
import { migrateDocument, type DocumentMigration } from './migrate';
import {
  PersistenceError,
  type ConflictInfo,
  type PersistenceAdapter,
  type RecoveryRecord,
  type RecoveryStore,
} from './types';

export interface OpenBoardOptions {
  readonly boardId: string;
  readonly adapter: PersistenceAdapter;
  readonly recovery?: RecoveryStore | null;
  readonly migrations?: readonly DocumentMigration[];
  /** Called when the recovery store cannot be read; the board opens from the server copy. */
  readonly onRecoveryError?: (error: unknown) => void;
}

/** Local edits from an earlier session that the server never confirmed (ADR-020). */
export interface RecoveryOffer {
  /** Local time the edits were last written. */
  readonly savedAt: number;
  /** The server revision the edits were made on top of. */
  readonly baseRevision: number;
  readonly serverRevision: number;
  /**
   * True when the edits sit on top of the server's current revision, so restoring and saving
   * overwrites nothing. False when the server has moved on: restoring opens the board in the
   * `conflict` state (reload, or save as a copy), never over the newer server copy.
   */
  readonly basedOnCurrent: boolean;
  /**
   * Why this app cannot restore the local copy (for example a newer `schemaVersion` written by
   * a newer app version), or null when it can.
   */
  readonly unusable: PersistenceError | null;
}

/** Where a `PersistenceSession` starts. Create the `EngineCore` from `doc`. */
export interface SessionStart {
  readonly boardId: string;
  readonly doc: CanvasDocument;
  /** The server revision `doc` is based on; the first save sends it as `If-Match`. */
  readonly revision: number;
  /** True when `doc` holds edits the server has not confirmed (restored recovery). */
  readonly unsaved: boolean;
  readonly conflict: ConflictInfo | null;
}

/**
 * A board loaded from the server, with any local recovery to offer. Nothing is editable until
 * the host picks a start, so a pending offer can never be overwritten by new edits.
 */
export class OpenedBoard {
  constructor(
    readonly boardId: string,
    readonly server: {
      readonly doc: CanvasDocument;
      readonly revision: number;
      readonly migratedFrom: number | null;
    },
    readonly recovery: RecoveryOffer | null,
    private readonly recoveredDoc: CanvasDocument | null,
    private readonly store: RecoveryStore | null,
  ) {}

  /** Start from the server copy. Only when there is no recovery offer to resolve. */
  startFromServer(): SessionStart {
    if (this.recovery)
      throw new Error(
        'This board has local recovery: call restoreRecovery() or discardRecovery() first',
      );
    return this.serverStart();
  }

  /** The user chose to restore the local copy. */
  restoreRecovery(): SessionStart {
    const offer = this.recovery;
    if (!offer) throw new Error('There is no local recovery to restore');
    if (offer.unusable || !this.recoveredDoc)
      throw offer.unusable ?? new Error('The local recovery cannot be restored');
    return {
      boardId: this.boardId,
      doc: this.recoveredDoc,
      // The revision the edits were made on. For a stale copy this keeps later recovery writes
      // marked stale (a next open must not offer them as safe), and any save would get 412.
      revision: offer.baseRevision,
      unsaved: true,
      conflict: offer.basedOnCurrent
        ? null
        : { reason: 'stale-recovery', currentRevision: this.server.revision },
    };
  }

  /** The user chose to discard the local copy; it is deleted and the server copy opens. */
  async discardRecovery(): Promise<SessionStart> {
    if (!this.recovery) throw new Error('There is no local recovery to discard');
    await this.store?.remove(this.boardId);
    return this.serverStart();
  }

  private serverStart(): SessionStart {
    return {
      boardId: this.boardId,
      doc: this.server.doc,
      revision: this.server.revision,
      unsaved: false,
      conflict: null,
    };
  }
}

/**
 * Loads a board through the adapter, migrates it on load (schema §6) and looks for local
 * recovery. Rejects with a `PersistenceError` when the server copy cannot be loaded or used;
 * local recovery is never opened without the server copy (it is a fallback, not the source
 * of truth).
 */
export async function openBoard(options: OpenBoardOptions): Promise<OpenedBoard> {
  const { boardId, adapter, migrations = [] } = options;
  const store = options.recovery ?? null;
  const loaded = await adapter.load(boardId);
  const server = { ...migrateDocument(loaded.doc, migrations), revision: loaded.revision };

  let record: RecoveryRecord | null = null;
  if (store) {
    try {
      record = await store.read(boardId);
    } catch (error) {
      options.onRecoveryError?.(error);
    }
  }
  if (!record || record.boardId !== boardId)
    return new OpenedBoard(boardId, server, null, null, store);

  let recoveredDoc: CanvasDocument | null = null;
  let unusable: PersistenceError | null = null;
  try {
    recoveredDoc = migrateDocument(record.doc, migrations).doc;
  } catch (error) {
    unusable =
      error instanceof PersistenceError
        ? error
        : new PersistenceError('invalid', String(error), { cause: error });
  }

  // The local copy matches the server copy: the save went through and only the cleanup was
  // lost (for example the tab closed right after a save). There is nothing to recover.
  if (recoveredDoc && sameContent(recoveredDoc, server.doc)) {
    try {
      await store?.remove(boardId);
    } catch (error) {
      options.onRecoveryError?.(error);
    }
    return new OpenedBoard(boardId, server, null, null, store);
  }

  const offer: RecoveryOffer = {
    savedAt: record.savedAt,
    baseRevision: record.baseRevision,
    serverRevision: server.revision,
    basedOnCurrent: record.baseRevision === server.revision,
    unusable,
  };
  return new OpenedBoard(boardId, server, offer, recoveredDoc, store);
}

/** Content equality as persisted (rounded, key order ignored; jsonb does not keep key order). */
export function sameContent(a: CanvasDocument, b: CanvasDocument): boolean {
  return canonicalJson(serializeDocument(a)) === canonicalJson(serializeDocument(b));
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([x], [y]) => (x < y ? -1 : 1)),
        )
      : v,
  );
}
