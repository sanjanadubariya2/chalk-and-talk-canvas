import { Icons, Tooltip, cn } from '@cat/ui';
import { useId, type ReactNode } from 'react';
import {
  DOCK_TRAYS,
  REASON_BOARD_NOT_OPEN,
  REASON_CANVAS,
  TRAY_INFO,
} from '../catalogue/catalogue';
import { TRAY_ICON } from '../catalogue/icons';
import { CANVAS_TOOL_LABEL, useBoardRuntime, useCanvasTool } from './board-runtime';
import { useBoardUi } from './board-ui-store';
import { coarseTarget, useExplainUnavailable } from './explain-unavailable';
import { dockButtonId, trayPanelId } from './ids';
import type { DockSide } from './use-board-layout';
import { useRovingFocus } from './use-roving-focus';

const ITEM_IDS = ['select', 'pan', 'pen', ...DOCK_TRAYS, 'toolbox'] as const;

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
 * The board dock (master-product-definition §2): Select, Pan and the Pen, the eight category trays
 * and the Toolbox. One tab stop; arrow keys move along it. Select and the Pen switch the canvas tool
 * once the board is open; until then, and for Pan, which the canvas does not offer yet (pan with
 * Space and drag, or two fingers), they explain why instead of doing nothing.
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
  const notOpenId = useId();
  const { runtime } = useBoardRuntime();
  const activeTool = useCanvasTool((s) => s.tool);
  const setTool = useCanvasTool((s) => s.setTool);

  const unavailableTool = (
    id: 'select' | 'pan' | 'pen',
    label: string,
    shortcut: string | undefined,
    icon: ReactNode,
    reason: string,
    describedBy: string,
  ) => (
    <Tooltip
      content={`${label}: not available yet`}
      {...(shortcut ? { shortcut } : {})}
      side={tooltipSide}
    >
      <button
        type="button"
        aria-label={label}
        aria-disabled="true"
        aria-describedby={describedBy}
        className={cn(
          button,
          'size-tool cursor-not-allowed opacity-45 hover:bg-transparent hover:text-text-muted',
        )}
        onClick={() => explain(label, reason)}
        {...roving.itemProps(id)}
      >
        {icon}
      </button>
    </Tooltip>
  );

  const canvasTool = (id: 'select' | 'pen', icon: ReactNode) => {
    const label = CANVAS_TOOL_LABEL[id];
    if (!runtime) {
      return unavailableTool(id, label, undefined, icon, REASON_BOARD_NOT_OPEN, notOpenId);
    }
    return (
      <Tooltip content={label} side={tooltipSide}>
        <button
          type="button"
          aria-label={label}
          aria-pressed={activeTool === id}
          className={cn(
            button,
            'size-tool aria-pressed:bg-primary-subtle aria-pressed:text-primary-text',
          )}
          onClick={() => {
            setTool(id);
            closeTray();
          }}
          {...roving.itemProps(id)}
        >
          {icon}
        </button>
      </Tooltip>
    );
  };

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
      <span id={notOpenId} hidden>
        Not available yet. {REASON_BOARD_NOT_OPEN}
      </span>
      {canvasTool('select', <Icons.MousePointer2 />)}
      {unavailableTool('pan', 'Pan', 'H', <Icons.Hand />, REASON_CANVAS, reasonId)}
      {canvasTool('pen', <Icons.PenLine />)}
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
