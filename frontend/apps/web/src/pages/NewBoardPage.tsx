import { boardQueryKey, boardsQueryKey, createBoard, isApiError } from '@cat/api-client';
import { Button, EmptyState, Icons, Spinner } from '@cat/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApiClient } from '../api/api-client-context';
import { loginPathFor } from '../auth/return-to';
import { useAppT } from '../i18n/use-app-t';
import { describeBoardsError } from './boards/describe-boards-error';
import { linkButtonClass } from './link-button-class';

/** Title of a board made from `/boards/new`; the teacher renames it from the board list. */
export const NEW_BOARD_TITLE = 'Untitled board';

/**
 * `/boards/new`: creates an empty board (`POST /boards`) and opens it, replacing this address in
 * the history so Back does not create another one.
 */
export function NewBoardPage() {
  const t = useAppT();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: () => createBoard(client, NEW_BOARD_TITLE),
    onSuccess: (board) => {
      queryClient.setQueryData(boardQueryKey(board.id), board);
      void queryClient.invalidateQueries({ queryKey: boardsQueryKey });
      void navigate(`/boards/${board.id}`, { replace: true });
    },
  });
  // Once per visit, also under StrictMode's double effects (the ref survives the remount).
  const started = useRef(false);
  const { mutate } = create;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);

  if (create.isError) {
    const signedOut = isApiError(create.error) && create.error.status === 401;
    return (
      <div role="alert">
        <EmptyState
          className="mt-6"
          tone="unavailable"
          icon={signedOut ? <Icons.LogIn /> : <Icons.CloudOff />}
          title={signedOut ? t('boards.newPage.signedOut.title') : t('boards.newPage.failed')}
          description={
            signedOut ? t('boards.newPage.signedOut.body') : describeBoardsError(create.error, t)
          }
          action={
            signedOut ? (
              <Link
                to={loginPathFor({ pathname: '/boards/new', search: '', hash: '' })}
                className={linkButtonClass}
              >
                {t('boards.signIn')}
              </Link>
            ) : (
              <Button onClick={() => create.mutate()}>{t('common.tryAgain')}</Button>
            )
          }
        />
      </div>
    );
  }
  return (
    <div className="grid flex-1 place-items-center p-8">
      <Spinner label={t('boards.newPage.creating')} />
    </div>
  );
}
