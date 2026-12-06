# Persistence, autosave and local recovery (A2-T4)

Owner: Agent 2 · Status: **implemented in the engine. The adapter, error and state types are Approved 2026-12-06** (Lead Architect, PR #14) as an engine-owned public interface exported from `@cat/canvas-engine` (module-boundaries §3.2a); the 10 s max wait is approved too. Inputs: ADR-005 and ADR-020 (`system-architecture.md`), API contract §1 and §4 (`initial-api-contracts.md`), schema §6 (`canvas-document-schema.md`), backlog row A2-T4.

The engine owns autosave, the save-status model, conflict handling, the local recovery buffer and migrations on load. It **never calls HTTP**: the shell supplies a `PersistenceAdapter` (A1-T4). Local recovery is a **fallback only**: the server copy is always the source of truth, and recovery is offered to the user, never applied silently.

## 1. Pieces

| Piece                                                 | Entry                     | What it does                                                                                                                                          |
| ----------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PersistenceAdapter`, `PersistenceError` (approved)   | `@cat/canvas-engine`      | `load(boardId) → { doc, revision }` and `save(boardId, doc, baseRevision) → { revision, updatedAt }`. The adapter maps failures to typed errors (§4). |
| `migrateDocument(raw, migrations)`                    | `@cat/canvas-engine`      | The migration hook on load: runs `vN → vN+1` steps up to the current `schemaVersion`, then validates against schema v1.                               |
| `openBoard(...)` → `OpenedBoard`                      | `@cat/canvas-engine`      | Loads and migrates the server copy, reads local recovery and builds the **recovery offer**. Nothing is editable until the host picks a start (§5).    |
| `PersistenceSession` (approved `SaveState`)           | `@cat/canvas-engine`      | Autosave, the status model, retry and backoff, offline handling, `412` handling, local recovery writes, `flush()`, `reload()`.                        |
| `IndexedDbRecoveryStore`                              | `@cat/canvas-engine/view` | `RecoveryStore` on IndexedDB (database `cat-canvas-recovery`, one record per board).                                                                  |
| `browserConnectivity()`, `bindPageLifecycle(session)` | `@cat/canvas-engine/view` | `navigator.onLine` with `online` and `offline` events; writes recovery at once on `visibilitychange` (hidden) and `pagehide`.                         |

The core stays DOM-free: timers come through an injectable `Clock`, connectivity through `Connectivity` and storage through `RecoveryStore`.

## 2. Save-status model (ADR-020)

The status is derived from the session's state, in this order of precedence:

| Status     | When                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| `conflict` | A save got `412`, or the user restored local recovery that the server has moved past. Sticky until resolved. |
| `saving`   | A request is in flight.                                                                                      |
| `offline`  | The browser reports offline, or the last attempt failed without reaching the server.                         |
| `error`    | The last attempt failed (cleared by the next success or by `reload()`).                                      |
| `unsaved`  | The document differs from what the server last confirmed.                                                    |
| `saved`    | The server confirmed the current document (or it was just loaded from the server).                           |

**`saved` is only produced by a server confirmation.** The session compares the current document object with the one the server last confirmed. A save in flight, a retry, offline time and a failure all leave `hasUnsavedChanges` true. `SaveState` also carries `revision` (the next `If-Match`), `lastSavedAt` (server `updatedAt`), `error`, `retryAt` and `conflict`. `getState()` and `subscribe()` suit `useSyncExternalStore`. `onEvent()` delivers `saved`, `conflict`, `save-error` (with `willRetry`) and `recovery-error`.

Typical transitions (each is unit-tested):

```
saved → unsaved → saving → saved
saving → unsaved            (edits arrived during the request; they save next, on the new revision)
saving → error → saving → saved                  (5xx, 429, unknown: backoff)
saving → error   (428, 422, 400, 413, 401, 404: no automatic retry; a later edit or flush() tries again)
unsaved → offline → saving → saved               (browser offline, then online)
saving → offline → saving → saved                (network failure: backoff, and at once on reconnect)
saving → conflict → saved                        (412, then reload() on the user's choice)
```

## 3. Autosave timing

- **Debounce: 2 s after the last change** (ADR-020), measured from the change, not from the previous save.
- **Max wait: 10 s.** Continuous editing still saves at least every 10 s (an engine addition to ADR-020, approved 2026-12-06).
- **One request at a time.** Edits during a request are saved after it, with the new revision as `If-Match`.
- **Whole-document saves** with `serializeDocument` (2 dp rounding, schema §2), as ADR-005 requires.
- `flush()` saves now and resolves when that attempt settles. It is for A1-T8's "flush before send" and as a manual retry, and it never rejects.

## 4. Failures (API contract §1, §4)

The adapter rejects with `PersistenceError(kind, message, details)`. Anything else counts as `unknown`.

| Response                        | `kind`                  | Engine behaviour                                                                                      |
| ------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------- |
| `412 REVISION_MISMATCH`         | `conflict`              | Status `conflict` and a `conflict` event with `currentRevision`. Autosave stops; edits are kept (§6). |
| `428 PRECONDITION_REQUIRED`     | `precondition-required` | `error`, no automatic retry (an adapter bug: `If-Match` missing).                                     |
| `422 VALIDATION_FAILED`         | `schema-version`        | `error`, no automatic retry. The server expects another `schemaVersion`; the app needs updating.      |
| `400 VALIDATION_FAILED`         | `invalid`               | `error`, no automatic retry.                                                                          |
| `413 PAYLOAD_TOO_LARGE`         | `too-large`             | `error`, no automatic retry. The next edit, for example a deletion, tries again.                      |
| `401 UNAUTHENTICATED`           | `unauthenticated`       | `error`, no automatic retry. After signing in again, `flush()` retries.                               |
| `404 NOT_FOUND`                 | `not-found`             | `error`, no automatic retry.                                                                          |
| `429 RATE_LIMITED`              | `rate-limited`          | `error`; retried after the larger of the backoff and `retryAfterMs` (from `retryAfterSeconds`).       |
| No response (fetch `TypeError`) | `offline`               | `offline`; retried with backoff, and at once when the browser comes back online.                      |
| `5xx`, other HTTP               | `server`                | `error`; retried with backoff.                                                                        |

**Backoff:** exponential from 1 s, doubling to a 30 s cap, with equal jitter (each wait is between half and all of the step). Retries never stop on their own. The edits stay in the document and in local recovery, so nothing is dropped. A successful save resets the backoff, and so does coming back online. An edit while a retry is pending does not restart the debounce; the retry saves the latest document.

`403 CSRF_INVALID` is re-primed and retried once inside `apiFetch` (A1-T5). If it still fails, the adapter should report `server`.

## 5. Opening a board and the recovery offer

```ts
const opened = await openBoard({ boardId, adapter, recovery, migrations });
// opened.server: { doc, revision, migratedFrom }; opened.recovery: RecoveryOffer | null
const start = opened.recovery
  ? userChoseRestore
    ? opened.restoreRecovery()
    : await opened.discardRecovery()
  : opened.startFromServer();
const engine = new EngineCore(start.doc, geometry, newId);
const session = new PersistenceSession(engine, start, {
  adapter,
  recovery,
  connectivity,
});
```

- The server copy is loaded and migrated first. If that fails, `openBoard` rejects and the board does not open. **Local recovery is never opened on its own.**
- A local copy whose content equals the server copy (key order and 2 dp rounding ignored) is removed without asking. This happens when a save went through but the cleanup was lost.
- Otherwise there is an offer: `savedAt`, `baseRevision`, `serverRevision`, `basedOnCurrent` and `unusable`.
  - `basedOnCurrent` (the edits were made on the current server revision): restoring starts `unsaved` and saves with `If-Match` on that revision, so nothing is overwritten.
  - Not `basedOnCurrent` (the server moved on since): restoring starts in **`conflict` (`stale-recovery`)** on the copy's own base revision and never autosaves. Later recovery writes keep that base, so the copy is never offered as current on a later open. The user can reload or save as a copy.
  - `unusable` (for example written by a newer app version): it can only be discarded. The record is kept until the user does so.
- `startFromServer()` throws while an offer is pending, so a pending offer can never be overwritten by new edits without the user choosing.

## 6. Conflicts (`412`)

The engine **never** retries a conflicting save, never sends `If-Match` with `currentRevision`, and never discards the local edits on its own. In `conflict`:

- the document stays as the user left it, and they can keep working;
- local recovery holds the edits, on the revision they were made on;
- the session sends nothing until the host resolves the conflict, even if more edits, `flush()` or a reconnect happen.

Resolutions, per contract §4 ("reload or save as a copy"; the dialog is Agent 1's):

- **Reload:** `session.reload()` loads the server copy, replaces the document, clears undo history, removes local recovery and returns to `saved`. If loading fails it changes nothing.
- **Save as a copy:** the host takes `session.snapshot()`, creates a board (`POST /boards`), sets the snapshot's `boardId` to the new board and `PUT`s it with that board's revision. Afterwards it calls `session.reload()` (to keep working on the original) or `session.dispose({ discardLocalChanges: true })` (to move to the copy).

## 7. Local recovery

- Written at most **1 s** after a change (a throttle, so continuous drawing writes once a second), and at once on `pagehide` and on hidden `visibilitychange` (`bindPageLifecycle`). A killed tab loses at most about 1 s plus the IndexedDB commit, inside the 5 s guarantee.
- Each record holds `{ boardId, doc, baseRevision, savedAt }`. The document is stored as a structured clone, not a JSON string.
- Removed when the server confirms the current document. If edits remain after a save, the record is rewritten on the new revision, so a later crash is not mistaken for a stale copy.
- Failures (no IndexedDB, private mode, quota) produce a `recovery-error` event and never block or delay saving.
- `dispose()` writes any unsaved edits to recovery. `dispose({ discardLocalChanges: true })` removes them.
- **Privacy:** records are per browser profile and are not tied to the signed-in user. On sign-out the shell should call `IndexedDbRecoveryStore.clear()`, which matters on shared classroom computers. Read-only viewers (`/s/{token}`) should not create a session at all.

## 8. Migrations on load (schema §6)

`migrateDocument(raw, migrations)` runs `{ from, migrate }` steps in order on a private copy, then validates with the schema v1 validator. It throws `PersistenceError`:

- `schema-version` for a newer version, a missing step, or a step that does not produce the next version;
- `invalid` for a non-object, a missing or non-integer `schemaVersion`, or a document that fails validation.

`openBoard` applies it to both the server copy and the recovery copy, and `reload()` applies it too.

v1 is the only schema version, so the chain is empty. Schema §6 places the canonical chain in `@cat/contracts/src/canvas/migrations/`, which the Architect owns. Until a v2 exists, the engine takes the chain as an option. Plugin data migrations (`CustomElementDefinition.migrate`) come with the plugin API in A2-T3.

## 9. What Agent 1 implements in A1-T4

- The HTTP `PersistenceAdapter`:
  - `GET /boards/{id}/document` → `{ doc: body, revision: Number(ETag without quotes) }`.
  - `PUT /boards/{id}/document` with `If-Match: "<baseRevision>"` → the `200` body.
  - Errors mapped per §4. `412` carries `currentRevision` from the problem body, and `429` carries `retryAfterMs`.
- The board page: `openBoard`, the recovery prompt (restore or discard; show `savedAt`, and warn when `basedOnCurrent` is false), then `EngineCore`, `PersistenceSession`, `browserConnectivity()`, `IndexedDbRecoveryStore` and `bindPageLifecycle`.
- The status UI from `getState()`, the conflict dialog (reload, save as a copy), the unload warning from `hasUnsavedChanges`, and `dispose()` on leaving the board.

## 10. Known gaps

- **Types approved 2026-12-06.** `PersistenceAdapter`, `PersistenceError` (all 11 kinds) and `SaveState` are approved; Agent 1 builds the HTTP adapter against them in A1-T4. The migration chain stays injected until a v2 schema exists (Architect decision).
- **No E2E integration test yet.** The backlog asks for one against the real API. It needs Agent 1's HTTP adapter (A1-T4) and the board page, so it lands with A1-T4 (E2E S3 and S4). Here everything is unit-tested with a fake adapter, an in-memory recovery store and `fake-indexeddb`.
- **The canonical migration chain** belongs in `@cat/contracts` (Architect-owned) and is injected until then. There are no real steps yet, because v1 is current.
- **Not measured:** the cost of serialising and validating a document near the 5 MiB limit on each save and load (validation runs in `migrateDocument` and again in the `EngineCore` constructor), and IndexedDB write time for large documents. To measure on D1 with A1-T4.
- **Multiple tabs on the same board** share one recovery record, and each tab's saves conflict with the other's (`412`). This is safe (nothing is overwritten) but noisy. Cross-tab coordination is not in scope (ADR-008 defers collaboration).
