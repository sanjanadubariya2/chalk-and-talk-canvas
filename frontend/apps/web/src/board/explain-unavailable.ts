import { useToast } from '@cat/ui';
import { useCallback } from 'react';

/**
 * A control whose feature is not available yet stays focusable (`aria-disabled`), names the reason
 * in its accessible description and tooltip, and says why when it is activated. It is never a
 * silent no-op, and the explanation does not depend on hover (ADR-025: touch has none).
 */
export function useExplainUnavailable(): (label: string, reason: string) => void {
  const toast = useToast();
  return useCallback(
    (label: string, reason: string) =>
      toast({ title: `${label} isn’t available yet`, description: reason }),
    [toast],
  );
}

/** Classes for an `aria-disabled` control: visibly inactive, no hover feedback. */
export const unavailableClass =
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-transparent aria-disabled:hover:text-text-muted';

/** At least 44 CSS px on coarse pointers, whatever the UI size (ADR-025). */
export const coarseTarget = 'pointer-coarse:min-h-11 pointer-coarse:min-w-11';
