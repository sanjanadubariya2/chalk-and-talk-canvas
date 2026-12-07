import type { SaveState } from '@cat/canvas-engine';
import type { BoardPhase } from './board-runtime';

export type SaveTone = 'neutral' | 'success' | 'warning' | 'danger';

/** What the save action offers, if anything. */
export type SaveAction = 'retry' | 'resolve' | 'sign-in' | 'reload-app' | null;

export interface SaveStatusText {
  /** Short, visible label. */
  label: string;
  /** A sentence for assistive technology and the tooltip: what happened and what to do. */
  detail: string;
  tone: SaveTone;
  action: SaveAction;
}

/**
 * The ADR-020 save status in plain teacher language. Only a server confirmation reads "Saved":
 * the engine produces `saved` from a confirmed `PUT` (or a fresh load) and nothing else.
 */
export function describeSaveState(
  phase: BoardPhase,
  state: SaveState | null,
  localCopyWorks = true,
): SaveStatusText {
  if (!state) {
    if (phase === 'failed') {
      return {
        label: 'Not open',
        detail: 'This board could not be opened, so nothing is being saved.',
        tone: 'warning',
        action: null,
      };
    }
    if (phase === 'recovery') {
      return {
        label: 'Waiting for you',
        detail: 'Choose what to do with the unsaved changes on this device.',
        tone: 'warning',
        action: null,
      };
    }
    return { label: 'Opening…', detail: 'Opening the board.', tone: 'neutral', action: null };
  }
  const kept = localCopyWorks
    ? 'Your changes are kept on this device in the meantime.'
    : 'This browser could not keep a copy on this device, so keep this tab open.';
  switch (state.status) {
    case 'saved':
      return {
        label: 'Saved',
        detail: 'All changes are saved.',
        tone: 'success',
        action: null,
      };
    case 'saving':
      return { label: 'Saving…', detail: 'Saving your changes.', tone: 'neutral', action: null };
    case 'unsaved':
      return {
        label: 'Unsaved changes',
        detail: 'Your latest changes will be saved in a moment.',
        tone: 'neutral',
        action: null,
      };
    case 'offline':
      return {
        label: localCopyWorks ? 'Offline: kept on this device' : 'Offline: not saved',
        detail: `You seem to be offline. Saving starts again when the connection is back. ${kept}`,
        tone: 'warning',
        action: null,
      };
    case 'conflict':
      return {
        label: 'Not saved: changed elsewhere',
        detail:
          state.conflict?.reason === 'stale-recovery'
            ? `The changes you restored were made on an older version of this board, so they can’t replace it. Reload the board or save your version as a copy. ${kept}`
            : `This board was changed in another tab or on another device. Reload it or save your version as a copy. ${kept}`,
        tone: 'danger',
        action: 'resolve',
      };
    case 'error':
      return describeError(state, kept);
  }
}

function describeError(state: SaveState, kept: string): SaveStatusText {
  const kind = state.error?.kind ?? 'unknown';
  switch (kind) {
    case 'unauthenticated':
      return {
        label: 'Not saved: sign in again',
        detail: `Your session has ended. Sign in again in another tab, then try again. ${kept}`,
        tone: 'danger',
        action: 'sign-in',
      };
    case 'too-large':
      return {
        label: 'Not saved: board too large',
        detail: `This board is larger than the server accepts. Remove something, such as a large picture, and it will save again. ${kept}`,
        tone: 'danger',
        action: null,
      };
    case 'schema-version':
      return {
        label: 'Not saved: update needed',
        detail: `The server expects a newer version of Chalk-and-Talk. Reload the page to update. ${kept}`,
        tone: 'danger',
        action: 'reload-app',
      };
    case 'rate-limited':
    case 'server':
    case 'unknown':
    case 'offline':
      return {
        label: 'Not saved: trying again',
        detail: `Saving failed, and it will be tried again automatically. ${kept}`,
        tone: 'warning',
        action: 'retry',
      };
    case 'not-found':
      return {
        label: 'Not saved: board missing',
        detail: `This board no longer exists on the server, perhaps because it was deleted. ${kept}`,
        tone: 'danger',
        action: null,
      };
    case 'invalid':
    case 'precondition-required':
    case 'conflict':
      return {
        label: 'Not saved',
        detail: `The server did not accept the save. ${kept}`,
        tone: 'danger',
        action: 'retry',
      };
  }
}
