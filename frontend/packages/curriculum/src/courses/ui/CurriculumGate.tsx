import { EmptyState, Icons, Spinner } from '@cat/ui';
import type { ReactNode } from 'react';
import { useCurriculumAvailability } from '../hooks';

/**
 * Shows its children only when the server offers curriculum (`capabilities.features.curriculum`).
 * Otherwise it says "Not available yet" instead of showing an editor that cannot save.
 */
export function CurriculumGate({ children }: { children: ReactNode }) {
  const availability = useCurriculumAvailability();
  if (availability === 'checking') {
    return (
      <div className="flex justify-center py-16">
        <Spinner label="Checking what this server offers" />
      </div>
    );
  }
  if (availability === 'available') return <>{children}</>;
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
      <EmptyState
        tone="unavailable"
        icon={<Icons.BookOpen />}
        title="Not available yet"
        description={
          availability === 'unavailable'
            ? 'Courses, units and lessons are not available on this server yet.'
            : 'The server could not be reached, so courses cannot be shown. Try again later.'
        }
      />
    </div>
  );
}
