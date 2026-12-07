import { boardQueryKey, fetchBoard, isApiError, isUuid } from '@cat/api-client';
import { Spinner, cn } from '@cat/ui';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router';
import { useApiClient } from '../api/api-client-context';
import { CapabilitiesNotice } from '../layout/CapabilitiesNotice';
import { BOARD_AREA_ID, openShellWindow } from '../windows/open-window';
import { WindowHost } from '../windows/WindowHost';
import { BoardBottomBars } from './BoardBottomBars';
import { BoardSidebar } from './BoardSidebar';
import { BoardActions, BoardIdentity } from './BoardTopBars';
import { useBoardUi } from './board-ui-store';
import { BoardRuntimeContext, resetCanvasTool, type BoardRuntimeValue } from './board-runtime';
import { BoardCopilotHost } from './copilot/BoardCopilotHost';
import { BoardNotFound } from './BoardNotFound';
import { CategoryTray } from './CategoryTray';
import { CommandBar } from './CommandBar';
import { TeachMode } from './teach/TeachMode';
import { Dock } from './Dock';
import { useBoardLayout } from './use-board-layout';

/** The canvas, with the renderer and the engine: its own chunk, loaded with the board. */
const BoardCanvas = lazy(() => import('./canvas/BoardCanvas'));

/** Stable hook for tests: the element the canvas fills. */
export const BOARD_CANVAS_TEST_ID = 'board-canvas';

/** Edge gap of the floating bars, with the device's safe areas. */
const GAP = {
  top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)',
  bottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)',
  left: 'max(0.75rem, env(safe-area-inset-left, 0px))',
  right: 'max(0.75rem, env(safe-area-inset-right, 0px))',
};
/** Below the top bars: the gap, a bar (control height plus padding) and a little space. */
const BELOW_TOP_BAR = `calc(${GAP.top} + var(--cat-control-h) + 1.75rem)`;
/** Above the bottom bars, likewise. */
const ABOVE_BOTTOM_BAR = `calc(${GAP.bottom} + var(--cat-control-h) + 1.75rem)`;
/** The width a side dock takes, plus a gap. */
const SIDE_DOCK = `calc(${GAP.left} + var(--cat-tool) * 1.3 + 1.25rem)`;
/** The height of the phone's bottom dock, plus a gap. */
const PHONE_DOCK = `calc(${GAP.bottom} + var(--cat-tool) + 1.25rem)`;
const SIDEBAR_SPACE = 'calc(min(var(--cat-sidebar-w), 100vw - 6rem) + 1.5rem)';

/**
 * The board screen (A1-T6): full-screen chrome around the canvas in the approved prototype layout
 * (master-product-definition §2): the dock and its trays, top and bottom bars, the right sidebar,
 * the command bar and floating tool windows. It adapts to phones, tablets, laptops and flat panels
 * (ADR-025). The canvas (A1-T4) is a separate chunk with the renderer, loaded on demand: it opens
 * the board, autosaves it and hands the open board to the chrome through `BoardRuntimeContext`.
 */
