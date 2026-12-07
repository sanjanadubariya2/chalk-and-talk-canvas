import { boardsQueryKey, type ApiClient } from '@cat/api-client';
import type { PersistenceSession } from '@cat/canvas-engine';
import { Button, Dialog } from '@cat/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { saveAsCopy } from './save-as-copy';

type Busy = 'reload' | 'copy' | null;

/**
 * The conflict dialog (contract §4, ADR-020): the server copy changed elsewhere, so this save was
 * refused and nothing was overwritten. Reload the saved board, or save this version as a copy.
 * Closing it keeps working; nothing saves until the conflict is resolved.
 */
export function ConflictDialog({
  open,
  onOpenChange,
  session,
  client,
  title,
  localCopyWorks,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  session: PersistenceSession;
  client: ApiClient;
  title: string | undefined;
  localCopyWorks: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<Busy>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const stale = session.getState().conflict?.reason === 'stale-recovery';

  const reload = async () => {
    setBusy('reload');
    setFailure(null);
    try {
      await session.reload();
      onOpenChange(false);
    } catch {
      setFailure('The saved board could not be loaded. Check the connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    setBusy('copy');
    setFailure(null);
    try {
      const id = await saveAsCopy(client, session, title);
      await session.dispose({ discardLocalChanges: true });
      void queryClient.invalidateQueries({ queryKey: boardsQueryKey });
      onOpenChange(false);
      void navigate(`/boards/${id}`);
    } catch {
      setFailure('The copy could not be saved. Check the connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy !== null) return;
        // A later conflict starts without the last attempt's error.
        if (!next) setFailure(null);
        onOpenChange(next);
      }}
      title="This board was changed somewhere else"
      description={
        stale
          ? 'The changes you restored were made on an older version of this board, so they can’t replace the saved board.'
          : 'It was saved from another tab or device after you opened it, so your latest changes were not saved over it.'
      }
      footer={
        <>
          <Button
            variant="secondary"
            loading={busy === 'reload'}
            disabled={busy === 'copy'}
            onClick={() => void reload()}
          >
            Reload the saved board
          </Button>
          <Button
            variant="primary"
            loading={busy === 'copy'}
            disabled={busy === 'reload'}
            onClick={() => void copy()}
          >
            Save my version as a copy
          </Button>
        </>
      }
    >
      <div className="grid gap-2 text-sm text-text">
        <p>
          <strong className="font-semibold">Reload</strong> shows the saved board and drops your
          unsaved changes. <strong className="font-semibold">Save as a copy</strong> keeps your
          version as a new board and opens it.
        </p>
        <p className="text-text-muted">
          {localCopyWorks
            ? 'Until you choose, your changes are kept on this device and nothing is saved.'
            : 'Until you choose, nothing is saved. Keep this tab open.'}
        </p>
        {failure && (
          <p role="alert" className="font-medium text-danger">
            {failure}
          </p>
        )}
      </div>
    </Dialog>
  );
}
