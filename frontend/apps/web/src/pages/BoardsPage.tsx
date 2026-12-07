import { EmptyState, Icons } from '@cat/ui';
import { useAppT } from '../i18n/use-app-t';

/**
 * `/boards` placeholder (A1-T5). The board list needs sign-in (A1-T3) and the boards API; until
 * then the page says so instead of showing sample boards.
 */
export function BoardsPage() {
  const t = useAppT();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
      <h1 className="font-heading text-2xl font-bold">{t('boards.title')}</h1>
      <p className="mt-1 text-text-muted">{t('boards.intro')}</p>
      <EmptyState
        className="mt-6"
        tone="unavailable"
        icon={<Icons.LayoutGrid />}
        title={t('common.notAvailableYet')}
        description={t('boards.unavailable')}
      />
    </div>
  );
}
