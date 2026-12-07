import { PersistenceError, type PersistenceErrorKind, type SaveState } from '@cat/canvas-engine';
import { TooltipProvider } from '@cat/ui';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SaveStatus } from './SaveStatus';
import { describeSaveState } from './save-status';

function state(partial: Partial<SaveState>): SaveState {
  return {
    status: 'saved',
    revision: 3,
    lastSavedAt: null,
    hasUnsavedChanges: false,
    error: null,
    retryAt: null,
    conflict: null,
    ...partial,
  };
}

const failed = (kind: PersistenceErrorKind) =>
  state({ status: 'error', hasUnsavedChanges: true, error: new PersistenceError(kind, kind) });

describe('describeSaveState (ADR-020)', () => {
  it('says "Saved" only for the saved status', () => {
    expect(describeSaveState('ready', state({ status: 'saved' })).label).toBe('Saved');
    const others: SaveState[] = [
      state({ status: 'saving', hasUnsavedChanges: true }),
      state({ status: 'unsaved', hasUnsavedChanges: true }),
      state({ status: 'offline', hasUnsavedChanges: true }),
      failed('server'),
      state({
        status: 'conflict',
        hasUnsavedChanges: true,
        conflict: { reason: 'revision-mismatch', currentRevision: 4 },
      }),
    ];
    for (const s of others) {
      const text = describeSaveState('ready', s);
      expect(text.label, s.status).not.toMatch(/^Saved/);
      expect(text.detail, s.status).not.toMatch(/All changes are saved/);
    }
    // Before a board is open there is nothing to call saved either.
    for (const phase of ['loading', 'recovery', 'failed'] as const) {
      expect(describeSaveState(phase, null).label).not.toMatch(/Saved/);
    }
  });

  it('uses plain words for each status', () => {
    expect(describeSaveState('ready', state({ status: 'saving' })).label).toBe('Saving…');
    expect(describeSaveState('ready', state({ status: 'unsaved' })).label).toBe('Unsaved changes');
    expect(describeSaveState('ready', state({ status: 'offline' })).label).toBe(
      'Offline: kept on this device',
    );
    expect(describeSaveState('ready', state({ status: 'offline' }), false).label).toBe(
      'Offline: not saved',
    );
  });

  it('offers the next step for problems', () => {
    expect(describeSaveState('ready', failed('server')).action).toBe('retry');
    expect(describeSaveState('ready', failed('rate-limited')).action).toBe('retry');
    expect(describeSaveState('ready', failed('unauthenticated'))).toMatchObject({
      label: 'Not saved: sign in again',
      action: 'sign-in',
    });
    expect(describeSaveState('ready', failed('too-large')).label).toBe(
      'Not saved: board too large',
    );
    expect(describeSaveState('ready', failed('schema-version')).action).toBe('reload-app');
    const conflict = describeSaveState(
      'ready',
      state({ status: 'conflict', conflict: { reason: 'stale-recovery', currentRevision: 5 } }),
    );
    expect(conflict).toMatchObject({ label: 'Not saved: changed elsewhere', action: 'resolve' });
    expect(conflict.detail).toMatch(/older version/);
  });

  it('only promises a local copy when the browser keeps one', () => {
    expect(describeSaveState('ready', failed('server'), true).detail).toMatch(
      /kept on this device/,
    );
    expect(describeSaveState('ready', failed('server'), false).detail).toMatch(
      /keep this tab open/,
    );
  });
});

describe('<SaveStatus>', () => {
  const renderStatus = (props: Parameters<typeof SaveStatus>[0]) =>
    render(
      <TooltipProvider>
        <SaveStatus {...props} />
      </TooltipProvider>,
    );

  it('announces the status politely', () => {
    renderStatus({ phase: 'ready', state: state({ status: 'saving' }) });
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
  });

  it('describes a problem and retries on request', async () => {
    const onRetry = vi.fn();
    renderStatus({ phase: 'ready', state: failed('server'), onRetry });
    expect(screen.getByRole('status')).toHaveAccessibleDescription(
      /Saving failed, and it will be tried again automatically/,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('opens the conflict dialog from a conflict', async () => {
    const onResolve = vi.fn();
    renderStatus({
      phase: 'ready',
      state: state({
        status: 'conflict',
        conflict: { reason: 'revision-mismatch', currentRevision: 4 },
      }),
      onResolve,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(onResolve).toHaveBeenCalledOnce();
  });

  it('links to sign-in in a new tab when the session has ended', () => {
    renderStatus({ phase: 'ready', state: failed('unauthenticated'), onRetry: vi.fn() });
    const link = screen.getByRole('link', { name: 'Sign in (opens in a new tab)' });
    expect(link).toHaveAttribute('href', '/login');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('says the board is opening before there is a session', () => {
    renderStatus({ phase: 'loading', state: null });
    expect(screen.getByRole('status')).toHaveTextContent('Opening…');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
