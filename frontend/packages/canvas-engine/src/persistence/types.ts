import type { CanvasDocument } from '../model/types';

/**
 * Persistence contract between the engine and the shell (A2-T4, ADR-005, ADR-020).
 *
 * STATUS: Approved 2026-12-06 (Lead Architect, PR #14) as an engine-owned public interface
 * (module-boundaries §3.2a). Changes go through the Architect like any contract.
 * The shell (A1-T4) implements `PersistenceAdapter` over `GET/PUT /boards/{id}/document`
 * (API contract §4). The engine never calls HTTP itself.
 */

/** What `PersistenceAdapter.load` resolves with. */
export interface LoadedDocument {
  /**
   * The document exactly as the server returned it. It is `unknown` because it can be at an
   * older `schemaVersion`; the engine migrates and validates it (schema §6).
   */
  readonly doc: unknown;
  /** The server revision, from the `ETag` header. */
  readonly revision: number;
}

/** What `PersistenceAdapter.save` resolves with: the `PUT` 200 body. */
export interface SaveResult {
  readonly revision: number;
  readonly updatedAt: string;
}

export interface PersistenceAdapter {
  /** `GET /boards/{id}/document`. Rejects with a `PersistenceError`. */
  load(boardId: string): Promise<LoadedDocument>;
  /**
   * `PUT /boards/{id}/document` with `If-Match: "<baseRevision>"`. Resolve only when the
   * server confirmed the write. Reject with a `PersistenceError` (see `PersistenceErrorKind`);
   * anything else is treated as `unknown`.
   */
  save(boardId: string, doc: CanvasDocument, baseRevision: number): Promise<SaveResult>;
}

/**
 * Failure kinds the adapter maps responses to (API contract §1, §4).
 *
 * | kind | from | engine behaviour |
 * |---|---|---|
 * | `conflict` | `412 REVISION_MISMATCH` (`currentRevision`) | status `conflict`, event, autosave stops |
 * | `precondition-required` | `428 PRECONDITION_REQUIRED` | status `error`, no automatic retry |
 * | `schema-version` | `422 VALIDATION_FAILED`; also an unsupported version on load | status `error`, no automatic retry |
 * | `invalid` | `400 VALIDATION_FAILED`; also an invalid document on load | status `error`, no automatic retry |
 * | `too-large` | `413 PAYLOAD_TOO_LARGE` | status `error`, no automatic retry |
 * | `unauthenticated` | `401 UNAUTHENTICATED` | status `error`, no automatic retry |
 * | `not-found` | `404 NOT_FOUND` | status `error`, no automatic retry |
 * | `rate-limited` | `429 RATE_LIMITED` (`retryAfterSeconds`) | status `error`, retried after the larger of backoff and `retryAfterMs` |
 * | `offline` | the request never reached the server (network failure) | status `offline`, retried with backoff and on reconnect |
 * | `server` | `5xx` and any other HTTP failure | status `error`, retried with backoff |
 * | `unknown` | anything not mapped | status `error`, retried with backoff |
 */
export type PersistenceErrorKind =
  | 'conflict'
  | 'precondition-required'
  | 'schema-version'
  | 'invalid'
  | 'too-large'
  | 'unauthenticated'
  | 'not-found'
  | 'rate-limited'
  | 'offline'
  | 'server'
  | 'unknown';

const RETRYABLE: ReadonlySet<PersistenceErrorKind> = new Set([
  'rate-limited',
  'offline',
  'server',
  'unknown',
]);

export interface PersistenceErrorDetails {
  /** HTTP status, when there was a response. */
  readonly status?: number;
  /** The problem `code` (API contract §1). */
  readonly code?: string;
  /** `412` only: the server's current revision. */
  readonly currentRevision?: number;
  /** `429` only: `retryAfterSeconds` in milliseconds. */
  readonly retryAfterMs?: number;
  readonly cause?: unknown;
}

