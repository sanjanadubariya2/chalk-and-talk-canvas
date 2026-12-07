import { Button, Spinner } from '@cat/ui';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAppT } from '../i18n/use-app-t';
import { describeSessionError } from './describe-session-error';
import { loginPathFor } from './return-to';
import { useCurrentUser } from './session';

/**
 * Route guard for `requiresAuth` routes. Signed out: go to sign-in and come back afterwards.
 * If the session cannot be checked (server unreachable), say so instead of guessing either way.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data: user, status, error, refetch, isFetching } = useCurrentUser();
  const location = useLocation();
  const t = useAppT();

  if (user) return <>{children}</>;
  if (user === null) return <Navigate to={loginPathFor(location)} replace />;
  if (status === 'pending') {
    return (
      <div className="grid min-h-60 flex-1 place-items-center p-8">
        <Spinner label={t('auth.session.checking')} />
      </div>
    );
  }
  return (
    <div role="alert" className="mx-auto grid max-w-md justify-items-start gap-3 px-4 py-10">
      <h1 className="font-heading text-2xl font-bold">{t('auth.session.failedTitle')}</h1>
      <p className="text-text-muted">{describeSessionError(error, t)}</p>
      <Button
        loading={isFetching}
        onClick={() => void refetch()}
        className="pointer-coarse:min-h-11"
      >
        {t('common.tryAgain')}
      </Button>
    </div>
  );
}
