import type { EngineCore, PersistenceSession, SaveState } from '@cat/canvas-engine';
import type { BoardFileApi } from './canvas/board-files';
import type { ReplaySession } from './canvas/replay';
import { createContext, useContext, useSyncExternalStore } from 'react';
import { create } from 'zustand';

/**
 * The open board, shared between the lazily loaded canvas (which owns the engine and the autosave
 * session) and the board chrome in the main chunk (save status, undo and redo, tool buttons).
 * Only type imports from the engine here: its code stays in the canvas chunk.
 */
export interface BoardRuntime {
  readonly engine: EngineCore;
  readonly session: PersistenceSession;
  /** False after the browser refused to keep a local copy (private mode, no IndexedDB, quota). */
  readonly localCopyWorks: boolean;
  /** Opens the conflict dialog (reload, or save as a copy). */
  showConflict(): void;
  /** Saves now, for example after an error or after signing in again. */
  retrySave(): void;
  /**
   * Starts replaying the page on screen (A1-T14) through the canvas's display filter, or returns
   * null when the page has nothing on it or the canvas isn't running.
   */
  startReplay(): ReplaySession | null;
  /** Printing, picture export and board files (A1-T14 File menu). */
  readonly files: BoardFileApi;
}

/** Where opening the board has got to; drives the chrome while the canvas chunk loads. */
export type BoardPhase = 'loading' | 'recovery' | 'ready' | 'failed';

export interface BoardRuntimeValue {
  phase: BoardPhase;
  runtime: BoardRuntime | null;
}

export const BoardRuntimeContext = createContext<BoardRuntimeValue>({
  phase: 'loading',
  runtime: null,
});

export function useBoardRuntime(): BoardRuntimeValue {
  return useContext(BoardRuntimeContext);
}

const noState = () => () => undefined;

/** The session's save state (ADR-020), or null while no board is open. */
export function useSaveState(runtime: BoardRuntime | null): SaveState | null {
  return useSyncExternalStore(
    runtime ? (cb) => runtime.session.subscribe(cb) : noState,
    () => runtime?.session.getState() ?? null,
  );
}

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
}

const NO_HISTORY: HistoryState = { canUndo: false, canRedo: false };
const historyCache = new WeakMap<EngineCore, HistoryState>();

function historyState(engine: EngineCore): HistoryState {
  const h = engine.commands.history;
  const next = { canUndo: h.canUndo(), canRedo: h.canRedo() };
  const prev = historyCache.get(engine);
  if (prev && prev.canUndo === next.canUndo && prev.canRedo === next.canRedo) return prev;
  historyCache.set(engine, next);
  return next;
}

/** Whether undo and redo can do anything right now. */
export function useHistoryState(runtime: BoardRuntime | null): HistoryState {
  return useSyncExternalStore(
    runtime ? (cb) => runtime.engine.commands.history.subscribe(cb) : noState,
    () => (runtime ? historyState(runtime.engine) : NO_HISTORY),
  );
}

/** Canvas tools the engine provides and the board offers (persistence of the choice: none). */
export const CANVAS_TOOLS = ['select', 'pen', 'highlighter', 'eraser', 'line'] as const;
export type CanvasToolId = (typeof CANVAS_TOOLS)[number];

export const CANVAS_TOOL_LABEL: Readonly<Record<CanvasToolId, string>> = {
  select: 'Select',
  pen: 'Pen',
  highlighter: 'Highlighter',
  eraser: 'Eraser',
  line: 'Line',
};

interface CanvasToolState {
  tool: CanvasToolId;
  setTool(tool: CanvasToolId): void;
}

/** The active canvas tool: ephemeral UI state (CLAUDE.md §4). A board opens with the pen. */
export const useCanvasTool = create<CanvasToolState>()((set) => ({
  tool: 'pen',
  setTool: (tool) => set({ tool }),
}));

export function resetCanvasTool(): void {
  useCanvasTool.setState({ tool: 'pen' });
}
