import { Icons, Tooltip, cn } from '@cat/ui';
import { useId, type ReactNode } from 'react';
import { DOCK_TRAYS, REASON_CANVAS, TRAY_INFO } from '../catalogue/catalogue';
import { TRAY_ICON } from '../catalogue/icons';
import { useBoardUi } from './board-ui-store';
import { coarseTarget, useExplainUnavailable } from './explain-unavailable';
import { dockButtonId, trayPanelId } from './ids';
import type { DockSide } from './use-board-layout';
import { useRovingFocus } from './use-roving-focus';

const ITEM_IDS = ['select', 'pan', ...DOCK_TRAYS, 'toolbox'] as const;

const button = cn(
  'grid shrink-0 place-items-center rounded-md text-text-muted transition-colors duration-(--cat-duration-fast)',
  'hover:bg-hover hover:text-text active:bg-pressed [&_svg]:size-icon',
  coarseTarget,
);

function Separator({ vertical }: { vertical: boolean }) {
  return (
    <span
      aria-hidden
      className={cn('shrink-0 bg-border', vertical ? 'mx-1.5 my-1 h-px' : 'mx-1 my-1.5 w-px')}
    />
  );
}

/**
 * The board dock (master-product-definition §2): Select and Pan, the eight category trays and the
 * Toolbox. One tab stop; arrow keys move along it. Select and Pan need the board canvas, so they
 * explain that instead of doing nothing.
 */
export function Dock({ side, phone }: { side: DockSide; phone: boolean }) {
  const vertical = side !== 'bottom';
  const tooltipSide = side === 'left' ? 'right' : side === 'right' ? 'left' : 'top';
  const openTray = useBoardUi((s) => s.openTray);
  const toggleTray = useBoardUi((s) => s.toggleTray);
  const closeTray = useBoardUi((s) => s.closeTray);
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  const roving = useRovingFocus(ITEM_IDS);
  const explain = useExplainUnavailable();
  const reasonId = useId();

  const canvasTool = (id: 'select' | 'pan', label: string, shortcut: string, icon: ReactNode) => (
    <Tooltip content={`${label}: not available yet`} shortcut={shortcut} side={tooltipSide}>
      <button
        type="button"
        aria-label={label}
        aria-disabled="true"
        aria-describedby={reasonId}
        className={cn(
          button,
          'size-tool cursor-not-allowed opacity-45 hover:bg-transparent hover:text-text-muted',
        )}
        onClick={() => explain(label, REASON_CANVAS)}
        {...roving.itemProps(id)}
      >
        {icon}
      </button>
    </Tooltip>
  );

  return (
    <div
      role="toolbar"
      aria-label="Board dock"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && openTray) {
          e.preventDefault();
          closeTray();
          return;
        }
        roving.onKeyDown(e);
      }}
      className={cn(
        'pointer-events-auto flex max-h-full max-w-full shrink-0 gap-0.5 rounded-xl border border-border bg-surface p-1.5 shadow-md',
        vertical ? 'flex-col overflow-y-auto' : 'flex-row overflow-x-auto',
      )}
    >
      <span id={reasonId} hidden>
        Not available yet. {REASON_CANVAS}
      </span>
      {canvasTool('select', 'Select', 'V', <Icons.MousePointer2 />)}
      {canvasTool('pan', 'Pan', 'H', <Icons.Hand />)}
      <Separator vertical={vertical} />
      {DOCK_TRAYS.map((tray) => {
        const Icon = TRAY_ICON[tray];
        const { label, blurb } = TRAY_INFO[tray];
        const open = openTray === tray;
        return (
          <Tooltip key={tray} content={blurb} side={tooltipSide}>
            <button
              id={dockButtonId(tray)}
              type="button"
              aria-label={label}
              aria-expanded={open}
              aria-controls={open ? trayPanelId(tray) : undefined}
              onClick={() => toggleTray(tray)}
              className={cn(
                button,
                'content-center gap-0.5 px-0.5 aria-expanded:bg-primary-subtle aria-expanded:text-primary-text',
                // pointer-coarse repeats the density minimum: coarseTarget's 44 px minimum is
                // emitted after base utilities and would otherwise win at touch density.
                phone
                  ? 'size-tool'
                  : vertical
                    ? 'min-h-[calc(var(--cat-tool)*1.05)] pointer-coarse:min-h-[max(2.75rem,calc(var(--cat-tool)*1.05))] w-[calc(var(--cat-tool)*1.3)]'
                    : 'min-h-[calc(var(--cat-tool)*1.05)] pointer-coarse:min-h-[max(2.75rem,calc(var(--cat-tool)*1.05))] w-[calc(var(--cat-tool)*1.45)]',
              )}
              {...roving.itemProps(tray)}
            >
              <Icon aria-hidden />
              {!phone && (
                <span className="max-w-full truncate text-[calc(0.6875rem*var(--cat-type-scale))] leading-none font-semibold">
                  {label}
                </span>
              )}
            </button>
          </Tooltip>
        );
      })}
      <Separator vertical={vertical} />
      <Tooltip content="Toolbox: every feature, searchable" side={tooltipSide}>
        <button
          type="button"
          aria-label="Open the Toolbox"
          className={cn(button, 'size-tool')}
          onClick={() => {
            closeTray();
            showSidebarTab('toolbox');
          }}
          {...roving.itemProps('toolbox')}
        >
          <Icons.LayoutGrid aria-hidden />
        </button>
      </Tooltip>
    </div>
  );
}
