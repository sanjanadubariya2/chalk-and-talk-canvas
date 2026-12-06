import { EmptyState, Icons } from '@cat/ui';

/**
 * `/boards` placeholder (A1-T5). The board list needs sign-in (A1-T3) and the boards API; until
 * then the page says so instead of showing sample boards.
 */
export function BoardsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
      <h1 className="font-heading text-2xl font-bold">Boards</h1>
      <p className="mt-1 text-text-muted">Your teaching boards will be listed here.</p>
      <EmptyState
        className="mt-6"
        tone="unavailable"
        icon={<Icons.LayoutGrid />}
        title="Not available yet"
        description="Creating and opening boards needs sign-in, which is not available yet."
      />
    </div>
  );
}
