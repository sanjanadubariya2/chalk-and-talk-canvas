import { Button, Dialog, Field, Input, Spinner } from '@cat/ui';
import { useDeferredValue, useState } from 'react';
import { useBoardSearch } from '../hooks';
import type { BoardRef } from '../types';
import { errorMessage } from './messages';

export interface BoardPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentBoardId: string | null;
  pending: boolean;
  error: string | null;
  onPick: (board: BoardRef) => void;
}

/** Choose one of the teacher's boards to link to a lesson, searching by title. */
export function BoardPickerDialog(props: BoardPickerDialogProps) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Link a board"
      description="Choose one of your boards for this lesson."
    >
      {props.open && <PickerBody {...props} />}
    </Dialog>
  );
}

function PickerBody({ currentBoardId, pending, error, onPick }: BoardPickerDialogProps) {
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim());
  const boards = useBoardSearch(q, true);

  return (
    <div className="grid gap-4">
      <Field label="Search boards">
        {(p) => (
          <Input {...p} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        )}
      </Field>
      {boards.status === 'pending' && <Spinner label="Loading boards" />}
      {boards.status === 'error' && (
        <p role="alert" className="text-sm font-medium text-danger">
          {errorMessage(boards.error)}
        </p>
      )}
      {boards.status === 'success' && boards.data.items.length === 0 && (
        <p className="text-sm text-text-muted">
          {q ? 'No boards match that search.' : 'You have no boards yet.'}
        </p>
      )}
      {boards.status === 'success' && boards.data.items.length > 0 && (
        <ul className="grid max-h-72 gap-1 overflow-auto" aria-label="Boards">
          {boards.data.items.map((board) => (
            <li key={board.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{board.title}</span>
              {board.id === currentBoardId ? (
                <span className="text-sm text-text-muted">Linked</span>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  aria-label={`Link ${board.title}`}
                  onClick={() => onPick(board)}
                >
                  Link
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
