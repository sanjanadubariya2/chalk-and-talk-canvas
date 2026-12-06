import { Button, Icons } from '@cat/ui';
import { isRouteErrorResponse, useRouteError } from 'react-router';

/**
 * Root error boundary. Rendered without the app layout, because the layout itself may be what
 * failed. Shows what happened and offers a reload; details stay in the console.
 */
export function RouteErrorPage() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`.trim()
    : error instanceof Error
      ? error.message
      : 'Unknown error';
  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-4 text-text">
      <div role="alert" className="grid max-w-lg justify-items-start gap-3">
        <Icons.TriangleAlert aria-hidden className="size-8 text-danger" />
        <h1 className="font-heading text-2xl font-bold">Something went wrong</h1>
        <p className="text-text-muted">
          This page could not be shown. Your boards are not affected by this error.
        </p>
        <p className="break-words rounded-md bg-surface-sunken px-3 py-2 font-mono text-sm">
          {message}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => window.location.reload()} className="pointer-coarse:min-h-11">
            Reload
          </Button>
          <Button
            variant="secondary"
            onClick={() => window.location.assign('/boards')}
            className="pointer-coarse:min-h-11"
          >
            Go to boards
          </Button>
        </div>
      </div>
    </main>
  );
}
