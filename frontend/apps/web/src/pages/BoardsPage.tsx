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
import { useDeferredValue, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApiClient } from '../api/api-client-context';
import { loginPathFor } from '../auth/return-to';
import type { AppT } from '../i18n/catalogues';
import { useAppI18n, useAppT } from '../i18n/use-app-t';
import { BoardTitleDialog, ConfirmDeleteDialog } from './boards/board-dialogs';
import { describeBoardsError } from './boards/describe-boards-error';
import { linkButtonClass } from './link-button-class';

const PAGE_SIZE = 48;

const EDITED_FORMAT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};

function edited(iso: string, t: AppT, format: Intl.DateTimeFormat): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : t('boards.edited', { date: format.format(date) });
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
  const { t, locale } = useAppI18n();
  const editedFormat = useMemo(() => new Intl.DateTimeFormat(locale, EDITED_FORMAT), [locale]);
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
      toast({
        title: t('boards.renamed.title'),
        description: t('boards.renamed.body', { title: board.title }),
      });
    },
  });
  const remove = useMutation({
    mutationFn: (board: BoardSummary) => deleteBoard(client, board.id),
    onSuccess: (_, board) => {
      queryClient.removeQueries({ queryKey: boardQueryKey(board.id) });
      void invalidate();
      setDialog(null);
      toast({
        title: t('boards.deleted.title'),
        description: t('boards.deleted.body', { title: board.title }),
      });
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
        title={t('boards.signedOut.title')}
        description={t('boards.signedOut.body')}
        action={
          <Link
            to={loginPathFor({ pathname: '/boards', search: '', hash: '' })}
            className={linkButtonClass}
          >
            {t('boards.signIn')}
          </Link>
        }
      />
    );
  } else if (boards.isPending) {
    body = (
      <div aria-busy="true" className="mt-6">
        <span role="status" className="sr-only">
          {t('boards.loading')}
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
          title={t('boards.loadFailed')}
          description={describeBoardsError(boards.error, t)}
          action={
            <Button loading={boards.isFetching} onClick={() => void boards.refetch()}>
              {t('common.tryAgain')}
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
        title={t('boards.noMatch.title')}
        description={t('boards.noMatch.body', { query: q })}
        action={
          <Button variant="secondary" onClick={() => setSearch('')}>
            {t('boards.clearSearch')}
          </Button>
        }
      />
    ) : (
      <EmptyState
        className="mt-6"
        icon={<Icons.LayoutGrid />}
        title={t('boards.empty.title')}
        description={t('boards.empty.body')}
        action={
          <Button icon={<Icons.Plus />} onClick={() => openDialog({ kind: 'create' })}>
            {t('boards.createFirst')}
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
          aria-label={t('boards.list')}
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
                <span className="text-xs text-text-muted">
                  {edited(board.updatedAt, t, editedFormat)}
                </span>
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
          <nav
            aria-label={t('boards.pages')}
            className="mt-6 flex items-center justify-center gap-3"
          >
            <Button
              variant="secondary"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              {t('boards.previous')}
            </Button>
            <span className="text-sm text-text-muted">
              {t('boards.pageOf', { page: page + 1, pages })}
            </span>
            <Button
              variant="secondary"
              disabled={page + 1 >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t('boards.next')}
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
          <h1 className="font-heading text-2xl font-bold">{t('boards.title')}</h1>
          <p className="mt-1 text-text-muted">{t('boards.intro')}</p>
        </div>
        {!signedOut && (
          <Button icon={<Icons.Plus />} onClick={() => openDialog({ kind: 'create' })}>
            {t('boards.new')}
          </Button>
        )}
      </div>
      {!signedOut && (
        <div className="mt-4 grid max-w-sm gap-1.5">
          <label htmlFor={searchId} className="text-sm font-medium text-text">
            {t('boards.search.label')}
          </label>
          <Input
            id={searchId}
            type="search"
            value={search}
            placeholder={t('boards.search.placeholder')}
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
        title={t('boards.new')}
        submitLabel={t('boards.createDialog.submit')}
        initialValue=""
        pending={create.isPending}
        error={create.error}
        onSubmit={(title) => create.mutate(title)}
      />
      <BoardTitleDialog
        open={dialog?.kind === 'rename'}
        onClose={() => setDialog(null)}
        title={t('boards.renameDialog.title')}
        submitLabel={t('boards.renameDialog.submit')}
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
  const t = useAppT();
  const afterClose = useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={t('boards.options', { title: board.title })}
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
          {t('boards.rename')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => (afterClose.current = onDelete)}>
          <Icons.Trash2 />
          {t('boards.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
