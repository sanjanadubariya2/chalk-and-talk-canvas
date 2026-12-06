import { isApiError } from '@cat/api-client';
import { Button, Icons } from '@cat/ui';
import { useFeatures } from '../features/features';

/**
 * Shown when `GET /system/capabilities` fails. Every feature is then off, and the user is told
 * why instead of seeing features silently disappear.
 */
export function CapabilitiesNotice() {
  const { status, error, retry, checking } = useFeatures();
  if (status !== 'error') return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-warning-subtle px-4 py-2 text-sm text-text"
    >
      <Icons.TriangleAlert aria-hidden className="size-icon shrink-0 text-warning" />
      <p className="min-w-0 flex-1">
        <strong className="font-semibold">Server features are unavailable.</strong>{' '}
        {describe(error)} Features that need the server are turned off until it responds.
      </p>
      <Button
        size="sm"
        variant="secondary"
        loading={checking}
        onClick={retry}
        className="pointer-coarse:min-h-11"
      >
        Try again
      </Button>
    </div>
  );
}

function describe(error: unknown): string {
  if (!isApiError(error)) return 'The capabilities check failed.';
  if (error.code === 'NETWORK_ERROR') return 'The server could not be reached.';
  if (error.code === 'UNEXPECTED_RESPONSE') {
    return error.status === 200
      ? 'The server sent capabilities in an unexpected format.'
      : `The server answered with status ${error.status}.`;
  }
  return `The server answered with ${error.code} (status ${error.status}).`;
}
