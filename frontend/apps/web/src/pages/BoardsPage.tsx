import {
  boardListQueryKey,
  boardQueryKey,
  boardsQueryKey,
  createBoard,
  deleteBoard,
  fetchBoards,
  isApiError,
  renameBoard,
  type BoardSummary,
} from '@cat/api-client';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  Icons,
  Input,
  Skeleton,
  useToast,
} from '@cat/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApiClient } from '../api/api-client-context';
import { loginPathFor } from '../auth/return-to';
import { BoardTitleDialog, ConfirmDeleteDialog } from './boards/board-dialogs';
import { describeBoardsError } from './boards/describe-boards-error';
import { linkButtonClass } from './link-button-class';

const PAGE_SIZE = 48;

const editedFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function edited(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : `Edited ${editedFormat.format(date)}`;
}

type OpenDialog =
  | { kind: 'create' }
  | { kind: 'rename'; board: BoardSummary }
  | { kind: 'delete'; board: BoardSummary }
  | null;

/**
 * `/boards` (A1-T4): the signed-in teacher's boards from `GET /boards`, newest first, with search,
 * create, rename and delete. Loading, empty, no-results, signed-out and error states say what is
 * happening; nothing is shown that the server did not return.
 */
export function BoardsPage() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const searchId = useId();
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<OpenDialog>(null);

  const params = { q, page, size: PAGE_SIZE };
  const boards = useQuery({
    queryKey: boardListQueryKey(params),
    queryFn: ({ signal }) => fetchBoards(client, params, signal),
    placeholderData: keepPreviousData,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: boardsQueryKey });

  const create = useMutation({
    mutationFn: (title: string) => createBoard(client, title),
    onSuccess: (board) => {
      void invalidate();
      queryClient.setQueryData(boardQueryKey(board.id), board);
      setDialog(null);
      void navigate(`/boards/${board.id}`);
    },
  });
  const rename = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => renameBoard(client, id, title),
    onSuccess: (board) => {
      queryClient.setQueryData(boardQueryKey(board.id), board);
      void invalidate();
      setDialog(null);
      toast({ title: 'Board renamed', description: `It is now called “${board.title}”.` });
    },
  });
  const remove = useMutation({
    mutationFn: (board: BoardSummary) => deleteBoard(client, board.id),
    onSuccess: (_, board) => {
      queryClient.removeQueries({ queryKey: boardQueryKey(board.id) });
      void invalidate();
      setDialog(null);
      toast({ title: 'Board deleted', description: `“${board.title}” was deleted.` });
    },
  });

  const signedOut = isApiError(boards.error) && boards.error.status === 401;
  const openDialog = (next: OpenDialog) => {
    create.reset();
    rename.reset();
    remove.reset();
    setDialog(next);
  };

  let body;
  if (signedOut) {
    body = (
      <EmptyState
        className="mt-6"
        tone="unavailable"
        icon={<Icons.LogIn />}
        title="Sign in to see your boards"
        description="Boards are kept in your account, so they are there on any device you sign in on."
        action={
          <Link
            to={loginPathFor({ pathname: '/boards', search: '', hash: '' })}
            className={linkButtonClass}
          >
            Sign in
          </Link>
        }
      />
    );
  } else if (boards.isPending) {
    body = (
      <div aria-busy="true" className="mt-6">
        <span role="status" className="sr-only">
          Loading your boards
        </span>
        <ul aria-hidden className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="grid gap-2 rounded-xl border border-border bg-surface p-4">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </li>
          ))}
        </ul>
      </div>
    );
  } else if (boards.isError) {
    body = (
      <div role="alert" className="mt-6">
        <EmptyState
          tone="unavailable"
          icon={<Icons.CloudOff />}
          title="Your boards couldn’t be loaded"
          description={describeBoardsError(boards.error)}
          action={
            <Button loading={boards.isFetching} onClick={() => void boards.refetch()}>
              Try again
            </Button>
          }
        />
      </div>
    );
  } else if (boards.data.items.length === 0) {
    body = q ? (
      <EmptyState
        className="mt-6"
        icon={<Icons.SearchX />}
        title="No boards match"
        description={`No board title contains “${q}”.`}
        action={
          <Button variant="secondary" onClick={() => setSearch('')}>
            Clear the search
          </Button>
        }
      />
    ) : (
      <EmptyState
        className="mt-6"
        icon={<Icons.LayoutGrid />}
        title="No boards yet"
        description="Create a board to start drawing, writing and teaching."
        action={
          <Button icon={<Icons.Plus />} onClick={() => openDialog({ kind: 'create' })}>
            Create your first board
          </Button>
        }
      />
    );
  } else {
    const { items, totalItems } = boards.data;
    const pages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    body = (
      <>
        <ul
          aria-label="Your boards"
          aria-busy={boards.isPlaceholderData}
          className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {items.map((board) => (
            <li
              key={board.id}
              className="relative flex items-start gap-2 rounded-xl border border-border bg-surface p-4 shadow-xs focus-within:border-primary hover:border-border-strong"
            >
              <div className="grid min-w-0 flex-1 gap-1">
                <Link
                  to={`/boards/${board.id}`}
                  className="truncate font-sans text-base font-semibold text-text after:absolute after:inset-0 after:rounded-xl hover:underline"
                >
                  {board.title}
                </Link>
                <span className="text-xs text-text-muted">{edited(board.updatedAt)}</span>
              </div>
              <BoardMenu
                board={board}
                onRename={() => openDialog({ kind: 'rename', board })}
                onDelete={() => openDialog({ kind: 'delete', board })}
              />
            </li>
          ))}
        </ul>
        {pages > 1 && (
          <nav aria-label="Board pages" className="mt-6 flex items-center justify-center gap-3">
            <Button
              variant="secondary"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </Button>
            <span className="text-sm text-text-muted">
              Page {page + 1} of {pages}
            </span>
            <Button
              variant="secondary"
              disabled={page + 1 >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </nav>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold">Boards</h1>
          <p className="mt-1 text-text-muted">Your teaching boards, most recently edited first.</p>
        </div>
        {!signedOut && (
          <Button icon={<Icons.Plus />} onClick={() => openDialog({ kind: 'create' })}>
            New board
          </Button>
        )}
      </div>
      {!signedOut && (
        <div className="mt-4 grid max-w-sm gap-1.5">
          <label htmlFor={searchId} className="text-sm font-medium text-text">
            Search boards
          </label>
          <Input
            id={searchId}
            type="search"
            value={search}
            placeholder="Board title"
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
      )}
      {body}

      <BoardTitleDialog
        open={dialog?.kind === 'create'}
        onClose={() => setDialog(null)}
        title="New board"
        submitLabel="Create board"
        initialValue=""
        pending={create.isPending}
        error={create.error}
        onSubmit={(title) => create.mutate(title)}
      />
      <BoardTitleDialog
        open={dialog?.kind === 'rename'}
        onClose={() => setDialog(null)}
        title="Rename board"
        submitLabel="Save name"
        initialValue={dialog?.kind === 'rename' ? dialog.board.title : ''}
        pending={rename.isPending}
        error={rename.error}
        onSubmit={(title) => {
          if (dialog?.kind === 'rename') rename.mutate({ id: dialog.board.id, title });
        }}
      />
      <ConfirmDeleteDialog
        board={dialog?.kind === 'delete' ? dialog.board : null}
        onClose={() => setDialog(null)}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={(board) => remove.mutate(board)}
      />
    </div>
  );
}

/** A board's options. Dialogs open once the menu has handed focus back to its trigger. */
function BoardMenu({
  board,
  onRename,
  onDelete,
}: {
  board: BoardSummary;
  onRename: () => void;
  onDelete: () => void;
}) {
  const afterClose = useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`Options for ${board.title}`}
          icon={<Icons.Ellipsis />}
          tooltip={false}
          className="relative z-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={() => {
          const run = afterClose.current;
          afterClose.current = null;
          if (run) window.setTimeout(run, 0);
        }}
      >
        <DropdownMenuItem onSelect={() => (afterClose.current = onRename)}>
          <Icons.Pencil />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => (afterClose.current = onDelete)}>
          <Icons.Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
