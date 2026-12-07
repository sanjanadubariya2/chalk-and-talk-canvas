import { Icons } from '@cat/ui';
import { Link } from 'react-router';
import { linkButtonClass } from '../pages/link-button-class';

/** For an address that cannot be a board (board ids are UUIDs): nothing to open, nothing saved. */
export function BoardNotFound() {
  return (
    <div className="absolute inset-0 grid place-items-center p-4">
      <section
        aria-labelledby="board-not-found-title"
        className="grid max-w-sm justify-items-start gap-2 rounded-xl border border-border bg-surface p-4 text-text shadow-md"
      >
        <div className="flex items-center gap-2">
          <Icons.Info aria-hidden className="size-icon shrink-0 text-info" />
          <h2 id="board-not-found-title" className="font-sans text-base font-semibold">
            There’s no board at this address
          </h2>
        </div>
        <p className="text-sm text-text-muted">
          Open a board from your boards, or create a new one there.
        </p>
        <Link to="/boards" className={linkButtonClass}>
          Go to boards
        </Link>
      </section>
    </div>
  );
}
