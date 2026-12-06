import { Icons, getCanvasSurface } from '@cat/ui';

const PAPER = getCanvasSurface('paper');

/**
 * Stands where the board canvas will be. The real `CanvasView` (@cat/canvas-engine) is mounted in
 * A1-T4, once boards can be opened and saved. Until then this shows the empty Paper surface with
 * its grid and says plainly that the board cannot be opened: no sample strokes, no fake content.
 */
/** Stable hook for tests and for A1-T4, which mounts `CanvasView` into this element. */
export const BOARD_CANVAS_TEST_ID = 'board-canvas';

export function CanvasPlaceholder({ boardId }: { boardId: string | undefined }) {
  return (
    <>
      <div
        role="region"
        aria-label="Board canvas"
        data-testid={BOARD_CANVAS_TEST_ID}
        data-canvas-surface={PAPER.id}
        className="absolute inset-0 overflow-hidden bg-canvas"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--cat-canvas-pattern) 1px, transparent 1px), linear-gradient(to bottom, var(--cat-canvas-pattern) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />
      <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
        <section
          aria-labelledby="board-placeholder-title"
          className="pointer-events-auto grid max-w-sm justify-items-start gap-2 rounded-xl border border-border bg-surface p-4 text-text shadow-md"
        >
          <div className="flex items-center gap-2">
            <Icons.Info aria-hidden className="size-icon shrink-0 text-info" />
            <h2 id="board-placeholder-title" className="font-sans text-base font-semibold">
              This board can’t be opened yet
            </h2>
          </div>
          <p className="text-sm text-text-muted">
            Opening and saving boards arrives with sign-in and saving. Nothing drawn here could be
            kept, so drawing is off for now.
          </p>
          {boardId && (
            <p className="text-xs break-all text-text-subtle">
              Board address: <code className="font-mono">{boardId}</code>
            </p>
          )}
        </section>
      </div>
    </>
  );
}
