import type { GeometryContext } from '../geometry/element-geometry';
import type { Box } from '../math/geometry';
import type {
  CanvasDocument,
  CustomElement,
  Element,
  ElementId,
  PageId,
  TextElement,
} from '../model/types';
import type { CustomStatus } from '../plugins/custom-elements';
import type { SelectionFrame } from '../selection/transform';
import type { ChangeSet } from '../store/patches';
import type { ToolPreview } from '../tools/tool';
import type { Viewport } from '../viewport/viewport';
import type { CustomElementDefinition } from './plugins/plugin-api';
import type { FontStackResolver, TextLayout } from './text-layout';

/** CSS size of the view plus the backing resolution chosen by `backingResolution`. */
export interface RenderSize {
  width: number;
  height: number;
  /** Backing pixels per CSS pixel (DPR, possibly capped). */
  resolution: number;
  /** The real device pixel ratio, used for zoom-aware text. */
  dpr: number;
}

/**
 * Resolves a backend asset id to a URL the browser can load (A1-T4 provides it). The engine
 * accepts only same-origin content-route URLs for that asset (`checkAssetUrl`).
 */
export type AssetResolver = (assetId: string) => Promise<string | null>;

export interface RendererOptions {
  geometry: GeometryContext;
  layoutText(el: TextElement): TextLayout;
  /** Viewport culling through the engine's spatial index (engine-architecture §12). */
  queryVisible(pageId: PageId, box: Box): ElementId[];
  resolveAsset?: AssetResolver;
  /** Plugin element definitions (`createPluginRegistry`, plugin-api.md §3). */
  plugins?: { elementType(customType: string): CustomElementDefinition | undefined };
  /** How the engine shows a custom element (`EngineCore.customStatus`). */
  customStatus?: (el: CustomElement) => CustomStatus;
  /** Page origin for the asset URL check (`checkAssetUrl`). Default `location.origin`. */
  origin?: string;
  /** Font stacks for `RenderContext.text` (A2-T6); text elements use their layout's stack. */
  fontStack?: FontStackResolver;
}

/**
 * A ghost of a planned batch of element operations (plugin-api.md §7, `previewOperations`):
 * drawn over `pageId` in world space, never part of the document, never hit-tested.
 */
export interface OperationGhost {
  readonly pageId: PageId;
  /** Inserted elements and the final state of updated ones: translucent, dashed outline. */
  readonly shown: readonly Element[];
  /** Elements the batch would delete, as they are now: dashed red outline. */
  readonly deleted: readonly Element[];
}

/** What `renderFrame` drew. The binding uses it for metrics; tests use it to check layering. */
export interface FrameResult {
  scene: boolean;
  overlay: boolean;
  /** The live-ink layer was redrawn (a 2D canvas separate from the WebGL overlay). */
  ink: boolean;
  /**
   * The renderer needs another frame even if nothing else changes: ink-layer warm-up, or text still
   * queued for re-rasterisation at a new zoom bucket.
   */
  again?: boolean;
}

/**
 * Engine-owned renderer interface (ADR-004). The renderer only reads. All mutation goes
 * through `EngineCommands`. Two layers:
 *  - the scene (page background and committed elements), redrawn only when the document,
 *    page or viewport changes, or text needs re-rasterising;
 *  - the overlay (live ink, tool previews, selection chrome), redrawn on its own, so inking
 *    never redraws the committed scene (ADR-004 condition 1).
 */
export interface Renderer {
  mount(host: HTMLElement, size: RenderSize): Promise<void>;
  resize(size: RenderSize): void;
  /** Full sync on load, replace or page switch. */
  setDocument(doc: CanvasDocument, pageId: PageId): void;
  /** Incremental sync after a store change. */
  applyChanges(doc: CanvasDocument, changes: ChangeSet): void;
  setViewport(vp: Viewport): void;
  setPreview(preview: ToolPreview | null): void;
  setSelection(frame: SelectionFrame | null): void;
  /** Ghost previews of operation batches, drawn on the overlay layer (plugin-api.md §7). */
  setGhosts?(ghosts: readonly OperationGhost[]): void;
  /** Elements not to draw, such as the text an editor overlay is showing instead. */
  setHidden?(ids: ReadonlySet<ElementId>): void;
  /**
   * Draws `pageId` of `doc` over the world box `bounds` into a PNG, at `pixelRatio` pixels per
   * world unit (A2-T7). Waits for the page's images first, up to `timeoutMs`. Optional: a renderer
   * without it cannot export PNG.
   */
  exportImage?(request: ImageExportRequest): Promise<ImageExportResult>;
  /**
   * Draw only these elements (`CanvasController.setDisplayFilter`, CR-A1-10); `null` draws all.
   * Applies on top of `setHidden`. View only: no effect on the document or hit-testing.
   */
  setDisplayFilter?(ids: ReadonlySet<ElementId> | null): void;
  /** Draw whatever is dirty. Called from the binding's single rAF loop. */
  renderFrame(): FrameResult;
  /** Called when async work (an asset load, a plugin's `invalidate`) needs another frame. */
  setFrameRequester?(request: () => void): void;
  /** Plugin registrations changed: redraw every custom element. */
  refreshCustom?(): void;
  destroy(): void;
}

export interface ImageExportRequest {
  readonly doc: CanvasDocument;
  readonly pageId: PageId;
  readonly bounds: Box;
  readonly pixelRatio: number;
  /** Draw the page background colour and pattern. */
  readonly background: boolean;
  readonly timeoutMs: number;
}

export interface ImageExportResult {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  /** The ratio used: lower than requested when the image would exceed the size cap. */
  readonly pixelRatio: number;
}
