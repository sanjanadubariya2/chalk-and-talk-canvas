import { CopilotHostContext, type AssistantContext, type CopilotHost } from '@cat/ai-assistant';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useFeatures } from '../../features/features';
import { useBoardRuntime, type BoardRuntime } from '../board-runtime';

const noSub = () => () => undefined;

/** The selected element ids as one string, so the snapshot stays stable between changes. */
function useSelectionKey(runtime: BoardRuntime | null): string {
  return useSyncExternalStore(
    runtime ? (cb) => runtime.engine.selection.subscribe(cb) : noSub,
    () => (runtime ? [...runtime.engine.selection.get()].sort().join(' ') : ''),
  );
}

/** "Page 1 of 3" for the page on screen, kept in step with the document. */
function usePageLabel(runtime: BoardRuntime | null): { pageId: string; label: string } | null {
  const key = useSyncExternalStore(
    runtime ? (cb) => runtime.engine.store.subscribe(cb) : noSub,
    () => {
      if (!runtime) return null;
      const pageId = runtime.currentPageId();
      const order = runtime.engine.doc.pageOrder;
      return `${pageId}|${String(order.indexOf(pageId) + 1)}|${String(order.length)}`;
    },
  );
  if (key === null) return null;
  const [pageId = '', n = '1', of = '1'] = key.split('|');
  return { pageId, label: `Page ${n} of ${of}` };
}

/**
 * Why the board's latest edits could not be saved before a Copilot message. The panel shows its
 * own "save failed" state; this only has to reject.
 */
class UnsavedBoardError extends Error {
  constructor(readonly status: string) {
    super(`The board could not be saved first (${status}).`);
  }
}

export interface BoardCopilotHostProps {
  boardId: string;
  /** The board's title, once loaded. */
  title: string | undefined;
  children: ReactNode;
}

/**
 * The Copilot tab's host on the board screen (A1-T8, CR-A6-9, CR-A6-10). The tab itself comes from
 * `@cat/ai-assistant`; the shell provides:
 * - capabilities: `features.ai` from the server, so the tab shows its honest state while AI is off;
 * - the board context: board, page on screen and selection (no lesson link exists yet);
 * - the canvas port: proposals preview through the canvas and apply as one undo step;
 * - `flushPendingSave`: saves the latest edits before a message is sent, rejecting if it can't;
 * - `getPlacement`: the middle of the visible board.
 *
 * The HTTP client stays `null` until the raw streaming request helper exists in `@cat/api-client`
 * (CR-A6-1), so nothing is sent anywhere yet.
 */
export function BoardCopilotHost({ boardId, title, children }: BoardCopilotHostProps) {
  const { status, flags } = useFeatures();
  const { runtime } = useBoardRuntime();
  const selectionKey = useSelectionKey(runtime);
  const page = usePageLabel(runtime);
  const pageId = page?.pageId;
  const pageLabel = page?.label;

  // One port per open board, so selection changes do not hand the panel a new one.
  const canvasPort = useMemo(() => runtime?.proposalPort, [runtime]);

  const host = useMemo((): CopilotHost => {
    const context: AssistantContext | null =
      runtime && pageId !== undefined && pageLabel !== undefined
        ? {
            boardId,
            boardTitle: title ?? 'Untitled board',
            pageId,
            pageLabel,
            selectedElementIds: selectionKey === '' ? [] : selectionKey.split(' '),
            lessonId: null,
            lessonTitle: null,
          }
        : null;
    return {
      capabilities: { status, aiEnabled: status === 'ready' && flags.ai },
      client: null,
      context,
      ...(canvasPort ? { canvasPort } : {}),
      ...(runtime
        ? {
            flushPendingSave: async () => {
              const state = await runtime.session.flush();
              if (state.status !== 'saved') throw new UnsavedBoardError(state.status);
            },
            getPlacement: () => runtime.visibleCentre(),
          }
        : {}),
    };
  }, [boardId, title, runtime, pageId, pageLabel, selectionKey, status, flags.ai, canvasPort]);

  return <CopilotHostContext value={host}>{children}</CopilotHostContext>;
}
