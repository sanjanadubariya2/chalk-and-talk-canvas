import { Button, Icons } from '@cat/ui';
import { useFeatures } from '../features/features';
import { useAppT } from '../i18n/use-app-t';
import { describeCapabilitiesError } from './describe-capabilities-error';

/**
 * Shown when `GET /system/capabilities` fails. Every feature is then off, and the user is told
 * why instead of seeing features silently disappear.
 */
export function CapabilitiesNotice() {
  const { status, error, retry, checking } = useFeatures();
  const t = useAppT();
  if (status !== 'error') return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-warning-subtle px-4 py-2 text-sm text-text"
    >
      <Icons.TriangleAlert aria-hidden className="size-icon shrink-0 text-warning" />
      <p className="min-w-0 flex-1">
        <strong className="font-semibold">{t('capabilities.unavailable')}</strong>{' '}
        {describeCapabilitiesError(error, t)} {t('capabilities.offUntilResponds')}
      </p>
      <Button
        size="sm"
        variant="secondary"
        loading={checking}
        onClick={retry}
        className="pointer-coarse:min-h-11"
      >
        {t('common.tryAgain')}
      </Button>
    </div>
  );
}
