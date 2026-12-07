import { assetContentPath, type ApiClient } from '@cat/api-client';
import {
  EngineCore,
  PersistenceSession,
  createUuidV7Generator,
  openBoard,
  worldBounds,
  DEFAULT_ZOOM_LIMITS,
  toPersistenceError,
  type OpenedBoard,
  type PersistenceAdapter,
  type PersistenceError,
  type SessionStart,
} from '@cat/canvas-engine';
import {
  CanvasView,
  type CanvasController,
  bindPageLifecycle,
  browserConnectivity,
  createTextLayout,
} from '@cat/canvas-engine/view';
import { createEngineProposalPort } from '@cat/ai-assistant';
import { Spinner } from '@cat/ui';
import '@cat/ui/handwriting-fonts.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useCanvasTool,
  type BoardPhase,
  type BoardRuntime,
  type BoardRuntimeValue,
} from '../board-runtime';
import { BoardOpenFailed } from './BoardOpenFailed';
import { createCanvasTools, styleForTool } from './canvas-tools';
import { createBoardFontStack } from './font-stack';
import { ConflictDialog } from './ConflictDialog';
import { createHttpPersistenceAdapter } from './http-persistence-adapter';
import { RecoveryDialog } from './RecoveryDialog';
import { resolvePageOnScreen, usePages, usePageTrail } from '../pages/pages';
import { recoveryStore } from './recovery-store';

export interface BoardCanvasProps {
  boardId: string;
  /** The board's title, for naming a copy. */
  title: string | undefined;
  client: ApiClient;
  /** Tells the board chrome how far opening has got, and hands it the open board. */
  onRuntime(value: BoardRuntimeValue): void;
}

interface Live {
  readonly engine: EngineCore;
  readonly session: PersistenceSession;
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'offer'; opened: OpenedBoard }
  | { kind: 'ready'; live: Live }
  | { kind: 'failed'; error: PersistenceError };

/** Long-frame diagnostics in development builds only (engine-architecture §11). */
const DEBUG_LONG_FRAMES = import.meta.env.DEV;

/** Owner assets only, through the same-origin content route (API contract §5). */
function resolveAsset(assetId: string): Promise<string | null> {
  const path = assetContentPath(assetId);
  return Promise.resolve(path ? new URL(path, window.location.origin).href : null);
}

/**
 * The board canvas (A1-T4), loaded on demand with the renderer. It opens the board through the
 * engine (`openBoard`), asks about local recovery when there is some, then runs the engine and
 * its autosave session (persistence.md §5, §9). The `CanvasView` mounts at once with no engine,
 * so the renderer warms up while the document loads.
 */