export function BoardWorkspace() {
  const { boardId = '' } = useParams();
  const valid = isUuid(boardId);
  const client = useApiClient();
  const board = useQuery({
    queryKey: boardQueryKey(boardId),
    queryFn: ({ signal }) => fetchBoard(client, boardId, signal),
    enabled: valid,
  });
  const [runtime, setRuntime] = useState<BoardRuntimeValue>({ phase: 'loading', runtime: null });
  const layout = useBoardLayout();
  const openTray = useBoardUi((s) => s.openTray);
  const setCommandBarOpen = useBoardUi((s) => s.setCommandBarOpen);
  const closeTray = useBoardUi((s) => s.closeTray);
  const setTeaching = useBoardUi((s) => s.setTeaching);
  const openRuntime = valid ? runtime.runtime : null;
  // Teach mode (A1-T14) replaces the chrome once the board is open.
  const teaching = useBoardUi((s) => s.teaching) && openRuntime !== null;
  const { phone, dockSide, reach } = layout;
  const sidebarDocked = layout.sidebarDocked && !teaching;
  const vertical = dockSide !== 'bottom';

  // Ctrl K (Cmd K on a Mac) opens the command bar and Ctrl F the Find on board window, from
  // anywhere on the board screen, except in Teach mode, which shows nothing but the teaching tools.
  useEffect(() => {
    if (teaching) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setCommandBarOpen(true);
      } else if (key === 'f') {
        // The board is drawn on a canvas, so the browser's own find can't see its text.
        e.preventDefault();
        openShellWindow('find');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandBarOpen, teaching]);

  // Trays, the command bar and the tool belong to this visit of the board screen.
  useEffect(
    () => () => {
      closeTray();
      setCommandBarOpen(false);
      setTeaching(false);
      resetCanvasTool();
    },
    [closeTray, setCommandBarOpen, setTeaching],
  );

  const title = !valid
    ? 'Board not found'
    : (board.data?.title ??
      (board.isError
        ? isApiError(board.error) && board.error.status === 404
          ? 'Board not found'
          : 'Board'
        : 'Opening board…'));

  const sidebarOnLeft = dockSide === 'right';
  const leftInset = sidebarDocked && sidebarOnLeft ? SIDEBAR_SPACE : GAP.left;
  const rightInset = sidebarDocked && !sidebarOnLeft ? SIDEBAR_SPACE : GAP.right;
  const canvasArea: CSSProperties = {
    left: sidebarDocked && sidebarOnLeft ? `calc(${SIDEBAR_SPACE} - 0.75rem)` : 0,
    right: sidebarDocked && !sidebarOnLeft ? `calc(${SIDEBAR_SPACE} - 0.75rem)` : 0,
  };

  const dockArea: CSSProperties = vertical
    ? {
        top: BELOW_TOP_BAR,
        bottom: ABOVE_BOTTOM_BAR,
        ...(dockSide === 'left' ? { left: GAP.left } : { right: GAP.right }),
      }
    : { bottom: phone ? GAP.bottom : ABOVE_BOTTOM_BAR };

  const bottomBars: CSSProperties = {
    bottom: phone ? PHONE_DOCK : GAP.bottom,
    left: vertical && dockSide === 'left' ? `max(${SIDE_DOCK}, ${leftInset})` : leftInset,
    right: vertical && dockSide === 'right' ? `max(${SIDE_DOCK}, ${rightInset})` : rightInset,
  };

  return (
    <BoardRuntimeContext value={valid ? runtime : { phase: 'failed', runtime: null }}>
      <BoardCopilotHost boardId={boardId} title={board.data?.title}>
        <div
          className="flex h-dvh flex-col overflow-hidden bg-bg text-text"
          data-dock-side={dockSide}
          data-reach={reach || undefined}
        >
          {!teaching && <CapabilitiesNotice />}
          <div id={BOARD_AREA_ID} className="relative min-h-0 flex-1 overflow-hidden">
            <main aria-label="Board" className="absolute inset-y-0" style={canvasArea}>
              <div
                data-testid={BOARD_CANVAS_TEST_ID}
                className="absolute inset-0 overflow-hidden bg-canvas"
              >
                {valid ? (
                  <Suspense
                    fallback={
                      <div className="grid h-full place-items-center">
                        <Spinner label="Opening the board" />
                      </div>
                    }
                  >
                    <BoardCanvas
                      key={boardId}
                      boardId={boardId}
                      title={board.data?.title}
                      client={client}
                      onRuntime={setRuntime}
                    />
                  </Suspense>
                ) : (
                  <BoardNotFound />
                )}
              </div>
            </main>

            {teaching && openRuntime ? (
              <TeachMode engine={openRuntime.engine} />
            ) : (
              <>
                <div
                  className="pointer-events-none absolute z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-2 md:max-w-[calc(50%-1.5rem)]"
                  style={{ top: GAP.top, left: leftInset }}
                >
                  <BoardIdentity title={title} />
                </div>

                {!reach && (
                  <div
                    className="pointer-events-none absolute z-20 flex max-w-[calc(100%-1.5rem)] justify-end"
                    style={{
                      top: phone ? `calc(${GAP.top} + var(--cat-control-h) + 1.5rem)` : GAP.top,
                      right: rightInset,
                    }}
                  >
                    <BoardActions layout={layout} />
                  </div>
                )}

                <div
                  className={cn(
                    'pointer-events-none absolute z-[22] flex gap-2',
                    vertical
                      ? dockSide === 'left'
                        ? 'flex-row items-start'
                        : 'flex-row-reverse items-start'
                      : 'left-1/2 max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-col-reverse items-center',
                  )}
                  style={dockArea}
                >
                  <Dock side={dockSide} phone={phone} />
                  {openTray && <CategoryTray tray={openTray} side={dockSide} />}
                </div>

                <div
                  className={cn(
                    'pointer-events-none absolute z-20 flex flex-wrap items-end gap-2',
                    reach ? 'justify-between' : 'justify-center',
                  )}
                  style={bottomBars}
                >
                  <BoardBottomBars layout={layout} />
                </div>

                <BoardSidebar layout={layout} />
                <WindowHost />
                <CommandBar />
              </>
            )}
          </div>
        </div>
      </BoardCopilotHost>
    </BoardRuntimeContext>
  );
}
