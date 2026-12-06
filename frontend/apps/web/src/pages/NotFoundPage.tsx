import { Icons } from '@cat/ui';
import { Link, useLocation } from 'react-router';
import { linkButtonClass } from './link-button-class';

export function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <div className="mx-auto grid w-full max-w-lg justify-items-start gap-3 px-4 py-10">
      <h1 className="font-heading text-2xl font-bold">Page not found</h1>
      <p className="break-all text-text-muted">
        There is no page at <code className="font-mono">{pathname}</code>.
      </p>
      <Link to="/boards" className={linkButtonClass}>
        <Icons.LayoutGrid aria-hidden />
        Go to boards
      </Link>
    </div>
  );
}
