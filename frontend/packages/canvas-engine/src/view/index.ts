/**
 * @cat/canvas-engine/view: the PixiJS renderer (ADR-004, Provisional), the DOM controller and the
 * React binding (A2-T2). Kept apart from the DOM-free core (`@cat/canvas-engine`) so the core
 * stays renderer-independent. Lazy-load this entry with the board page.
 */
export { CanvasView } from './CanvasView';
export { useEngineSelector } from './use-engine-selector';
export type { CanvasViewProps } from './CanvasView';
export { CanvasController, browserEnv, KEY_PAN_PX, KEY_ZOOM_FACTOR } from './canvas-controller';
export type { CanvasControllerOptions, ControllerEnv } from './canvas-controller';
export { PixiRenderer } from './pixi-renderer';
export type { AssetResolver, FrameResult, RenderSize, Renderer, RendererOptions } from './renderer';
export { backingResolution, DEFAULT_MAX_BACKING_PIXELS, MIN_RESOLUTION } from './resolution';
export { nextTextResolution, clampTextResolution } from './text-resolution';
export { createCanvasMeasureString, createTextLayout } from './dom-text';
export { layoutText, FONT_STACKS, LINE_HEIGHT, cssFont } from './text-layout';
export type { TextLayout, LaidOutLine, LaidOutSegment, MeasureString } from './text-layout';
export { strokeOutline } from './stroke-outline';

// Persistence, browser side (A2-T4): local recovery, connectivity and page-hide flush.
export { IndexedDbRecoveryStore, RECOVERY_DB_NAME } from './persistence/indexeddb-recovery-store';
export { browserConnectivity, bindPageLifecycle } from './persistence/browser';
export { startLongFrameLogger } from './long-frame-logger';
export type {
  LongFrameLogger,
  LongFrameLoggerOptions,
  LongFrameRecord,
  LongFrameScript,
  CanvasFrameNote,
} from './long-frame-logger';
