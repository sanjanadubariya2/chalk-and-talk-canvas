import type { EngineCore } from '../engine-core';
import type { CanvasDocument } from '../model/types';
import { serializeDocument } from '../model/serialize';
import { migrateDocument, type DocumentMigration } from './migrate';
import type { SessionStart } from './open-board';
import {
  ALWAYS_ONLINE,
  SYSTEM_CLOCK,
  toPersistenceError,
  type Clock,
  type ConflictInfo,
  type Connectivity,
  type PersistenceAdapter,
  type PersistenceError,
  type PersistenceEvent,
  type RecoveryStore,
  type SaveResult,
  type SaveState,
  type SaveStatus,
} from './types';

/** ADR-020: autosave 2 s after the last change. */
export const AUTOSAVE_DEBOUNCE_MS = 2000;
/** Continuous editing still saves at least this often. */
export const AUTOSAVE_MAX_WAIT_MS = 10_000;
/** Local recovery is written at most this long after a change (crash loss stays under 5 s). */
export const RECOVERY_THROTTLE_MS = 1000;

export interface BackoffOptions {
  readonly baseMs: number;
  readonly maxMs: number;
  /** In [0, 1). */
  readonly random: () => number;
}

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 1000, maxMs: 30_000, random: Math.random };

/** Exponential backoff with equal jitter: attempt 1 waits base/2 to base, doubling to `maxMs`. */
export function retryDelay(attempt: number, options: BackoffOptions): number {
  const ceiling = Math.min(options.maxMs, options.baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(ceiling / 2 + (ceiling / 2) * options.random());
}

export interface PersistenceSessionOptions {
  readonly adapter: PersistenceAdapter;
  readonly recovery?: RecoveryStore | null;
  readonly connectivity?: Connectivity;
  readonly clock?: Clock;
  /** Used by `reload()`; the same chain `openBoard` used. */
  readonly migrations?: readonly DocumentMigration[];
  readonly debounceMs?: number;
  readonly maxWaitMs?: number;
  readonly recoveryThrottleMs?: number;
  readonly backoff?: Partial<BackoffOptions>;
}

/**
 * Autosave and local recovery for one open board (A2-T4, ADR-020).
 *
 * - Saves the whole document through the adapter, debounced, one request at a time, with the
 *   last confirmed revision as `If-Match`.
 * - `saved` means the server confirmed the current document; nothing else produces it.
 * - A `412` puts the session in `conflict`: an event fires, autosave stops, and the local edits
 *   stay in the document and in local recovery until the host calls `reload()` (the user chose
 *   to discard them) or saves them elsewhere (save as a copy). The engine never retries a
 *   conflicting save over the server copy.
 * - Retryable failures back off exponentially; going back online retries at once.
 * - Local recovery is written shortly after each change and removed once the server confirms.
 *   Its failures are reported and never block saving.
 */
export class PersistenceSession {
  readonly boardId: string;
  private readonly adapter: PersistenceAdapter;
  private readonly store: RecoveryStore | null;
  private readonly connectivity: Connectivity;
  private readonly clock: Clock;
  private readonly migrations: readonly DocumentMigration[];
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly recoveryThrottleMs: number;
  private readonly backoff: BackoffOptions;

  private revision: number;
  /** The document object the server last confirmed; `null` when that is not this document. */
  private confirmed: CanvasDocument | null;
  private inFlight: { readonly doc: CanvasDocument; readonly done: Promise<void> } | null = null;
  private lastError: PersistenceError | null = null;
  private networkDown = false;
  private conflict: ConflictInfo | null;
  private lastSavedAt: string | null = null;
  private attempt = 0;
  private retryAt: number | null = null;
  private retryTimer: unknown = null;
  private saveTimer: unknown = null;
  private lastChangeAt: number;
  private firstUnsavedAt: number | null = null;
  private recoveryTimer: unknown = null;
  private recoveryWritten: CanvasDocument | null = null;
  private recoveryChain: Promise<void> = Promise.resolve();
  private replacing = false;
  private disposed = false;
  private state: SaveState;
  private readonly stateListeners = new Set<() => void>();
  private readonly eventListeners = new Set<(event: PersistenceEvent) => void>();
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    private readonly core: EngineCore,
    start: SessionStart,
    options: PersistenceSessionOptions,
  ) {
    if (core.doc !== start.doc)
      throw new Error('PersistenceSession: create the EngineCore from start.doc');
    this.boardId = start.boardId;
    this.adapter = options.adapter;
    this.store = options.recovery ?? null;
    this.connectivity = options.connectivity ?? ALWAYS_ONLINE;
    this.clock = options.clock ?? SYSTEM_CLOCK;
    this.migrations = options.migrations ?? [];
    this.debounceMs = options.debounceMs ?? AUTOSAVE_DEBOUNCE_MS;
    this.maxWaitMs = options.maxWaitMs ?? AUTOSAVE_MAX_WAIT_MS;
    this.recoveryThrottleMs = options.recoveryThrottleMs ?? RECOVERY_THROTTLE_MS;
    this.backoff = { ...DEFAULT_BACKOFF, ...options.backoff };

    this.revision = start.revision;
    this.confirmed = start.unsaved ? null : start.doc;
    this.conflict = start.conflict;
    this.lastChangeAt = this.clock.now();
    this.state = this.computeState();

    this.unsubscribers.push(
      core.store.subscribe(() => this.onDocumentChange()),
      this.connectivity.subscribe((online) => this.onConnectivity(online)),
    );

    if (start.unsaved) {
      // Restored recovery: it is already in the store, and it still needs saving.
      this.recoveryWritten = start.doc;
      this.firstUnsavedAt = this.lastChangeAt;
      if (!this.conflict) this.scheduleSave();
    }
  }

  // ------------------------------------------------------------------ public API

  getState(): SaveState {
    return this.state;
  }

  /** Fires when `getState()` changes (suits `useSyncExternalStore`). */
  subscribe(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onEvent(listener: (event: PersistenceEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /**
   * Save now instead of waiting for the debounce, and resolve once that attempt settles (for
   * example before sending board context to the assistant, or as a manual retry after an
   * error). Resolves with the resulting state; it does not reject. Does nothing in `conflict`.
   */
  async flush(): Promise<SaveState> {
    if (this.inFlight) await this.inFlight.done;
    if (!this.disposed && this.dirty && !this.conflict) await this.attemptSave();
    return this.state;
  }

  /** Write local recovery now (for `pagehide` and `visibilitychange`). */
  flushRecovery(): Promise<void> {
    this.writeRecovery(false);
    return this.recoveryChain;
  }

  /** The current document as it would be saved (for "save as a copy"). */
  snapshot(): CanvasDocument {
    return serializeDocument(this.core.doc);
  }

  /**
   * Replace the document with the server copy, discarding local edits and their recovery
   * copy. Only call it on the user's explicit choice (the conflict dialog's "reload", or after
   * the edits were saved as a copy). Undo history is cleared. Rejects, changing nothing, if
   * the server copy cannot be loaded.
   */
  async reload(): Promise<void> {
    if (this.disposed) throw new Error('PersistenceSession is disposed');
    if (this.inFlight) await this.inFlight.done;
    const loaded = await this.adapter.load(this.boardId);
    const { doc } = migrateDocument(loaded.doc, this.migrations);
    if (this.disposed) return;
    this.replacing = true;
    try {
      this.core.store.replace(doc);
    } finally {
      this.replacing = false;
    }
    this.core.commands.history.clear();
    this.cancelTimers();
    this.revision = loaded.revision;
    this.confirmed = this.core.doc;
    this.conflict = null;
    this.lastError = null;
    this.networkDown = false;
    this.attempt = 0;
    this.firstUnsavedAt = null;
    this.removeRecovery();
    this.update();
    await this.recoveryChain;
  }

  /**
   * Stop autosaving. Unsaved edits stay in local recovery for the next open unless
   * `discardLocalChanges` is set (the user chose to discard them, for example after saving a
   * copy). Resolves when the recovery store has finished.
   */
  dispose(options: { discardLocalChanges?: boolean } = {}): Promise<void> {
    if (this.disposed) return this.recoveryChain;
    this.cancelTimers();
    for (const off of this.unsubscribers.splice(0)) off();
    if (options.discardLocalChanges) this.removeRecovery();
    else this.writeRecovery(false);
    this.disposed = true;
    return this.recoveryChain;
  }

  // ------------------------------------------------------------------ autosave

  private get dirty(): boolean {
    return this.core.doc !== this.confirmed;
  }

  private onDocumentChange(): void {
    if (this.disposed || this.replacing) return;
    const now = this.clock.now();
    this.lastChangeAt = now;
    this.firstUnsavedAt ??= now;
    this.scheduleRecoveryWrite();
    // In flight: the completion schedules the next save. Retry pending: it saves the latest.
    if (!this.conflict && !this.inFlight && this.retryTimer === null) this.scheduleSave();
    this.update();
  }

  private onConnectivity(online: boolean): void {
    if (this.disposed) return;
    if (online) {
      this.networkDown = false;
      this.attempt = 0;
      if (this.dirty && !this.conflict && !this.inFlight) void this.attemptSave();
    }
    this.update();
  }

  private scheduleSave(): void {
    this.clearTimer('saveTimer');
    const now = this.clock.now();
    const due = Math.min(
      this.lastChangeAt + this.debounceMs,
      (this.firstUnsavedAt ?? this.lastChangeAt) + this.maxWaitMs,
    );
    this.saveTimer = this.clock.setTimeout(
      () => {
        this.saveTimer = null;
        void this.attemptSave();
      },
      Math.max(0, due - now),
    );
  }

  private attemptSave(): Promise<void> {
    if (this.disposed || this.conflict) return Promise.resolve();
    if (this.inFlight) return this.inFlight.done;
    this.clearTimer('saveTimer');
    this.cancelRetry();
    if (!this.dirty || !this.connectivity.online) {
      this.update();
      return Promise.resolve();
    }
    const doc = this.core.doc;
    const startedUnsavedAt = this.firstUnsavedAt;
    this.firstUnsavedAt = null;
    const done = this.runSave(doc, startedUnsavedAt);
    this.inFlight = { doc, done };
    this.update();
    return done;
  }

  private async runSave(doc: CanvasDocument, startedUnsavedAt: number | null): Promise<void> {
    let result: SaveResult;
    try {
      result = await this.adapter.save(this.boardId, serializeDocument(doc), this.revision);
    } catch (error) {
      this.inFlight = null;
      if (!this.disposed) this.onSaveFailed(doc, toPersistenceError(error), startedUnsavedAt);
      return;
    }
    this.inFlight = null;
    if (!this.disposed) this.onSaved(doc, result);
  }

  private onSaved(doc: CanvasDocument, result: SaveResult): void {
    this.revision = result.revision;
    this.lastSavedAt = result.updatedAt;
    this.confirmed = doc;
    this.lastError = null;
    this.networkDown = false;
    this.attempt = 0;
    this.emit({ type: 'saved', revision: result.revision, updatedAt: result.updatedAt });
    if (this.dirty) {
      // Edits arrived during the request: re-base their recovery copy on the new revision.
      this.firstUnsavedAt ??= this.lastChangeAt;
      this.writeRecovery(true);
      this.scheduleSave();
    } else {
      this.removeRecovery();
    }
    this.update();
  }

  private onSaveFailed(
    doc: CanvasDocument,
    error: PersistenceError,
    startedUnsavedAt: number | null,
  ): void {
    this.lastError = error;
    // The failed snapshot's edits are still unsaved: keep the earliest start for max-wait.
    this.firstUnsavedAt = earliest(startedUnsavedAt, this.firstUnsavedAt);

    if (error.kind === 'conflict') {
      this.conflict = { reason: 'revision-mismatch', currentRevision: error.currentRevision };
      this.cancelTimers();
      this.writeRecovery(false);
      this.emit({ type: 'conflict', conflict: this.conflict });
      this.update();
      return;
    }

    if (error.kind === 'offline') this.networkDown = true;
    const willRetry = error.retryable;
    if (willRetry) this.scheduleRetry(error);
    else if (this.core.doc !== doc) this.scheduleSave();
    this.emit({ type: 'save-error', error, willRetry });
    this.update();
  }

  private scheduleRetry(error: PersistenceError): void {
    this.attempt++;
    const delay = Math.max(retryDelay(this.attempt, this.backoff), error.retryAfterMs ?? 0);
    this.retryAt = this.clock.now() + delay;
    this.retryTimer = this.clock.setTimeout(() => {
      this.retryTimer = null;
      this.retryAt = null;
      void this.attemptSave();
    }, delay);
  }

  private cancelRetry(): void {
    this.clearTimer('retryTimer');
    this.retryAt = null;
  }

  private cancelTimers(): void {
    this.clearTimer('saveTimer');
    this.clearTimer('recoveryTimer');
    this.cancelRetry();
  }

  private clearTimer(name: 'saveTimer' | 'retryTimer' | 'recoveryTimer'): void {
    if (this[name] !== null) this.clock.clearTimeout(this[name]);
    this[name] = null;
  }

  // ------------------------------------------------------------------ local recovery

  private scheduleRecoveryWrite(): void {
    if (!this.store || this.recoveryTimer !== null) return;
    this.recoveryTimer = this.clock.setTimeout(() => {
      this.recoveryTimer = null;
      this.writeRecovery(false);
    }, this.recoveryThrottleMs);
  }

  private writeRecovery(force: boolean): void {
    this.clearTimer('recoveryTimer');
    const store = this.store;
    const doc = this.core.doc;
    if (!store || this.disposed || doc === this.confirmed) return;
    if (!force && doc === this.recoveryWritten) return;
    this.recoveryWritten = doc;
    const record = {
      boardId: this.boardId,
      doc,
      baseRevision: this.revision,
      savedAt: this.clock.now(),
    };
    this.enqueueRecovery('write', () => store.write(record));
  }

  private removeRecovery(): void {
    this.clearTimer('recoveryTimer');
    const store = this.store;
    if (!store || this.recoveryWritten === null) return;
    this.recoveryWritten = null;
    this.enqueueRecovery('remove', () => store.remove(this.boardId));
  }

  private enqueueRecovery(operation: 'write' | 'remove', run: () => Promise<void>): void {
    this.recoveryChain = this.recoveryChain
      .then(run)
      .catch((error: unknown) => this.emit({ type: 'recovery-error', operation, error }));
  }

  // ------------------------------------------------------------------ state

  private computeState(): SaveState {
    const offline = !this.connectivity.online || this.networkDown;
    let status: SaveStatus;
    if (this.conflict) status = 'conflict';
    else if (this.inFlight) status = 'saving';
    else if (offline) status = 'offline';
    else if (this.lastError) status = 'error';
    else if (this.dirty) status = 'unsaved';
    else status = 'saved';
    return {
      status,
      revision: this.revision,
      lastSavedAt: this.lastSavedAt,
      hasUnsavedChanges: this.dirty,
      error: this.lastError,
      retryAt: this.retryAt,
      conflict: this.conflict,
    };
  }

  private update(): void {
    const next = this.computeState();
    const prev = this.state;
    if (
      next.status === prev.status &&
      next.revision === prev.revision &&
      next.lastSavedAt === prev.lastSavedAt &&
      next.hasUnsavedChanges === prev.hasUnsavedChanges &&
      next.error === prev.error &&
      next.retryAt === prev.retryAt &&
      next.conflict === prev.conflict
    )
      return;
    this.state = next;
    for (const l of [...this.stateListeners]) l();
  }

  private emit(event: PersistenceEvent): void {
    for (const l of [...this.eventListeners]) l(event);
  }
}

function earliest(a: number | null, b: number | null): number | null {
  return a === null ? b : b === null ? a : Math.min(a, b);
}
