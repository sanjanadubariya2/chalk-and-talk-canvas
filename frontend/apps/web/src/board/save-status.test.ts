import { PersistenceError, type SaveState } from '@cat/canvas-engine';
import { describe, expect, it } from 'vitest';
import { describeSaveState } from './save-status';

function state(overrides: Partial<SaveState>): SaveState {
  return {
    status: 'saved',
    revision: 1,
    lastSavedAt: null,
    hasUnsavedChanges: false,
    error: null,
    retryAt: null,
    conflict: null,
    ...overrides,
  } as SaveState;
}

const failed = (kind: PersistenceError['kind']) =>
  state({ status: 'error', hasUnsavedChanges: true, error: new PersistenceError(kind, 'x') });

describe('save status (ADR-020)', () => {
  it('says only a server-confirmed state is saved', () => {
    expect(describeSaveState('ready', state({}))).toMatchObject({
      label: 'Saved',
      tone: 'success',
    });
    for (const status of ['saving', 'unsaved', 'offline', 'conflict'] as const) {
      expect(describeSaveState('ready', state({ status })).label, status).not.toBe('Saved');
    }
  });

  it('describes the board before it is open', () => {
    expect(describeSaveState('loading', null).label).toBe('Opening…');
    expect(describeSaveState('recovery', null).label).toBe('Waiting for you');
    expect(describeSaveState('failed', null).label).toBe('Not open');
  });

  it('offers to resolve a conflict', () => {
    expect(describeSaveState('ready', state({ status: 'conflict' }))).toMatchObject({
      label: 'Not saved: changed elsewhere',
      action: 'resolve',
      tone: 'danger',
    });
  });

  it('says what to do for each kind of failure', () => {
    expect(describeSaveState('ready', failed('unauthenticated')).action).toBe('sign-in');
    expect(describeSaveState('ready', failed('schema-version')).action).toBe('reload-app');
    expect(describeSaveState('ready', failed('server')).action).toBe('retry');
    expect(describeSaveState('ready', failed('too-large'))).toMatchObject({
      label: 'Not saved: board too large',
      action: null,
    });
    expect(describeSaveState('ready', failed('not-found')).label).toBe('Not saved: board missing');
  });

  it('is honest about where unsaved changes are kept', () => {
    const offline = state({ status: 'offline', hasUnsavedChanges: true });
    expect(describeSaveState('ready', offline, true)).toMatchObject({
      label: 'Offline: kept on this device',
    });
    const noLocalCopy = describeSaveState('ready', offline, false);
    expect(noLocalCopy.label).toBe('Offline: not saved');
    expect(noLocalCopy.detail).toContain('keep this tab open');
  });
});
