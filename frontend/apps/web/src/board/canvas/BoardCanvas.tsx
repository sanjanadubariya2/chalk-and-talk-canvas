import { assetContentPath, type ApiClient } from '@cat/api-client';
import {
  EngineCore,
  EraserTool,
  LineTool,
  PenTool,
  PersistenceSession,
  SelectTool,
  createUuidV7Generator,
  openBoard,
  toPersistenceError,
  type OpenedBoard,
  type PersistenceAdapter,
  type PersistenceError,
  type SessionStart,
  type Tool,
} from '@cat/canvas-engine';
import {
  CanvasView,
  bindPageLifecycle,
  browserConnectivity,
  createTextLayout,
  type CanvasController,
} from '@cat/canvas-engine/view';
import { Spinner } from '@cat/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useCanvasTool,
  type BoardPhase,
  type BoardRuntime,
  type BoardRuntimeValue,
  type CanvasToolId,
} from '../board-runtime';
import { createBoardFileApi } from './board-files';
import { BoardOpenFailed } from './BoardOpenFailed';
import { ConflictDialog } from './ConflictDialog';
import { createHttpPersistenceAdapter } from './http-persistence-adapter';
import { RecoveryDialog } from './RecoveryDialog';
import { recoveryStore } from './recovery-store';
import { replayOrder, startReplay } from './replay';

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
  const text = useMemo(() => createTextLayout(), []);
  const tools = useMemo<Record<CanvasToolId, Tool>>(
    () => ({
      select: new SelectTool(),
      pen: new PenTool('pen'),
      highlighter: new PenTool('highlighter'),
      eraser: new EraserTool(),
      line: new LineTool(),
    }),
    [],
  );
  const toolId = useCanvasTool((s) => s.tool);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [localCopyWorks, setLocalCopyWorks] = useState(true);
  // The mounted canvas's controller: replay and the File menu's pictures go through it.
  const [controller, setController] = useState<CanvasController | null>(null);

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
  const runtime = useMemo<BoardRuntime | null>(() => {
    if (!live) return null;
    const { engine } = live;
    // The canvas shows the document's first page (`pageId={null}`).
    const pageOnScreen = () => engine.doc.pageOrder[0] ?? '';
    return {
      engine,
      session: live.session,
      localCopyWorks,
      showConflict: () => setConflictOpen(true),
      retrySave: () => void live.session.flush(),
      startReplay: () => {
        const order = replayOrder(engine.doc, pageOnScreen());
        return controller && order.length > 0 ? startReplay(controller, order) : null;
      },
      files: createBoardFileApi({
        engine,
        client,
        controller: () => controller,
        pageOnScreen,
        layoutText: text.layout,
        resolveAsset,
      }),
    };
  }, [live, localCopyWorks, client, text, controller]);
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
        pageId={null}
        tool={tools[toolId]}
        layoutText={text.layout}
        resolveAsset={resolveAsset}
        debugLongFrames={DEBUG_LONG_FRAMES}
        onController={setController}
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
