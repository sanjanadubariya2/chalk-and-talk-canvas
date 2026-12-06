/**
 * Preview of an AI canvas proposal. Nothing reaches the board without the user pressing
 * "Place on board" after seeing what will be added; the plan is re-validated at that moment.
 * Without a canvas port (before A2-T3/A6-T3) the card shows the preview list only and says
 * that placing on the board is not available yet.
 */
import { useEffect, useId, useMemo, useState } from 'react';
import type { CanvasProposal } from '../protocol/schemas';
import {
  buildApplyPlan,
  reviewProposal,
  type ProposalCanvasPort,
} from '../proposal/proposal-review';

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

  useEffect(() => {
    if (!ghostOn || !canvasPort || !plan?.ok || status !== 'reviewing') return undefined;
    return canvasPort.showPreview(plan.value);
  }, [ghostOn, canvasPort, plan, status]);

  if (status === 'dismissed') {
    return <p className="cat-ai-proposal-dismissed">Suggestion dismissed: {proposal.summary}</p>;
  }

  const toggle = (index: number) =>
    setAccepted((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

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
    setStatus('applying');
    setGhostOn(false);
    try {
      await canvasPort.apply(fresh.value);
      setStatus('applied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <section className="cat-ai-proposal" aria-labelledby={headingId}>
      <h4 id={headingId}>
        Suggested for the board: {proposal.summary}
        {demo ? <span className="cat-ai-demo-badge"> (demo recording)</span> : null}
      </h4>
      {review?.boardChanged ? (
        <p role="note">The board changed since this suggestion was made.</p>
      ) : null}
      {review && !review.valid ? (
        <p role="alert">This suggestion no longer fits the board, so it can&apos;t be placed.</p>
      ) : null}

      <fieldset disabled={!canvasPort || status !== 'reviewing'}>
        <legend>{proposal.operations.length} changes. Untick any you don&apos;t want.</legend>
        <ul>
          {proposal.operations.map((op, index) => (
            <li key={index}>
              <label>
                <input
                  type="checkbox"
                  checked={accepted.has(index)}
                  onChange={() => toggle(index)}
                />{' '}
                {review?.operations[index]?.description ?? op.op}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {!canvasPort ? (
        <p className="cat-ai-not-available">
          Placing suggestions on the board is not available yet. You can read the suggestion here.
        </p>
      ) : status === 'applied' ? (
        <p role="status">Placed on the board. Use Undo to remove it.</p>
      ) : (
        <div className="cat-ai-proposal-actions">
          <button
            type="button"
            aria-pressed={ghostOn}
            onClick={() => setGhostOn((v) => !v)}
            disabled={!plan?.ok || status !== 'reviewing'}
          >
            {ghostOn ? 'Hide preview on board' : 'Preview on board'}
          </button>
          <button
            type="button"
            onClick={() => void place()}
            disabled={!plan?.ok || status !== 'reviewing'}
          >
            Place on board
          </button>
          <button
            type="button"
            onClick={() => setStatus('dismissed')}
            disabled={status === 'applying'}
          >
            Dismiss
          </button>
          {status === 'failed' ? (
            <p role="alert">This suggestion could not be applied safely. Nothing was changed.</p>
          ) : null}
        </div>
      )}
    </section>
  );
}
