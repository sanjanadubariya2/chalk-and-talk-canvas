/**
 * @cat/canvas-engine/view: the PixiJS renderer (ADR-004, Provisional), the DOM controller and the
 * React binding (A2-T2). Kept apart from the DOM-free core (`@cat/canvas-engine`) so the core
 * stays renderer-independent. Lazy-load this entry with the board page.
 */
export { CanvasView } from './CanvasView';
export { useEngineSelector } from './use-engine-selector';
export type { CanvasViewProps } from './CanvasView';
export { CanvasController, browserEnv, KEY_PAN_PX, KEY_ZOOM_FACTOR } from './canvas-controller';
export type {
  CanvasControllerOptions,
  CanvasPluginSource,
  ControllerEnv,
} from './canvas-controller';
export { ContentViolation } from './overlay/content-guard';
export { PixiRenderer, MAX_EXPORT_SIDE, MAX_EXPORT_PIXELS } from './pixi-renderer';
export { exportPageSvg, pageContentBounds } from './export/svg-export';
export type {
  EmbeddedImage,
  PageExportOptions,
  PageSvg,
  PngExportOptions,
} from './export/svg-export';
export { createAssetEmbedder, MAX_EMBED_BYTES } from './export/asset-embed';
export type { AssetEmbedder, AssetEmbedderOptions } from './export/asset-embed';
export type {
  AssetResolver,
  FrameResult,
  ImageExportRequest,
  ImageExportResult,
  OperationGhost,
  RenderSize,
  Renderer,
  RendererOptions,
} from './renderer';
export { backingResolution, DEFAULT_MAX_BACKING_PIXELS, MIN_RESOLUTION } from './resolution';
export { nextTextResolution, clampTextResolution } from './text-resolution';
export { createCanvasMeasureString, createTextLayout } from './dom-text';
export type { TextLayoutOptions } from './dom-text';
export {
  layoutText,
  FONT_STACKS,
  LINE_HEIGHT,
  cssFont,
  defaultFontStack,
  resolveFontStack,
} from './text-layout';
export type {
  TextLayout,
  LaidOutLine,
  LaidOutSegment,
  MeasureString,
  FontStackResolver,
} from './text-layout';
export { strokeOutline } from './stroke-outline';

// Plugin API, view half (A2-T3, approved 2026-12-06; docs/modules/canvas-engine/plugin-api.md).
export { createPluginRegistry } from './plugins/registry';
export type { AppPluginRegistry } from './plugins/registry';
export type {
  CanvasPlugin,
  PluginRegistry,
  CustomElementDefinition,
  RenderContext,
  FillPaint,
  StrokePaint,
  PathStyle,
  TextStyle,
  BitmapSource,
  AssetState,
  OverlayDefinition,
  OverlayHost,
  WorldLayer,
  WorldLayerOptions,
  ScreenRect,
} from './plugins/plugin-api';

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
