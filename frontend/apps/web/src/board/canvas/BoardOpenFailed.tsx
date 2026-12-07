import type { PersistenceError } from '@cat/canvas-engine';
import { Button, Icons } from '@cat/ui';
import { Link, useLocation } from 'react-router';
import { loginPathFor } from '../../auth/return-to';
import { linkButtonClass } from '../../pages/link-button-class';
import { describeOpenFailure } from './open-failure';

export function BoardOpenFailed({
  error,
  onRetry,
}: {
  error: PersistenceError;
  onRetry?: () => void;
}) {
  const text = describeOpenFailure(error);
  const { pathname } = useLocation();
  return (
    <div className="absolute inset-0 grid place-items-center bg-canvas p-4">
      <section
        role="alert"
        aria-labelledby="board-open-failed-title"
        className="grid max-w-sm justify-items-start gap-2 rounded-xl border border-border bg-surface p-4 text-text shadow-md"
      >
        <div className="flex items-center gap-2">
          <Icons.TriangleAlert aria-hidden className="size-icon shrink-0 text-warning" />
          <h2 id="board-open-failed-title" className="font-sans text-base font-semibold">
            {text.title}
          </h2>
        </div>
        <p className="text-sm text-text-muted">{text.body}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          {text.signIn && (
            <Link to={loginPathFor({ pathname, search: '', hash: '' })} className={linkButtonClass}>
              Sign in
            </Link>
          )}
          {text.retry && onRetry && (
            <Button variant="primary" onClick={onRetry}>
              Try again
            </Button>
          )}
          <Link to="/boards" className={linkButtonClass}>
            Back to boards
          </Link>
        </div>
      </section>
    </div>
  );
}
