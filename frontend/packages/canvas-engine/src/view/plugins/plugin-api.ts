/**
 * Plugin API, view half (A2-T3). Approved 2026-12-06 (`docs/modules/canvas-engine/plugin-api.md`).
 * Not exported until the implementation PR; Agents 4, 5 and 6 build on it only after that merges.
 *
 * Untrusted content (§1.6): `data`, document text and AI proposals never reach an HTML sink. Text
 * goes through `RenderContext.text` or `textContent`; asset URLs come only from `asset(assetId)`.
 *
 * No type here exposes PixiJS (P4): plugins draw through `RenderContext` and mount DOM or their
 * own WebGL canvas through `OverlayHost`, so ADR-004 can change the renderer without breaking them.
 */
import type { EngineCore } from '../../engine-core';
import type { Box, Vec2 } from '../../math/geometry';
import type { CustomElement, Dash, FontFamily, PageId } from '../../model/types';
import type {
  CustomElementModel,
  ElementOperation,
  SnapProvider,
  ToolDefinition,
} from '../../plugins/plugin-api';
import type { Viewport } from '../../viewport/viewport';

// ---------------------------------------------------------------------------------------------
// Registration (plugin-api.md §3)
// ---------------------------------------------------------------------------------------------

export interface CanvasPlugin {
  /** `"<package>/<name>"`, such as `"teaching-tools/instruments"`. */
  readonly id: string;
  readonly tools?: readonly ToolDefinition[];
  /** Definitions with different data types can share the list; each is checked on its own. */
  readonly elementTypes?: readonly CustomElementDefinition[];
  readonly overlays?: readonly OverlayDefinition[];
  readonly snapProviders?: readonly SnapProvider[];
}

export interface PluginRegistry {
  /**
   * Registers a plugin. Throws on a duplicate plugin id, tool id, overlay id or `customType`, or
   * on a `customType` outside the plugin's package. Returns a function that unregisters it.
   * Elements of a type registered after a board opened are re-indexed and redrawn.
   */
  registerPlugin(plugin: CanvasPlugin): () => void;
  tool(id: string): ToolDefinition | undefined;
  tools(): readonly ToolDefinition[];
  elementType(customType: string): CustomElementDefinition | undefined;
  /** Fires after any registration change. */
  subscribe(listener: () => void): () => void;
}

/** Proposed factory. One registry per app; pass it to `EngineCore` and `<CanvasView plugins>`. */
export type CreatePluginRegistry = () => PluginRegistry;

// ---------------------------------------------------------------------------------------------
// Custom elements (plugin-api.md §4)
// ---------------------------------------------------------------------------------------------

export interface CustomElementDefinition<D = unknown> extends CustomElementModel<D> {
  /**
   * Draws the element in its **local frame**: (0, 0) is the element's `x`, `y`; the engine
   * applies position, rotation and opacity, and the paint order. Called on first sight and again
   * whenever the element changes, `ctx.invalidate()` is called, or (when `zoomDependent`) the
   * text-resolution bucket changes. The surface starts empty on every call. Synchronous and
   * side-effect free apart from starting async work tied to `ctx.signal`.
   */
  render(el: CustomElement<D>, ctx: RenderContext): void;
  /** Re-render when the zoom bucket changes, for bitmaps rasterised per zoom. Default false. */
  readonly zoomDependent?: boolean;
  /**
   * Opens an editor for the element (double-click, or Enter on a single selected element).
   * Mount DOM in `host`; return a function that closes it. Edits go through `host.engine.commands`.
   */
  openEditor?(el: CustomElement<D>, host: OverlayHost): () => void;
}

// ---------------------------------------------------------------------------------------------
// RenderContext (plugin-api.md §6): renderer-neutral drawing, local frame, world units
// ---------------------------------------------------------------------------------------------

export interface FillPaint {
  /** `"#RRGGBB"`. */
  readonly color: string;
  /** 0..1, multiplied with the element's opacity. Default 1. */
  readonly alpha?: number;
}

export interface StrokePaint extends FillPaint {
  /** World units. Constant in screen pixels instead when `screenWidth` is true. */
  readonly width: number;
  readonly screenWidth?: boolean;
  /** Schema dash name, or an explicit `[on, off, …]` pattern in world units (ADR-022 Type 1). */
  readonly dash?: Dash | readonly number[];
  readonly cap?: 'butt' | 'round' | 'square';
  readonly join?: 'miter' | 'round' | 'bevel';
}

export interface PathStyle {
  readonly fill?: FillPaint;
  readonly stroke?: StrokePaint;
}

export interface TextStyle {
  readonly fontFamily: FontFamily;
  /** World units. */
  readonly fontSize: number;
  readonly color: string;
  readonly align?: 'left' | 'center' | 'right';
  readonly baseline?: 'top' | 'middle' | 'alphabetic' | 'bottom';
  readonly bold?: boolean;
  /** Italic, for example variables in mathematics (CR-A4-6). Default false. */
  readonly italic?: boolean;
}

