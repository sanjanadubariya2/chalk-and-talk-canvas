import {
  boardsQueryKey,
  copySharedBoard,
  fetchSharedBoard,
  isApiError,
  sharedBoardQueryKey,
} from '@cat/api-client';
import { Button, Icons, Spinner } from '@cat/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useApiClient } from '../api/api-client-context';
import { loginPathFor } from '../auth/return-to';
import { useCurrentUser } from '../auth/session';
import { describeBoardsError } from './boards/describe-boards-error';
import { linkButtonClass } from './link-button-class';

const SharedBoardCanvas = lazy(() => import('../board/canvas/SharedBoardCanvas'));

/** The same page for an unknown, revoked or expired link, or a deleted board (sharing.md §4). */
function LinkNotWorking() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-4 text-text">
      <section
        aria-labelledby="shared-gone-title"
        className="grid max-w-md justify-items-start gap-3"
      >
        <Icons.Link2Off aria-hidden className="size-8 text-text-muted" />
        <h1 id="shared-gone-title" className="font-heading text-2xl font-bold">
          This link doesn’t work
        </h1>
        <p className="text-text-muted">
          The board isn’t shared at this address. Check that the link is complete, or ask the
          teacher who sent it for a new one.
        </p>
        <Link to="/boards" className={linkButtonClass}>
          Go to my boards
        </Link>
      </section>
    </main>
  );
}

function describeCopyError(error: unknown): string {
  if (isApiError(error) && error.status === 404) {
    return 'This board is no longer shared, so it can’t be copied.';
  }
  if (isApiError(error) && error.status === 429) {
    return error.retryAfterSeconds
      ? `You have copied a lot of boards recently. Try again in ${Math.ceil(error.retryAfterSeconds / 60)} minutes.`
      : 'You have copied a lot of boards recently. Try again later.';
  }
  return describeBoardsError(error);
}

/**
 * Viewer route `/s/{token}` (A1-T7, sharing.md §9): a shared board, read-only, with "Copy to my
 * boards". Public: no session is needed to look. Never shows who shared the board.
 */
export function SharedBoardPage() {
  const { token = '' } = useParams();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: user } = useCurrentUser();
  const view = useQuery({
    queryKey: sharedBoardQueryKey(token),
    queryFn: ({ signal }) => fetchSharedBoard(client, token, signal),
    retry: false,
  });
  const gone = useCallback(() => {
    queryClient.setQueryData(sharedBoardQueryKey(token), null);
  }, [queryClient, token]);
  const copy = useMutation({
    mutationFn: () => copySharedBoard(client, token),
    onSuccess: (board) => {
      void queryClient.invalidateQueries({ queryKey: boardsQueryKey });
      void navigate(`/boards/${board.id}`);
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 401) {
        void navigate(loginPathFor(location));
      }
    },
  });

  if (view.isPending) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg">
        <Spinner label="Opening the shared board" />
      </main>
    );
  }
  if (view.isError) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg p-4 text-text">
        <div role="alert" className="grid max-w-md justify-items-start gap-3">
          <h1 className="font-heading text-2xl font-bold">The shared board couldn’t be opened</h1>
          <p className="text-text-muted">{describeBoardsError(view.error)}</p>
          <Button onClick={() => void view.refetch()} className="pointer-coarse:min-h-11">
            Try again
          </Button>
        </div>
      </main>
    );
  }
  if (view.data === null) return <LinkNotWorking />;

  const copyFailed =
    copy.isError && !(isApiError(copy.error) && copy.error.status === 401) ? copy.error : null;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg text-text">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <Icons.Presentation aria-hidden className="size-icon shrink-0 text-primary" />
        <h1 className="min-w-0 flex-1 truncate font-heading text-base font-bold">
          {view.data.title}
        </h1>
        <span className="inline-flex items-center gap-1 rounded-full bg-surface-sunken px-2 py-0.5 text-xs font-medium text-text-muted">
          <Icons.Eye aria-hidden className="size-3.5" />
          View only
        </span>
        <Button
          icon={<Icons.Copy />}
          loading={copy.isPending}
          className="pointer-coarse:min-h-11"
          onClick={() => {
            if (user === null) void navigate(loginPathFor(location));
            else copy.mutate();
          }}
        >
          Copy to my boards
        </Button>
      </header>
      {user === null && (
        <p className="border-b border-border bg-surface px-3 py-1.5 text-xs text-text-muted">
          To copy this board, sign in or create an account. Looking needs no account.
        </p>
      )}
      {copyFailed && (
        <p role="alert" className="border-b border-border bg-danger-subtle px-3 py-1.5 text-sm">
          {describeCopyError(copyFailed)}
        </p>
      )}
      <main aria-label="Shared board" className="relative min-h-0 flex-1 overflow-hidden bg-canvas">
        <Suspense
          fallback={
            <div className="grid h-full place-items-center">
              <Spinner label="Opening the board" />
            </div>
          }
        >
          <SharedBoardCanvas token={token} onGone={gone} />
        </Suspense>
      </main>
    </div>
  );
}
