import { Icons } from '@cat/ui';
import { Fragment } from 'react';
import { Link, useLocation } from 'react-router';
import { useAppI18n } from '../i18n/use-app-t';
import { linkButtonClass } from './link-button-class';

export function NotFoundPage() {
  const { pathname } = useLocation();
  const { t, parts } = useAppI18n();
  return (
    <div className="mx-auto grid w-full max-w-lg justify-items-start gap-3 px-4 py-10">
      <h1 className="font-heading text-2xl font-bold">{t('notFound.title')}</h1>
      <p className="break-all text-text-muted">
        {parts('notFound.body', { path: <code className="font-mono">{pathname}</code> }).map(
          (part, i) => (
            <Fragment key={i}>{part}</Fragment>
          ),
        )}
      </p>
      <Link to="/boards" className={linkButtonClass}>
        <Icons.LayoutGrid aria-hidden />
        {t('common.goToBoards')}
      </Link>
    </div>
  );
}
