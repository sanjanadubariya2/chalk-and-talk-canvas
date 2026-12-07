import { Icons, cn } from '@cat/ui';
import { REASON_CANVAS } from '../catalogue/catalogue';
import { barClass } from './bar-class';
import { BoardActions } from './BoardTopBars';
import { UnavailableButton, UnavailableIconButton } from './Unavailable';
import type { BoardLayout } from './use-board-layout';

/**
 * Zoom: out, level, in and fit. The canvas is not mounted yet (A1-T4), so there is no zoom level
 * to show: the level reads "–" rather than a number that would imply a working zoom.
 */
export function ZoomBar() {
  return (
    <div role="group" aria-label="Zoom" className={cn(barClass, 'flex items-center gap-1 p-1.5')}>
      <UnavailableIconButton
        label="Zoom out"
        reason={REASON_CANVAS}
        icon={<Icons.Minus />}
        tooltipSide="top"
      />
      <UnavailableButton
        label="Zoom level"
        reason={REASON_CANVAS}
        text={<span aria-hidden>–&thinsp;%</span>}
        variant="ghost"
        tooltipSide="top"
        className="w-[calc(var(--cat-control-h)*1.6)] px-0 tabular-nums"
      />
      <UnavailableIconButton
        label="Zoom in"
        reason={REASON_CANVAS}
        icon={<Icons.Plus />}
        tooltipSide="top"
      />
      <UnavailableIconButton
        label="Fit to screen"
        reason={REASON_CANVAS}
        icon={<Icons.Maximize />}
        tooltipSide="top"
      />
    </div>
  );
}

/** Pages: previous, the page list, next and add. Unavailable until a board is loaded. */
export function PageBar() {
  return (
    <div role="group" aria-label="Pages" className={cn(barClass, 'flex items-center gap-1 p-1.5')}>
      <UnavailableIconButton
        label="Previous page"
        reason={REASON_CANVAS}
        icon={<Icons.ChevronLeft />}
        tooltipSide="top"
      />
      <UnavailableButton
        label="Page list"
        reason={REASON_CANVAS}
        text={
          <span aria-hidden className="inline-flex items-center gap-1">
            – / –
            <Icons.ChevronDown />
          </span>
        }
        variant="ghost"
        tooltipSide="top"
        className="px-2 tabular-nums"
      />
      <UnavailableIconButton
        label="Next page"
        reason={REASON_CANVAS}
        icon={<Icons.ChevronRight />}
        tooltipSide="top"
      />
      <UnavailableIconButton
        label="Add page"
        reason={REASON_CANVAS}
        icon={<Icons.Plus />}
        tooltipSide="top"
      />
    </div>
  );
}

/**
 * The bottom row: zoom (not on phones) and pages, centred; at flat-panel density the board actions
 * join them, spread across the bottom within reach (master-product-definition §3.5).
 */
export function BoardBottomBars({
  layout,
  title,
}: {
  layout: BoardLayout;
  /** The board's title, for file names (File menu). */
  title: string | undefined;
}) {
  return (
    <>
      {!layout.phone && <ZoomBar />}
      <PageBar />
      {layout.reach && <BoardActions layout={layout} title={title} />}
    </>
  );
}
