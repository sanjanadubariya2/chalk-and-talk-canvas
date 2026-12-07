import type { FeatureFlag } from '@cat/contracts';
import { EmptyState, Icons, Spinner } from '@cat/ui';
import type { ReactNode } from 'react';
import { useFeatures } from '../features/features';
import { useAppT } from '../i18n/use-app-t';

/** Renders a feature-flagged route, or an honest unavailable state when the flag is off. */
export function FeatureRoute({
  flag,
  children,
}: {
  flag: FeatureFlag | undefined;
  children: ReactNode;
}) {
  const { flags, status } = useFeatures();
  const t = useAppT();
  if (flag === undefined || flags[flag]) return <>{children}</>;
  if (status === 'loading') {
    return (
      <div className="grid flex-1 place-items-center p-8">
        <Spinner label={t('feature.checking')} />
      </div>
    );
  }
  return (
    <EmptyState
      tone="unavailable"
      icon={<Icons.CircleOff />}
      title={t('common.notAvailable')}
      description={status === 'error' ? t('feature.unreachable') : t('feature.off')}
    />
  );
}
