import type { SaveState } from '@cat/canvas-engine';
import { Button, Tooltip, cn } from '@cat/ui';
import { useId } from 'react';
import { SIGN_IN_PATH } from '../session/sign-in-path';
import type { BoardPhase } from './board-runtime';
import { coarseTarget } from './explain-unavailable';
import { describeSaveState, type SaveTone } from './save-status';

const TONE_CLASS: Record<SaveTone, string> = {
  neutral: 'bg-surface-sunken text-text-muted',
  success: 'bg-success-subtle text-success',
  warning: 'bg-warning-subtle text-warning',
  danger: 'bg-danger-subtle text-danger',
};

export interface SaveStatusProps {
  phase: BoardPhase;
  state: SaveState | null;
  localCopyWorks?: boolean;
  onRetry?: () => void;
  onResolve?: () => void;
}

/**
 * The board's save status (ADR-020) in the top bar: saved, saving, unsaved, offline, error or
 * conflict, in plain words and never by colour alone. Problems offer the next step.
 */
export function SaveStatus({
  phase,
  state,
  localCopyWorks = true,
  onRetry,
  onResolve,
}: SaveStatusProps) {
  const text = describeSaveState(phase, state, localCopyWorks);
  const detailId = useId();
  const quiet = text.tone === 'neutral' || text.tone === 'success';
  return (
    <span className="flex min-w-0 shrink-0 items-center gap-1">
      <Tooltip content={text.detail} side="bottom">
        <span
          role="status"
          data-save-status={state?.status ?? phase}
          aria-describedby={quiet ? undefined : detailId}
          className={cn(
            'inline-flex max-w-56 min-w-0 items-center truncate rounded-full px-2 py-0.5 text-xs font-semibold',
            TONE_CLASS[text.tone],
          )}
        >
          {text.label}
        </span>
      </Tooltip>
      <span id={detailId} hidden>
        {text.detail}
      </span>
      {text.action === 'retry' && onRetry && (
        <Button size="sm" variant="ghost" className={coarseTarget} onClick={onRetry}>
          Try again
        </Button>
      )}
      {text.action === 'resolve' && onResolve && (
        <Button size="sm" variant="ghost" className={coarseTarget} onClick={onResolve}>
          Resolve
        </Button>
      )}
      {text.action === 'sign-in' && (
        <>
          <a
            href={SIGN_IN_PATH}
            target="_blank"
            rel="noopener"
            className={cn(
              'inline-flex h-control items-center rounded-md px-2 text-sm font-medium text-primary-text underline',
              coarseTarget,
            )}
          >
            Sign in<span className="sr-only"> (opens in a new tab)</span>
          </a>
          {onRetry && (
            <Button size="sm" variant="ghost" className={coarseTarget} onClick={onRetry}>
              Try again
            </Button>
          )}
        </>
      )}
      {text.action === 'reload-app' && (
        <Button
          size="sm"
          variant="ghost"
          className={coarseTarget}
          onClick={() => window.location.reload()}
        >
          Reload page
        </Button>
      )}
    </span>
  );
}