/** What the plugin may hand to `bitmap`. The engine uploads it; the plugin keeps ownership. */
export type BitmapSource = ImageBitmap | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement;

export type AssetState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly bitmap: BitmapSource }
  | { readonly status: 'missing' };

export interface RenderContext {
  /** Current zoom and backing resolution: rasterise bitmaps at `zoom × resolution` pixels per unit. */
  readonly zoom: number;
  readonly resolution: number;
  /** Aborted when the element is removed, re-rendered or the canvas unmounts. */
  readonly signal: AbortSignal;

  /** A polyline or polygon. Even-odd fill when several `contours` are given (holes). */
  path(
    contours: readonly (readonly Vec2[])[],
    style: PathStyle & { readonly closed?: boolean },
  ): void;
  rect(box: Box, style: PathStyle & { readonly radius?: number }): void;
  ellipse(center: Vec2, radii: Vec2, style: PathStyle): void;
  /** One line of plain text (markup is drawn literally), laid out like text elements. */
  text(value: string, at: Vec2, style: TextStyle): void;
  /** Draws a bitmap stretched to `box`. */
  bitmap(source: BitmapSource, box: Box, options?: { readonly smoothing?: boolean }): void;
  /** Labelled "not available" box, the same one unknown types get (schema §1.5). */
  placeholder(box: Box, label: string): void;

  /**
   * Loads an uploaded asset through the canvas's `resolveAsset` (A1-T4). Returns the current
   * state at once and calls `render` again when it changes. Cached per canvas.
   */
  asset(assetId: string): AssetState;
  /**
   * URL of an uploaded asset for plugins that load the file themselves (a PDF for pdf.js). Only
   * same-origin `resolveAsset` URLs for this asset id pass (`checkAssetUrl`); otherwise `null`.
   */
  assetUrl(assetId: string): Promise<string | null>;
  /** Ask for another `render` call on the next frame, such as after async rasterising. */
  invalidate(): void;
}

// ---------------------------------------------------------------------------------------------
// Overlays (plugin-api.md §8): world-space DOM and WebGL host
// ---------------------------------------------------------------------------------------------

export interface OverlayDefinition {
  /** `"<package>/<name>"`, unique. */
  readonly id: string;
  /**
   * Mounted once per canvas while the plugin is registered. The overlay decides what to show,
   * for example an instrument when its tool is active. Returns a function that unmounts it.
   */
  mount(host: OverlayHost): () => void;
}

export interface OverlayHost {
  readonly engine: EngineCore;
  pageId(): PageId;
  viewport(): Viewport;
  /** Fires on pan, zoom, resize, DPR and page changes. */
  onViewportChange(listener: (viewport: Viewport) => void): () => void;
  worldToScreen(p: Vec2): Vec2;
  screenToWorld(p: Vec2): Vec2;
  activeToolId(): string;
  onToolChange(listener: (toolId: string) => void): () => void;

  /** A DOM layer that the engine keeps aligned with a world-space box as the view changes. */
  createWorldLayer(options: WorldLayerOptions): WorldLayer;
  /** Shows the operations as a translucent ghost over the page without changing the document. */
  previewOperations(pageId: PageId, operations: readonly ElementOperation[]): () => void;
  /**
   * URL of an uploaded asset through the canvas's `resolveAsset`; `null` when missing. The only
   * way an overlay gets a URL for document content (§1.6). In development builds world layers
   * reject loading attributes (`src`, `href`, …) whose URL did not come from here.
   */
  asset(assetId: string): Promise<string | null>;
  /** Gives keyboard focus back to the canvas, such as on Esc in an overlay. */
  focusCanvas(): void;
}

export interface WorldLayerOptions {
  readonly box: Box;
  /** Radians about the box centre. Default 0. */
  readonly rotation?: number;
  /**
   * When true the layer receives pointer events and keyboard focus, and the canvas does not
   * see them. Default false: events pass through to the canvas.
   */
  readonly interactive?: boolean;
  /** Accessible name; required when `interactive`. */
  readonly label?: string;
  /** `'scale'` (default): content is CSS-scaled with zoom. `'resize'`: the layer is sized in screen pixels and gets `onScreenRect`, for crisp DOM or a WebGL canvas. */
  readonly sizing?: 'scale' | 'resize';
}

export interface ScreenRect {
  /** CSS pixels relative to the canvas, and the device pixel ratio for backing stores. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly devicePixelRatio: number;
}

export interface WorldLayer {
  /** The plugin's container. Put DOM or a `<canvas>` (Three.js) in it. */
  readonly element: HTMLElement;
  update(options: Partial<Pick<WorldLayerOptions, 'box' | 'rotation' | 'interactive'>>): void;
  onScreenRect(listener: (rect: ScreenRect) => void): () => void;
  destroy(): void;
}