export class PersistenceError extends Error {
  override readonly name = 'PersistenceError';
  readonly status: number | null;
  readonly code: string | null;
  readonly currentRevision: number | null;
  readonly retryAfterMs: number | null;

  constructor(
    readonly kind: PersistenceErrorKind,
    message: string,
    details: PersistenceErrorDetails = {},
  ) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.status = details.status ?? null;
    this.code = details.code ?? null;
    this.currentRevision = details.currentRevision ?? null;
    this.retryAfterMs = details.retryAfterMs ?? null;
  }

  /** Whether the engine retries this failure automatically. */
  get retryable(): boolean {
    return RETRYABLE.has(this.kind);
  }
}

/** Normalises anything an adapter rejects with. */
export function toPersistenceError(error: unknown): PersistenceError {
  if (error instanceof PersistenceError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new PersistenceError('unknown', message, { cause: error });
}

/** ADR-020 save-status model. */
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'offline' | 'error' | 'conflict';

export interface ConflictInfo {
  /**
   * `revision-mismatch`: a save got `412`. `stale-recovery`: the user restored local
   * recovery made on top of a revision the server has since moved past.
   */
  readonly reason: 'revision-mismatch' | 'stale-recovery';
  /** The server's revision, when known. */
  readonly currentRevision: number | null;
}

export interface SaveState {
  readonly status: SaveStatus;
  /** The last server-confirmed revision; the next save sends it as `If-Match`. */
  readonly revision: number;
  /** `updatedAt` of the last save the server confirmed in this session. */
  readonly lastSavedAt: string | null;
  /**
   * The current document differs from what the server last confirmed (a save in flight
   * counts as unsaved). Drives the unload warning.
   */
  readonly hasUnsavedChanges: boolean;
  /** The last save failure; cleared when a save succeeds or the board is reloaded. */
  readonly error: PersistenceError | null;
  /** When the next automatic attempt runs (`Clock.now()` time), if one is scheduled. */
  readonly retryAt: number | null;
  readonly conflict: ConflictInfo | null;
}

export type PersistenceEvent =
  | { readonly type: 'saved'; readonly revision: number; readonly updatedAt: string }
  | { readonly type: 'conflict'; readonly conflict: ConflictInfo }
  | { readonly type: 'save-error'; readonly error: PersistenceError; readonly willRetry: boolean }
  | {
      readonly type: 'recovery-error';
      readonly operation: 'read' | 'write' | 'remove';
      readonly error: unknown;
    };

/**
 * Local recovery buffer (ADR-020). A fallback only, never the source of truth: it is offered
 * on the next open, and the user decides. The browser implementation is
 * `IndexedDbRecoveryStore` in `@cat/canvas-engine/view`.
 */
export interface RecoveryRecord {
  readonly boardId: string;
  /** The local document; `unknown` on read because an older app version may have written it. */
  readonly doc: unknown;
  /** The server revision the local edits were made on top of. */
  readonly baseRevision: number;
  /** Local wall-clock time of the write (`Clock.now()`). */
  readonly savedAt: number;
}

export interface RecoveryStore {
  read(boardId: string): Promise<RecoveryRecord | null>;
  write(record: RecoveryRecord): Promise<void>;
  remove(boardId: string): Promise<void>;
}

/** Network reachability as the browser reports it. */
export interface Connectivity {
  readonly online: boolean;
  subscribe(listener: (online: boolean) => void): () => void;
}

const noop = (): void => undefined;

export const ALWAYS_ONLINE: Connectivity = {
  online: true,
  subscribe: () => noop,
};

/** Time source and timers; injectable for tests. */
export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

interface TimerGlobals {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Wall clock and the global timers, looked up at call time (so test fake timers apply). */
export const SYSTEM_CLOCK: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => (globalThis as unknown as TimerGlobals).setTimeout(callback, ms),
  clearTimeout: (handle) => (globalThis as unknown as TimerGlobals).clearTimeout(handle),
};