export default function BoardCanvas({ boardId, title, client, onRuntime }: BoardCanvasProps) {
  const adapter = useMemo(() => createHttpPersistenceAdapter(client), [client]);
  // Stable for the board's lifetime: a new text layout would recreate the editing session.
  const fontStack = useMemo(() => createBoardFontStack(), []);
  const text = useMemo(() => createTextLayout(undefined, { fontStack }), [fontStack]);
  const toolFor = useMemo(() => createCanvasTools(), []);
  const controller = useRef<CanvasController | null>(null);
  const onController = useCallback((c: CanvasController | null) => {
    controller.current = c;
  }, []);
  const toolId = useCanvasTool((s) => s.tool);
  const polygonSides = useCanvasTool((s) => s.polygonSides);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [localCopyWorks, setLocalCopyWorks] = useState(true);

  const createLive = useCallback(
    (start: SessionStart): Live => createSession(start, adapter, text.measureText),
    [adapter, text],
  );

  // 1. Open: the server copy first, then any local recovery (never the other way round).
  useEffect(() => {
    let cancelled = false;
    openBoard({
      boardId,
      adapter,
      recovery: recoveryStore(),
      onRecoveryError: () => {
        if (!cancelled) setLocalCopyWorks(false);
      },
    })
      .then((opened) => {
        if (cancelled) return;
        if (opened.recovery) {
          setPhase({ kind: 'offer', opened });
          return;
        }
        setPhase({ kind: 'ready', live: createLive(opened.startFromServer()) });
      })
      .catch((error: unknown) => {
        if (!cancelled) setPhase({ kind: 'failed', error: toPersistenceError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [boardId, adapter, createLive, attempt]);

  const live = phase.kind === 'ready' ? phase.live : null;
  const pages = usePages(live?.engine ?? null);
  // What the URL names, for the runtime's `currentPageId` (read on demand, outside render).
  const chosenPage = useRef<string | null>(null);
  const pageOnScreen = pages?.current ?? null;
  useEffect(() => {
    chosenPage.current = pageOnScreen;
  }, [pageOnScreen]);

  // 2. While the board is open: events, page lifecycle and the unload warning. Leaving the board
  // saves what is left, then stops; unsaved edits stay in local recovery (persistence.md §7).
  const pendingDispose = useRef<{ live: Live; timer: number } | null>(null);
  useEffect(() => {
    if (!live) return;
    // StrictMode runs effects twice: keep the session the first cleanup was about to dispose.
    if (pendingDispose.current?.live === live) {
      window.clearTimeout(pendingDispose.current.timer);
      pendingDispose.current = null;
    }
    const { session, engine } = live;
    const offEvents = session.onEvent((event) => {
      if (event.type === 'recovery-error') setLocalCopyWorks(false);
      if (event.type === 'conflict') setConflictOpen(true);
    });
    const offLifecycle = bindPageLifecycle(session);
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (session.getState().hasUnsavedChanges) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      offEvents();
      offLifecycle();
      window.removeEventListener('beforeunload', onBeforeUnload);
      const timer = window.setTimeout(() => {
        if (pendingDispose.current?.live === live) pendingDispose.current = null;
        void session.flush().finally(() => {
          void session.dispose();
          engine.dispose();
        });
      }, 0);
      pendingDispose.current = { live, timer };
    };
  }, [live]);

  // 3. Tell the chrome (save status, undo and redo, tools).
  const runtime = useMemo<BoardRuntime | null>(
    () =>
      live && {
        engine: live.engine,
        session: live.session,
        localCopyWorks,
        showConflict: () => setConflictOpen(true),
        retrySave: () => void live.session.flush(),
        // The page on screen (A1-T14): the chosen page while it exists, else the first.
        currentPageId: () =>
          resolvePageOnScreen(live.engine.doc, chosenPage.current, usePageTrail.getState().trail),
        previewVisibility: (plan) =>
          controller.current?.previewVisibility(plan) ?? (() => undefined),
        // Built when the Copilot host asks for it, never during render: previews read the canvas
        // controller only when one is drawn.
        get proposalPort() {
          return createEngineProposalPort({
            engine: live.engine,
            preview: {
              previewOperations: (pageId, operations) =>
                controller.current?.previewOperations(pageId, operations) ?? (() => undefined),
            },
            revision: live.session,
          });
        },
        reveal: (elementId) => {
          const view = controller.current;
          const el = live.engine.doc.elements[elementId];
          if (!view || !el) return;
          view.setPage(el.pageId);
          const box = worldBounds(el, live.engine.geometry, live.engine.doc.elements);
          if (box) {
            const { zoom } = view.getViewport();
            const { width, height } = view.getSize();
            // Keep the zoom unless the element is too big for 80% of the screen.
            const fit = Math.min(
              zoom,
              (width * 0.8) / Math.max(box.width, 1),
              (height * 0.8) / Math.max(box.height, 1),
            );
            const z = Math.max(fit, DEFAULT_ZOOM_LIMITS.min);
            view.setViewport({
              x: box.x + box.width / 2 - width / 2 / z,
              y: box.y + box.height / 2 - height / 2 / z,
              zoom: z,
            });
          }
          live.engine.selection.set(new Set([elementId]));
        },
        visibleCentre: () => {
          const view = controller.current;
          if (!view) return { x: 0, y: 0 };
          const { x, y, zoom } = view.getViewport();
          const { width, height } = view.getSize();
          return { x: x + width / 2 / zoom, y: y + height / 2 / zoom };
        },
      },
    [live, localCopyWorks],
  );
  const publicPhase: BoardPhase =
    phase.kind === 'offer' ? 'recovery' : phase.kind === 'ready' ? 'ready' : phase.kind;
  useEffect(() => {
    onRuntime({ phase: publicPhase, runtime });
  }, [onRuntime, publicPhase, runtime]);
  useEffect(() => () => onRuntime({ phase: 'loading', runtime: null }), [onRuntime]);

  if (phase.kind === 'failed') {
    return (
      <BoardOpenFailed
        error={phase.error}
        onRetry={() => {
          setPhase({ kind: 'loading' });
          setAttempt((a) => a + 1);
        }}
      />
    );
  }

  return (
    <>
      <CanvasView
        engine={live?.engine ?? null}
        pageId={pages ? pages.current : null}
        tool={toolFor(toolId, polygonSides)}
        style={styleForTool(toolId)}
        onController={onController}
        layoutText={text.layout}
        fontStack={fontStack}
        textLayout={text}
        resolveAsset={resolveAsset}
        debugLongFrames={DEBUG_LONG_FRAMES}
        aria-label="Lesson board"
        className="bg-canvas"
        containerStyle={{ position: 'absolute', inset: 0 }}
      />
      {phase.kind === 'loading' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-sm text-text shadow-sm">
            <Spinner size="sm" label={null} />
            <span role="status">Opening the board…</span>
          </span>
        </div>
      )}
      {phase.kind === 'offer' && (
        <RecoveryDialog
          opened={phase.opened}
          onStart={(start) => {
            setPhase({ kind: 'ready', live: createLive(start) });
            // A restored copy the server has moved past starts in conflict (persistence.md §5).
            if (start.conflict) setConflictOpen(true);
          }}
        />
      )}
      {live && (
        <ConflictDialog
          open={conflictOpen}
          onOpenChange={setConflictOpen}
          session={live.session}
          client={client}
          title={title}
          localCopyWorks={localCopyWorks}
        />
      )}
    </>
  );
}

function createSession(
  start: SessionStart,
  adapter: PersistenceAdapter,
  measureText: ConstructorParameters<typeof EngineCore>[1]['measureText'],
): Live {
  const engine = new EngineCore(start.doc, { measureText }, createUuidV7Generator());
  const session = new PersistenceSession(engine, start, {
    adapter,
    recovery: recoveryStore(),
    connectivity: browserConnectivity(),
  });
  return { engine, session };
}
