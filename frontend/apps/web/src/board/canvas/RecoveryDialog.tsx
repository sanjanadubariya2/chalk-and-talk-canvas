import type { OpenedBoard, SessionStart } from '@cat/canvas-engine';
import { Button, Dialog } from '@cat/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formatSavedAt } from './format-time';

/**
 * The recovery prompt (persistence.md §5, ADR-020): this browser kept changes that the server
 * never confirmed. The teacher restores or discards them; nothing is applied without asking.
 * Closing the prompt goes back to the boards and keeps the local copy for later.
 */
export function RecoveryDialog({
  opened,
  onStart,
}: {
  opened: OpenedBoard;
  onStart(start: SessionStart): void;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const offer = opened.recovery;
  if (!offer) return null;

  const discard = async () => {
    setBusy(true);
    setFailed(false);
    try {
      onStart(await opened.discardRecovery());
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const when = formatSavedAt(offer.savedAt);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void navigate('/boards');
      }}
      title="Restore unsaved changes?"
      description={`This browser kept changes to this board from ${when} that were not saved.`}
      footer={
        offer.unusable ? (
          <Button variant="danger" loading={busy} onClick={() => void discard()}>
            Discard these changes
          </Button>
        ) : (
          <>
            <Button variant="secondary" loading={busy} onClick={() => void discard()}>
              Discard them
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => onStart(opened.restoreRecovery())}
            >
              Restore my changes
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-2 text-sm text-text">
        {offer.unusable ? (
          <p>
            These changes were made with a newer version of Chalk-and-Talk and can’t be opened here.
            You can discard them, or close this message to keep them for later.
          </p>
        ) : offer.basedOnCurrent ? (
          <p>Restoring them puts them back on the board and saves them.</p>
        ) : (
          <p className="rounded-md bg-warning-subtle p-3 text-text">
            <strong className="font-semibold">
              The board was saved somewhere else since then.
            </strong>{' '}
            If you restore these changes, they can’t replace the newer board, but you can save them
            as a copy.
          </p>
        )}
        <p className="text-text-muted">Discarding opens the board as it was last saved.</p>
        {failed && (
          <p role="alert" className="font-medium text-danger">
            The changes could not be discarded. Try again.
          </p>
        )}
      </div>
    </Dialog>
  );
}
