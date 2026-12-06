import type { FeatureFlag } from '@cat/contracts';
import { EmptyState, Icons, Spinner } from '@cat/ui';
import type { ReactNode } from 'react';
import { useFeatures } from '../features/features';

/** Renders a feature-flagged route, or an honest unavailable state when the flag is off. */
export function FeatureRoute({
  flag,
  children,
}: {
  flag: FeatureFlag | undefined;
  children: ReactNode;
}) {
  const { flags, status } = useFeatures();
  if (flag === undefined || flags[flag]) return <>{children}</>;
  if (status === 'loading') {
    return (
      <div className="grid flex-1 place-items-center p-8">
        <Spinner label="Checking which features are available" />
      </div>
    );
  }
  return (
    <EmptyState
      tone="unavailable"
      icon={<Icons.CircleOff />}
      title="Not available"
      description={
        status === 'error'
          ? 'This feature needs the server, which could not be reached.'
          : 'This feature is turned off on this server.'
      }
    />
  );
}
