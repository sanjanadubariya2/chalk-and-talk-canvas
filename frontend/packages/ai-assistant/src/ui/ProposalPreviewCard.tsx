/**
 * Preview of an AI canvas proposal. Nothing reaches the board without the user pressing
 * "Place on board" after seeing what will be added; the plan is re-validated at that moment and
 * the engine checks it again as it applies it (one undo step). Without a canvas port the card
 * shows the preview list only and says that placing on the board is not available yet.
 */
import { Button, Icons, cn } from '@cat/ui';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CanvasProposal } from '../protocol/schemas';
import {
  buildApplyPlan,
  reviewProposal,
  type ApplyPlan,
  type ProposalCanvasPort,
} from '../proposal/proposal-review';
import type { ProposalCheck } from '../validation/proposal-validation';

type CardStatus = 'reviewing' | 'applying' | 'applied' | 'dismissed' | 'failed';

export interface ProposalPreviewCardProps {
  readonly proposal: CanvasProposal;
  readonly canvasPort: ProposalCanvasPort | undefined;
  readonly demo: boolean;
}

export function ProposalPreviewCard({ proposal, canvasPort, demo }: ProposalPreviewCardProps) {
  const headingId = useId();
  const [status, setStatus] = useState<CardStatus>('reviewing');
  const [accepted, setAccepted] = useState<ReadonlySet<number>>(
    () => new Set(proposal.operations.map((_, i) => i)),
  );
  const [ghostOn, setGhostOn] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  // Removes the ghost currently drawn on the board, if any.
  const removeGhost = useRef<(() => void) | null>(null);

  const review = useMemo(
    () =>
      canvasPort ? reviewProposal(proposal, canvasPort.getSnapshot(), canvasPort.boardId) : null,
    [proposal, canvasPort],
  );
  const plan = useMemo(
    () =>
      canvasPort
        ? buildApplyPlan(proposal, canvasPort.getSnapshot(), canvasPort.boardId, [...accepted])
        : null,
    [proposal, canvasPort, accepted],
  );

  // The ghost never outlives the card.
  useEffect(() => {
    const ghost = removeGhost;
    return () => {
      ghost.current?.();
      ghost.current = null;
    };
  }, []);

  const hideGhost = () => {
    removeGhost.current?.();
    removeGhost.current = null;
  };

  /** Redraws the ghost for `next`. False when there is nothing to show or the engine refused. */
  const drawGhost = (next: ProposalCheck<ApplyPlan> | null): boolean => {
    hideGhost();
    if (!canvasPort || !next?.ok) return false;
    try {
      removeGhost.current = canvasPort.showPreview(next.value);
      setPreviewFailed(false);
      return true;
    } catch {
      setPreviewFailed(true);
      return false;
    }
  };

  if (status === 'dismissed') {
    return (
      <p className="rounded-lg border border-border bg-surface-sunken p-3 text-xs text-text-muted">
        Suggestion dismissed: {proposal.summary}
      </p>
    );
  }

  const toggle = (index: number) => {
    const next = new Set(accepted);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setAccepted(next);
    if (ghostOn && canvasPort) {
      setGhostOn(
        drawGhost(
          buildApplyPlan(proposal, canvasPort.getSnapshot(), canvasPort.boardId, [...next]),
        ),
      );
    }
  };

  const togglePreview = () => {
    if (ghostOn) {
      hideGhost();
      setGhostOn(false);
    } else {
      setGhostOn(drawGhost(plan));
    }
  };

  const dismiss = () => {
    hideGhost();
    setGhostOn(false);
    setStatus('dismissed');
  };

  const place = async () => {
    if (!canvasPort) return;
    // Re-validate against the document as it is now (§7.5).
    const fresh = buildApplyPlan(proposal, canvasPort.getSnapshot(), canvasPort.boardId, [
      ...accepted,
    ]);
    if (!fresh.ok) {
      setStatus('failed');
      return;
    }
    hideGhost();
    setGhostOn(false);
    setStatus('applying');
    try {
      await canvasPort.apply(fresh.value);
      setStatus('applied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'grid gap-3 rounded-lg border-2 p-3',
        status === 'applied'
          ? 'border-border bg-surface-sunken'
          : 'border-accent bg-accent-subtle text-text',
      )}
    >
      <h4 id={headingId} className="flex items-start gap-2 text-sm font-semibold">
        <Icons.Sparkles aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          Suggested for the board: {proposal.summary}
          {demo ? <span className="font-normal"> (demo recording)</span> : null}
        </span>
      </h4>
      {review?.boardChanged ? (
        <p role="note" className="text-xs">
          The board changed since this suggestion was made.
        </p>
      ) : null}
      {review && !review.valid ? (
        <p role="alert" className="text-xs text-danger">
          This suggestion no longer fits the board, so it can&apos;t be placed.
        </p>
      ) : null}

      <fieldset disabled={!canvasPort || status !== 'reviewing'} className="grid gap-1">
        <legend className="mb-1 text-xs text-text-muted">
          {proposal.operations.length} changes. Untick any you don&apos;t want.
        </legend>
        <ul className="grid gap-1">
          {proposal.operations.map((op, index) => (
            <li key={index}>
              <label className="flex min-h-control-sm items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={accepted.has(index)}
                  onChange={() => toggle(index)}
                  className="size-4 accent-primary"
                />
                {review?.operations[index]?.description ?? op.op}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {!canvasPort ? (
        <p className="text-xs text-text-muted">
          Placing suggestions on the board is not available yet. You can read the suggestion here.
        </p>
      ) : status === 'applied' ? (
        <p role="status" className="flex items-center gap-1.5 text-sm">
          <Icons.Check aria-hidden className="size-4 text-success" />
          Placed on the board. Use Undo to remove it.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            icon={ghostOn ? <Icons.EyeOff /> : <Icons.Eye />}
            aria-pressed={ghostOn}
            onClick={togglePreview}
            disabled={!plan?.ok || status !== 'reviewing'}
          >
            {ghostOn ? 'Hide preview on board' : 'Preview on board'}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<Icons.Check />}
            loading={status === 'applying'}
            onClick={() => void place()}
            disabled={!plan?.ok || status !== 'reviewing'}
          >
            Place on board
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Icons.X />}
            onClick={dismiss}
            disabled={status === 'applying'}
          >
            Dismiss
          </Button>
          {previewFailed ? (
            <p role="alert" className="basis-full text-xs text-danger">
              This suggestion can&apos;t be previewed on the board.
            </p>
          ) : null}
          {status === 'failed' ? (
            <p role="alert" className="basis-full text-xs text-danger">
              This suggestion could not be applied safely. Nothing was changed.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
