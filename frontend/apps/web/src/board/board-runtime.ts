import type { ProposalCanvasPort } from '@cat/ai-assistant';
import type { EngineCore, PersistenceSession, SaveState, VisibilityPlan } from '@cat/canvas-engine';
import type { ShapeKind } from '@cat/contracts';
import type { BoardImportDeps, BoardImportResult, ImportKind } from '@cat/curriculum';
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
  /** The page on screen. */
  currentPageId(): string;
  /**
   * Improve visibility, step 2 (ADR-018): draws the plan's colours without changing the board.
   * Returns the function that ends the preview.
   */
  previewVisibility(plan: VisibilityPlan): () => void;
  /**
   * Copilot proposals (CR-A6-10): previewed through the canvas, applied as one undo step. Built in
   * the canvas chunk, so the engine's code stays out of the main chunk.
   */
  readonly proposalPort: ProposalCanvasPort;
  /** The world point at the middle of the visible board, where inserted content goes. */
  visibleCentre(): { x: number; y: number };
  /**
   * What `importFileIntoBoard` needs for the page on screen (CR-A5-11, and the Library tab in
   * CR-A5-13): the asset uploader, the server's limits, the target page and the visible area, and
   * pdf.js only while the server offers PDF import. Null until the server's limits are known.
   */
  importDeps(): BoardImportDeps | null;
  /**
   * Imports one picked file onto the page on screen. A `ready` result has already been applied as
   * one undo step; anything else changed nothing and says why.
   */
  importFile(file: File, kind: ImportKind): Promise<BoardImportResult>;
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
export const CANVAS_TOOLS = [
  'select',
  'pen',
  'highlighter',
  'eraser',
  'line',
  'arrow',
  'text',
  'sticky-note',
] as const;

/**
 * The 2D shapes the shape picker offers, in picker order: every schema shape except the sticky
 * note, which has its own tool. Listed here (type-checked against the schema, and compared with
 * `SHAPE_KINDS` in a test) so the main chunk does not load the schema module.
 */
export const PICKER_SHAPES = [
  'rectangle',
  'rounded-rectangle',
  'ellipse',
  'triangle',
  'right-triangle',
  'diamond',
  'parallelogram',
  'trapezium',
  'kite',
  'polygon',
  'semicircle',
  'sector',
  'ring',
  'star',
  'heart',
  'cross',
  'block-arrow',
  'cloud',
  'speech-bubble',
] as const satisfies readonly Exclude<ShapeKind, 'sticky-note'>[];
export type PickerShape = (typeof PICKER_SHAPES)[number];

export type CanvasToolId = (typeof CANVAS_TOOLS)[number] | `shape:${PickerShape}`;

export const CANVAS_TOOL_LABEL: Readonly<Record<(typeof CANVAS_TOOLS)[number], string>> = {
  select: 'Select',
  pen: 'Pen',
  highlighter: 'Highlighter',
  eraser: 'Eraser',
  line: 'Line',
  arrow: 'Arrow',
  text: 'Text',
  'sticky-note': 'Sticky note',
};

export const SHAPE_LABEL: Readonly<Record<PickerShape, string>> = {
  rectangle: 'Rectangle',
  'rounded-rectangle': 'Rounded rectangle',
  ellipse: 'Circle or ellipse',
  triangle: 'Triangle',
  'right-triangle': 'Right-angled triangle',
  diamond: 'Rhombus',
  parallelogram: 'Parallelogram',
  trapezium: 'Trapezium',
  kite: 'Kite',
  polygon: 'Regular polygon',
  semicircle: 'Semicircle',
  sector: 'Sector',
  ring: 'Ring',
  star: 'Star',
  heart: 'Heart',
  cross: 'Cross',
  'block-arrow': 'Block arrow',
  cloud: 'Cloud',
  'speech-bubble': 'Speech bubble',
};

/** The tool's name, as buttons and the status line say it. */
export function canvasToolLabel(id: CanvasToolId): string {
  return id.startsWith('shape:')
    ? SHAPE_LABEL[id.slice('shape:'.length) as PickerShape]
    : CANVAS_TOOL_LABEL[id as (typeof CANVAS_TOOLS)[number]];
}

/** Sides of a regular polygon, as the schema allows (3 to 12). */
export const POLYGON_SIDES = { min: 3, max: 12, initial: 6 } as const;

interface CanvasToolState {
  tool: CanvasToolId;
  /** Sides for the regular polygon tool. */
  polygonSides: number;
  setTool(tool: CanvasToolId): void;
  setPolygonSides(sides: number): void;
}

/** The active canvas tool: ephemeral UI state (CLAUDE.md §4). A board opens with the pen. */
export const useCanvasTool = create<CanvasToolState>()((set) => ({
  tool: 'pen',
  polygonSides: POLYGON_SIDES.initial,
  setTool: (tool) => set({ tool }),
  setPolygonSides: (sides) =>
    set({
      polygonSides: Math.min(POLYGON_SIDES.max, Math.max(POLYGON_SIDES.min, Math.round(sides))),
    }),
}));

export function resetCanvasTool(): void {
  useCanvasTool.setState({ tool: 'pen', polygonSides: POLYGON_SIDES.initial });
}
