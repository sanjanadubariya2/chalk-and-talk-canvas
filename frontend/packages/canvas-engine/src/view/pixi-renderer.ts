import {
  AlphaFilter,
  Application,
  Assets,
  Container,
  Graphics,
  Rectangle,
  RenderTexture,
  type ICanvas,
  type Texture,
} from 'pixi.js';
import { localBox } from '../geometry/element-geometry';
import {
  boxCenter,
  boxContainsBox,
  boxCorners,
  expandBox,
  rotateAbout,
  type Box,
  type Vec2,
} from '../math/geometry';
import type { CanvasDocument, CustomElement, Element, ElementId, PageId } from '../model/types';
import { pageElementsInOrder } from '../ordering/fractional-order';
import { handlePositions, resizeHandlesFor, type SelectionFrame } from '../selection/transform';
import type { ChangeSet } from '../store/patches';
import type { ToolPreview } from '../tools/tool';
import { SELECT_UI } from '../tools/select-tool';
import {
  IDENTITY_VIEWPORT,
  visibleWorldBox,
  worldToScreen,
  type Viewport,
} from '../viewport/viewport';
import { patternColor, patternGeometry } from './background';
import { InkLayer } from './ink-layer';
import {
  drawElement,
  hexToNumber,
  placeholder,
  type DrawContext,
  type ElementNode,
} from './pixi-draw';
import { checkAssetUrl } from './plugins/asset-url';
import type { RenderHooks } from './plugins/pixi-render-context';
import type { AssetState, BitmapSource } from './plugins/plugin-api';
import { dashPolyline } from './dash';
import type {
  FrameResult,
  ImageExportRequest,
  ImageExportResult,
  OperationGhost,
  RenderSize,
  Renderer,
  RendererOptions,
} from './renderer';
import { strokeOutline } from './stroke-outline';
import { RasterQueue } from './raster-queue';
import { clampTextResolution, nextTextResolution } from './text-resolution';
import { resolveFontStack } from './text-layout';

interface Entry extends ElementNode {
  el: Element;
  textRes: number;
  /** Resolution of the opacity cache texture, or null when the element is drawn directly. */
  cacheRes: number | null;
}

const SELECTION_COLOR = 0x2563eb;
/** Operation ghosts (plugin-api.md §7): content alpha, outline colours and dash in screen px. */
const GHOST_ALPHA = 0.45;
const GHOST_DELETE_COLOR = 0xdc2626;
const GHOST_DASH_PX: readonly number[] = [6, 4];
const GHOST_OUTLINE_PX = 1.5;
/**
 * No per-element visibility culling: committed elements of the page stay in the scene and
 * the GPU draws them all. Measured on D1 (renderer-spike §6): any `visible` change, add or remove
 * makes PixiJS v8 rebuild the render group's instruction set, about 4 µs per element (20 ms at
 * 5,000), while drawing all 5,000 strokes costs 0.05 ms CPU per frame. Culling every frame cost
 * 6.9 ms per frame on average. The 5 MiB document limit bounds the element count per page.
 *
 * The "in view" box below only decides which text is re-rasterised for the zoom. It is half a
 * view larger on each side and is recomputed only when the view leaves it or zooms in past
 * {@link RECULL_ZOOM_IN}.
 */
const IN_VIEW_MARGIN = 0.5;
/**
 * Committed elements live in render-group chunks of this many consecutive elements in paint
 * order. Adding, replacing or removing an element rebuilds only its chunk's instruction set:
 * 1.6 ms for a 256-element chunk on D1, against 20 ms for one 5,000-element group.
 */
const CHUNK_SIZE = 256;
const RECULL_ZOOM_IN = 2;
/**
 * Re-rasterisation after the text resolution changes (zoom bucket, DPR) or text comes into view is
 * spread over frames: each frame takes queued elements until their estimated cost reaches
 * {@link RASTER_BUDGET_US}, what is on screen first, grouped by render-group chunk. Until its turn
 * an element keeps its previous texture, drawn scaled. Re-rasterising everything at once made
 * frames of up to 450 ms at 1,000 texts on D1 (performance.md §6).
 *
 * Estimated costs, fitted on D1 (Chrome, `elements10k`): a new texture invalidates its chunk's
 * instruction set, so the first element re-rasterised in a chunk costs about 3 ms; each text or
 * opacity cache adds about 0.15 ms plus 0.03 µs per texel at the new resolution. With a 5 ms
 * budget no pan/zoom frame went over 33 ms on D1; with 8 ms a few did.
 */
const RASTER_BUDGET_US = 5_000;
const RASTER_CHUNK_US = 3_000;
const RASTER_ITEM_US = 150;
const RASTER_TEXEL_US = 0.03;
/**
 * At most one budget per this interval, whatever the display's refresh rate: on a 300 Hz display a
 * budget every frame would re-rasterise five times as much per second and stall the GPU.
 */
const RASTER_INTERVAL_MS = 16;

/**
 * PixiJS v8 renderer (ADR-004, Provisional). Two WebGL canvases stacked in the host:
 *  - scene: page background plus committed elements in a render-group camera container
 *    (the plain container failed at 10k strokes in A2-T1), drawn only when dirty;
 *  - overlay: live ink, tool previews and selection chrome, drawn on its own so inking does not
 *    redraw the committed strokes (ADR-004 condition 1).
 */
export class PixiRenderer implements Renderer {
  private readonly scene = new Application();
  private readonly overlay = new Application();
  private readonly world = new Container({ isRenderGroup: true });
  private readonly background = new Graphics();
  private readonly elements = new Container();
  private readonly chunks: Container[] = [];
  /** Index of the topmost element after the last ordering pass (null: unknown or empty). */
  private topIndex: string | null = null;
  private readonly overlayWorld = new Container({ isRenderGroup: true });
  private readonly overlayScreen = new Graphics();
  private readonly liveInk = new Graphics();
  private previewNode: Container | null = null;
  /** Ghosts of operation batches: translucent content, then dashed outlines, below previews. */
  private readonly ghostContent = new Container();
  private readonly ghostOutline = new Graphics();
  private ghosts: readonly OperationGhost[] = [];
  /** Elements an editor overlay shows instead of the scene (`setHidden`). */
  private hidden: ReadonlySet<ElementId> = new Set();
  /** The only elements to draw, when a display filter is set (`setDisplayFilter`, CR-A1-10). */
  private filter: ReadonlySet<ElementId> | null = null;
  /** What the ghost layer was last built for; rebuilt when any of it changes. */
  private ghostKey: {
    ghosts: readonly OperationGhost[];
    pageId: PageId | null;
    zoom: number;
    textRes: number;
  } | null = null;

  private readonly entries = new Map<ElementId, Entry>();
  /**
   * One composited layer per group with opacity below 1 (schema §4.6, CR-A2-5): its members are
   * drawn into the layer, which is cached as one texture and drawn at the group's opacity, so
   * overlapping members blend once. Rebuilt by the ordering pass.
   */
  private readonly groupLayers = new Map<
    ElementId,
    { layer: Container; cacheRes: number | null }
  >();
  private readonly textures = new Map<string, Texture | null>();
  private readonly pendingAssets = new Set<string>();
  /** Textures of loaded assets by their bitmap, so `RenderContext.bitmap` reuses them. */
  private readonly sourceTextures = new WeakMap<object, Texture>();
  private readonly assetUrls = new Map<string, Promise<string | null>>();
  /** Per custom element: its current `render` call's abort signal, zoom flag and assets used. */
  private readonly customRuntime = new Map<
    ElementId,
    { abort: AbortController; zoomDependent: boolean; assets: Set<string> }
  >();
  /** Custom elements that asked for another `render` (`invalidate`, zoom bucket, asset load). */
  private readonly rerender = new Set<ElementId>();
  /**
   * `zoomDependent` custom elements still to render again for the current zoom bucket. They go
   * through the re-rasterisation queue (`queueRaster`), on screen first, not all in one frame.
   */
  private readonly zoomStale = new Set<ElementId>();
  private requestFrame: () => void = () => undefined;
  private doc: CanvasDocument | null = null;
  private pageId: PageId | null = null;
  private viewport: Viewport = IDENTITY_VIEWPORT;
  private size: RenderSize = { width: 1, height: 1, resolution: 1, dpr: 1 };
  private textRes = 1;
  private inViewBox: Box | null = null;
  private inViewZoom = 1;
  private inViewIds = new Set<ElementId>();
  private appliedTextRes = 0;
  /** Elements in view still to re-rasterise at `textRes`, on screen first. */
  private readonly raster = new RasterQueue<ElementId>(RASTER_BUDGET_US);
  private lastRasterAt = -Infinity;
  /** Clock for the re-rasterisation interval (tests replace it). */
  private now: () => number = () => performance.now();
  private backgroundKey: { zoom: number; cull: Box; bg: unknown } | null = null;
  private preview: ToolPreview | null = null;
  private selection: SelectionFrame | null = null;
  private sceneDirty = true;
  private orderDirty = true;
  private overlayDirty = true;
  private ink: InkLayer | null = null;
  private inkDirty = false;
  private mounted = false;
  private destroyed = false;
  private warmUpMs = 0;

  constructor(private readonly options: RendererOptions) {
    this.world.addChild(this.background, this.elements);
    this.ghostContent.alpha = GHOST_ALPHA;
    this.overlayWorld.addChild(this.ghostContent, this.ghostOutline, this.liveInk);
  }

  async mount(host: HTMLElement, size: RenderSize): Promise<void> {
    this.size = size;
    const common = {
      width: size.width,
      height: size.height,
      resolution: size.resolution,
      autoDensity: true,
      antialias: true,
      preference: 'webgl' as const,
      autoStart: false,
      sharedTicker: false,
    };
    await this.scene.init({ ...common, background: 0xffffff });
    await this.overlay.init({ ...common, backgroundAlpha: 0 });
    if (this.destroyed) {
      this.scene.destroy(true);
      this.overlay.destroy(true);
      return;
    }
    for (const [canvas, z] of [
      [this.scene.canvas, 0],
      [this.overlay.canvas, 1],
    ] as const) {
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.zIndex = String(z);
      canvas.style.pointerEvents = 'none';
      canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas);
    }
    // Live ink on top, on its own low-latency 2D canvas; the WebGL overlay is the fallback.
    this.ink = InkLayer.create(host.ownerDocument);
    if (this.ink) {
      const canvas = this.ink.canvas;
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.zIndex = '2';
      canvas.style.pointerEvents = 'none';
      canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas);
      this.ink.resize(size);
    }
    this.scene.stage.addChild(this.world);
    this.overlay.stage.addChild(this.overlayWorld, this.overlayScreen);
    const w0 = performance.now();
    for (const app of [this.scene, this.overlay]) warmUpPipelines(app);
    this.warmUpMs = performance.now() - w0;
    this.mounted = true;
    this.textRes = nextTextResolution(this.viewport.zoom, size.resolution, null);
    this.markAll();
  }

  resize(size: RenderSize): void {
    const prev = this.size;
    this.size = size;
    if (!this.mounted) return;
    // Unchanged (for example the hand-over of a renderer warmed up while the board loaded):
    // nothing to do, and the ink surface keeps its warm-up.
    if (
      prev.width === size.width &&
      prev.height === size.height &&
      prev.resolution === size.resolution &&
      prev.dpr === size.dpr
    )
      return;
    this.scene.renderer.resize(size.width, size.height, size.resolution);
    this.overlay.renderer.resize(size.width, size.height, size.resolution);
    this.ink?.resize(size);
    this.updateTextResolution();
    this.markAll();
  }

  setDocument(doc: CanvasDocument, pageId: PageId): void {
    for (const id of [...this.customRuntime.keys()]) this.dropRuntime(id);
    this.rerender.clear();
    for (const e of this.entries.values()) e.node.destroy({ children: true });
    this.entries.clear();
    this.clearGroupLayers();
    for (const chunk of this.chunks.splice(0)) chunk.destroy();
    this.doc = doc;
    this.pageId = pageId;
    for (const el of Object.values(doc.elements)) if (el.pageId === pageId) this.upsert(el);
    this.orderDirty = true;
    this.invalidateInView();
    this.markAll();
  }

  applyChanges(doc: CanvasDocument, changes: ChangeSet): void {
    this.doc = doc;
    if (this.pageId && !doc.pages[this.pageId]) return;
    for (const id of changes.elements) {
      const next = doc.elements[id];
      const prev = this.entries.get(id);
      if (!next || next.pageId !== this.pageId) {
        if (this.groupLayers.has(id)) this.orderDirty = true;
        if (prev) {
          this.dropRuntime(id);
          prev.node.destroy({ children: true });
          this.entries.delete(id);
          this.orderDirty = true;
        }
        continue;
      }
      if (prev?.el === next) continue;
      // New elements are placed by `upsert` (appended on top, or an ordering pass).
      if (prev && prev.el.index !== next.index) this.orderDirty = true;
      // Group opacity, membership or a translucent group's content changed: rebuild its layer.
      if (
        next.type === 'group' ||
        this.groupLayers.has(id) ||
        (prev && prev.el.groupId !== next.groupId) ||
        (next.groupId !== undefined && this.groupLayers.has(next.groupId))
      ) {
        this.orderDirty = true;
      }
      this.upsert(next);
    }
    this.invalidateInView();
    this.sceneDirty = true;
  }

  setViewport(vp: Viewport): void {
    this.viewport = vp;
    this.updateTextResolution();
    this.markAll();
  }

  setPreview(preview: ToolPreview | null): void {
    const wasStroke = this.preview?.kind === 'stroke';
    const isStroke = preview?.kind === 'stroke';
    this.preview = preview;
    if (this.ink && (isStroke || wasStroke)) this.inkDirty = true;
    // While a stroke is being drawn, only the ink layer changes.
    if (!this.ink || !isStroke || !wasStroke) this.overlayDirty = true;
  }

  /** Whether live ink uses the low-latency 2D layer (and whether it is desynchronized). */
  inkLayerInfo(): { layer: '2d' | 'webgl'; desynchronized: boolean } {
    return this.ink
      ? { layer: '2d', desynchronized: this.ink.desynchronized }
      : { layer: 'webgl', desynchronized: false };
  }

  setSelection(frame: SelectionFrame | null): void {
    this.selection = frame;
    this.overlayDirty = true;
  }

  setHidden(ids: ReadonlySet<ElementId>): void {
    const prev = this.hidden;
    this.hidden = new Set(ids);
    for (const id of new Set([...prev, ...this.hidden])) {
      const entry = this.entries.get(id);
      if (entry) entry.node.visible = this.shown(id);
    }
    this.sceneDirty = true;
  }

  setDisplayFilter(ids: ReadonlySet<ElementId> | null): void {
    if (ids === null && this.filter === null) return;
    this.filter = ids === null ? null : new Set(ids);
    for (const [id, entry] of this.entries) entry.node.visible = this.shown(id);
    this.sceneDirty = true;
  }

  /** Whether an element is drawn: not hidden by an editor and inside the display filter. */
  private shown(id: ElementId): boolean {
    return !this.hidden.has(id) && (this.filter === null || this.filter.has(id));
  }

  setGhosts(ghosts: readonly OperationGhost[]): void {
    this.ghosts = ghosts;
    this.overlayDirty = true;
  }

  renderFrame(): FrameResult {
    const result: FrameResult = { scene: false, overlay: false, ink: false };
    if (!this.mounted || this.destroyed) return result;
    this.flushRerender();
    // Queued re-rasterisation whose interval has passed redraws the scene.
    if (this.rasterPending() && this.now() - this.lastRasterAt >= RASTER_INTERVAL_MS) {
      this.sceneDirty = true;
    }
    if (this.sceneDirty) {
      this.drawScene();
      this.scene.renderer.render(this.scene.stage);
      this.sceneDirty = false;
      result.scene = true;
    }
    // More re-rasterisation is queued: ask for another frame.
    if (this.rasterPending()) result.again = true;
    if (this.overlayDirty) {
      this.drawOverlay();
      this.overlay.renderer.render(this.overlay.stage);
      this.overlayDirty = false;
      result.overlay = true;
    }
    if (this.inkDirty && this.ink) {
      const p = this.preview;
      if (p?.kind === 'stroke') {
        this.ink.draw(strokeOutline(p.element), p.element, this.viewport, this.size.resolution);
      } else {
        this.ink.draw(null, { color: '#000000', opacity: 1 }, this.viewport, 1);
      }
      this.inkDirty = false;
      result.ink = true;
    }
    if (this.ink?.warming) {
      this.ink.warmStep();
      result.ink = true;
      result.again = (result.again ?? false) || this.ink.warming;
    }
    return result;
  }

  setFrameRequester(request: () => void): void {
    this.requestFrame = request;
  }

  refreshCustom(): void {
    for (const e of [...this.entries.values()]) if (e.el.type === 'custom') this.upsert(e.el);
    this.sceneDirty = true;
  }

  /**
   * PNG export (A2-T7): draws the page offscreen with the same drawing code as the canvas, so the
   * picture uses the loaded web fonts (bundled handwriting fonts included). Images on the page
   * are loaded first, up to `timeoutMs`; the rest show the canvas's placeholder. Translucent
   * elements and groups are composited once (`AlphaFilter`), as on the canvas.
   */
  async exportImage(request: ImageExportRequest): Promise<ImageExportResult> {
    if (this.destroyed) throw new Error('the renderer was destroyed');
    const { doc, pageId, bounds, background } = request;
    const page = doc.pages[pageId];
    if (!page) throw new Error(`page "${pageId}" does not exist`);
    const pixelRatio = exportPixelRatio(bounds, request.pixelRatio);
    const elements = pageElementsInOrder(doc.elements, pageId);

    // Load the page's images through the canvas's own texture cache.
    const deadline = Date.now() + request.timeoutMs;
    const assets = elements.flatMap((el) => (el.type === 'image' ? [el.assetId] : []));
    for (const id of assets) this.imageTexture(id);
    while (assets.some((id) => this.pendingAssets.has(id)) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
      if (this.destroyed) throw new Error('the renderer was destroyed');
    }

    const root = new Container();
    if (background) {
      const g = new Graphics();
      g.rect(bounds.x, bounds.y, bounds.width, bounds.height).fill({
        color: hexToNumber(page.background.color),
      });
      const geo = patternGeometry(page.background, bounds, 1);
      const { color, alpha } = patternColor(page.background);
      for (const [x1, y1, x2, y2] of geo.lines) g.moveTo(x1, y1).lineTo(x2, y2);
      if (geo.lines.length > 0) g.stroke({ width: geo.weight, color: hexToNumber(color), alpha });
      for (const d of geo.dots) g.circle(d.x, d.y, geo.weight);
      if (geo.dots.length > 0) g.fill({ color: hexToNumber(color), alpha });
      root.addChild(g);
    }
    const ctx: DrawContext = { ...this.drawContext(), textResolution: pixelRatio };
    const filters: AlphaFilter[] = [];
    const composite = (node: Container, alpha: number) => {
      if (alpha >= 1) return;
      node.alpha = 1;
      const f = new AlphaFilter({ alpha });
      filters.push(f);
      node.filters = [f];
    };
    // The open composited layer of a translucent group (its members are contiguous).
    const layer: { groupId: ElementId | null; node: Container | null } = {
      groupId: null,
      node: null,
    };
    for (const el of elements) {
      if (el.type === 'group') continue;
      const built = drawElement(el, ctx);
      if (!built) continue;
      composite(built.node, el.opacity);
      const group = el.groupId ? doc.elements[el.groupId] : undefined;
      if (group?.type === 'group' && group.opacity < 1) {
        if (layer.groupId !== group.id || !layer.node) {
          layer.groupId = group.id;
          layer.node = new Container();
          composite(layer.node, group.opacity);
          root.addChild(layer.node);
        }
        layer.node.addChild(built.node);
      } else {
        layer.groupId = null;
        layer.node = null;
        root.addChild(built.node);
      }
    }

    try {
      const canvas = this.scene.renderer.extract.canvas({
        target: root,
        frame: new Rectangle(bounds.x, bounds.y, bounds.width, bounds.height),
        resolution: pixelRatio,
        antialias: true,
      });
      const blob = await canvasToPng(canvas);
      return { blob, width: canvas.width, height: canvas.height, pixelRatio };
    } finally {
      // Shared image textures stay in the cache; only this export's objects go.
      root.destroy({ children: true, texture: false, textureSource: false });
      for (const f of filters) f.destroy();
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const id of [...this.customRuntime.keys()]) this.dropRuntime(id);
    for (const e of this.entries.values()) e.node.destroy({ children: true });
    this.entries.clear();
    this.clearGroupLayers();
    this.clearGhosts();
    this.ink?.canvas.remove();
    this.ink = null;
    if (this.mounted) {
      this.scene.destroy(true, { children: true });
      this.overlay.destroy(true, { children: true });
    }
    this.mounted = false;
  }

  /** Benchmark hook: main-thread time spent pre-compiling pipelines in `mount`. */
  warmUpInfo(): { pipelinesMs: number; inkSurface: boolean } {
    return { pipelinesMs: this.warmUpMs, inkSurface: this.ink?.warmedUp ?? false };
  }

  /** Test and benchmark hook: number of elements in the current in-view box. */
  inViewCount(): number {
    return this.inViewIds.size;
  }

  /* ----------------------------------------------------------------- internals */

  private invalidateInView(): void {
    this.inViewBox = null;
  }

  private markAll(): void {
    this.sceneDirty = true;
    this.overlayDirty = true;
    this.inkDirty = this.ink !== null;
  }

  private drawContext(): DrawContext {
    return {
      geometry: this.options.geometry,
      layoutText: (el) => this.options.layoutText(el),
      textResolution: this.textRes,
      imageTexture: (assetId) => this.imageTexture(assetId),
      ...(this.options.customStatus
        ? {
            custom: {
              status: this.options.customStatus,
              definition: (type: string) => this.options.plugins?.elementType(type),
              hooks: (el: CustomElement) => this.customHooks(el),
              onError: (_el: CustomElement, err: unknown) => globalThis.reportError?.(err),
            },
          }
        : {}),
    };
  }

  /** Hooks for one plugin `render` call (plugin-api.md §6). */
  private customHooks(el: CustomElement): RenderHooks {
    const abort = new AbortController();
    const runtime = {
      abort,
      zoomDependent: this.options.plugins?.elementType(el.customType)?.zoomDependent ?? false,
      assets: new Set<string>(),
    };
    this.customRuntime.set(el.id, runtime);
    return {
      zoom: this.viewport.zoom,
      resolution: this.size.resolution,
      textResolution: this.textRes,
      fontStack: (family) => resolveFontStack(this.options.fontStack, family),
      signal: abort.signal,
      asset: (assetId) => {
        runtime.assets.add(assetId);
        return this.assetState(assetId);
      },
      assetUrl: (assetId) => this.assetUrl(assetId),
      invalidate: () => {
        if (abort.signal.aborted || this.destroyed) return;
        this.rerender.add(el.id);
        this.sceneDirty = true;
        this.requestFrame();
      },
      placeholder: (target, box, label) => {
        const p = placeholder(box.x, box.y, box.width, box.height, label, {
          textResolution: this.textRes,
        });
        target.addChild(p.node);
        return p.texts;
      },
      textureFor: (source) => this.sourceTextures.get(source),
    };
  }

  /** Calls `render` again for custom elements that asked for it (plugin-api.md §6). */
  private flushRerender(): void {
    if (this.rerender.size === 0) return;
    const ids = [...this.rerender];
    this.rerender.clear();
    for (const id of ids) {
      const entry = this.entries.get(id);
      if (entry) this.upsert(entry.el);
    }
  }

  /** Ends a custom element's current `render`: aborts its async work (`signal`). */
  private dropRuntime(id: ElementId): void {
    const runtime = this.customRuntime.get(id);
    if (!runtime) return;
    runtime.abort.abort();
    this.customRuntime.delete(id);
    this.rerender.delete(id);
    this.zoomStale.delete(id);
  }

  private origin(): string {
    return this.options.origin ?? globalThis.location?.origin ?? '';
  }

  private assetState(assetId: string): AssetState {
    const texture = this.imageTexture(assetId);
    if (texture === undefined) return { status: 'loading' };
    if (texture === null) return { status: 'missing' };
    return { status: 'ready', bitmap: texture.source.resource as BitmapSource };
  }

  /** `RenderContext.assetUrl`: the checked URL, cached per asset (plugin-api.md §6). */
  private assetUrl(assetId: string): Promise<string | null> {
    let url = this.assetUrls.get(assetId);
    if (!url) {
      const resolve = this.options.resolveAsset;
      url = resolve
        ? resolve(assetId)
            .then((raw) => checkAssetUrl(raw, assetId, this.origin()))
            .catch(() => null)
        : Promise.resolve(null);
      this.assetUrls.set(assetId, url);
    }
    return url;
  }

  private upsert(el: Element): void {
    const prev = this.entries.get(el.id);
    this.dropRuntime(el.id);
    const built = drawElement(el, this.drawContext());
    if (!built) {
      prev?.node.destroy({ children: true });
      this.entries.delete(el.id);
      return;
    }
    const entry: Entry = { ...built, el, textRes: this.textRes, cacheRes: null };
    if (!this.shown(el.id)) built.node.visible = false;
    this.entries.set(el.id, entry);
    const parent = prev?.node.parent;
    if (prev && parent) {
      // Replace in place: same chunk, same paint position, only that chunk is rebuilt.
      parent.addChildAt(built.node, parent.getChildIndex(prev.node));
    } else if (
      !this.orderDirty &&
      this.topIndex !== null &&
      el.index > this.topIndex &&
      el.groupId === undefined
    ) {
      // The common case, a new element on top of the page: append, no ordering pass.
      this.lastChunkWithRoom().addChild(built.node);
      this.topIndex = el.index;
    } else {
      this.chunkAt(Math.max(0, this.chunks.length - 1)).addChild(built.node);
      this.orderDirty = true;
    }
    prev?.node.destroy({ children: true });
    this.applyOpacityCache(entry);
    // A translucent group's layer is cached as one texture: rebuild it with the new member.
    if (el.groupId !== undefined && this.groupLayers.has(el.groupId)) this.orderDirty = true;
    this.sceneDirty = true;
  }

  /**
   * Element opacity applies to the element as a whole (schema `opacity`). Drawn directly, PixiJS
   * applies alpha per triangle, so overlapping geometry (a highlighter's end cap, a shape's border
   * over its fill, a stroke crossing itself) blends twice and shows darker patches. Translucent
   * elements are therefore rendered once into a texture at the zoom-aware resolution and the
   * texture is drawn with the element's alpha. Re-cached when the zoom bucket changes, like text.
   */
  /** Returns the texels re-cached (0 when the cache was already at the current resolution). */
  private applyOpacityCache(entry: Entry): number {
    if (entry.el.opacity >= 1) return 0;
    const bounds = entry.node.getLocalBounds();
    if (bounds.width <= 0 || bounds.height <= 0) return 0;
    const res = clampTextResolution(this.textRes, bounds);
    if (entry.cacheRes === res) return 0;
    if (entry.cacheRes !== null) entry.node.cacheAsTexture(false);
    entry.node.cacheAsTexture({ resolution: res, antialias: true });
    entry.cacheRes = res;
    return bounds.width * bounds.height * res * res;
  }

  private lastChunkWithRoom(): Container {
    const last = this.chunks.at(-1);
    return last && last.children.length < CHUNK_SIZE ? last : this.chunkAt(this.chunks.length);
  }

  private chunkAt(k: number): Container {
    let chunk = this.chunks[k];
    if (!chunk) {
      chunk = new Container({ isRenderGroup: true });
      this.chunks[k] = chunk;
      this.elements.addChild(chunk);
    }
    return chunk;
  }

  private imageTexture(assetId: string): Texture | null | undefined {
    if (this.textures.has(assetId)) return this.textures.get(assetId);
    if (this.pendingAssets.has(assetId)) return undefined;
    const resolve = this.options.resolveAsset;
    if (!resolve) {
      this.textures.set(assetId, null);
      return null;
    }
    this.pendingAssets.add(assetId);
    void resolve(assetId)
      .then(async (raw) => {
        // Only a same-origin content URL for this asset is loaded (plugin-api.md §1.6).
        const url = checkAssetUrl(raw, assetId, this.origin());
        return url ? ((await Assets.load(url)) as Texture) : null;
      })
      .catch(() => null)
      .then((texture) => {
        this.pendingAssets.delete(assetId);
        if (this.destroyed) return;
        this.textures.set(assetId, texture);
        if (texture) this.sourceTextures.set(texture.source.resource as object, texture);
        for (const e of [...this.entries.values()]) {
          const usesAsset =
            (e.el.type === 'image' && e.el.assetId === assetId) ||
            (e.el.type === 'custom' && this.customRuntime.get(e.el.id)?.assets.has(assetId));
          if (usesAsset) this.upsert(e.el);
        }
        // The load finished outside any frame: ask the controller for one.
        this.requestFrame();
      });
    return undefined;
  }

  private updateTextResolution(): void {
    const next = nextTextResolution(this.viewport.zoom, this.size.resolution, this.textRes);
    if (next !== this.textRes) {
      this.textRes = next;
      this.sceneDirty = true;
      for (const [id, runtime] of this.customRuntime)
        if (runtime.zoomDependent) this.zoomStale.add(id);
    }
  }

  /**
   * Places every element in its chunk at its paint position; moves only what is out of place.
   * Members of a translucent group are drawn into the group's layer, in paint order, and the layer
   * takes the paint position of the group's top-most member.
   */
  private ensureOrder(): void {
    if (!this.orderDirty || !this.doc || !this.pageId) return;
    const doc = this.doc;
    const ordered = pageElementsInOrder(doc.elements, this.pageId);
    const translucent = (groupId: ElementId | undefined): boolean => {
      const g = groupId === undefined ? undefined : doc.elements[groupId];
      return g?.type === 'group' && g.pageId === this.pageId && g.opacity < 1;
    };
    const lastMember = new Map<ElementId, ElementId>();
    const members = new Map<ElementId, Container[]>();
    for (const el of ordered) {
      if (el.groupId === undefined || !translucent(el.groupId) || !this.entries.has(el.id))
        continue;
      lastMember.set(el.groupId, el.id);
    }
    this.clearGroupLayers();

    let i = 0;
    this.topIndex = null;
    for (const el of ordered) {
      const entry = this.entries.get(el.id);
      if (!entry) continue;
      this.topIndex = el.index;
      let node: Container = entry.node;
      const groupId = el.groupId;
      if (groupId !== undefined && lastMember.has(groupId)) {
        const list = members.get(groupId) ?? [];
        list.push(entry.node);
        members.set(groupId, list);
        if (lastMember.get(groupId) !== el.id) continue;
        const layer = new Container();
        layer.addChild(...list);
        layer.alpha = (doc.elements[groupId] as Element).opacity;
        this.groupLayers.set(groupId, { layer, cacheRes: null });
        node = layer;
      }
      const chunk = this.chunkAt(Math.floor(i / CHUNK_SIZE));
      const slot = i % CHUNK_SIZE;
      if (node.parent !== chunk) {
        chunk.addChildAt(node, Math.min(slot, chunk.children.length));
      } else if (chunk.children[slot] !== node) {
        chunk.setChildIndex(node, slot);
      }
      i++;
    }
    for (const g of this.groupLayers.values()) this.applyGroupCache(g);
    for (const empty of this.chunks.splice(Math.max(1, Math.ceil(i / CHUNK_SIZE)))) {
      empty.destroy();
    }
    this.orderDirty = false;
  }

  /** Composites a translucent group once, at the zoom-aware resolution (like element opacity). */
  private applyGroupCache(g: { layer: Container; cacheRes: number | null }): void {
    const bounds = g.layer.getLocalBounds();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const res = clampTextResolution(this.textRes, bounds);
    if (g.cacheRes === res) return;
    if (g.cacheRes !== null) g.layer.cacheAsTexture(false);
    g.layer.cacheAsTexture({ resolution: res, antialias: true });
    g.cacheRes = res;
  }

  /** Removes the group layers; their member nodes are kept and re-placed by the caller. */
  private clearGroupLayers(): void {
    for (const { layer, cacheRes } of this.groupLayers.values()) {
      if (cacheRes !== null) layer.cacheAsTexture(false);
      layer.removeChildren();
      layer.destroy();
    }
    this.groupLayers.clear();
  }

  private drawScene(): void {
    const vp = this.viewport;
    this.world.scale.set(vp.zoom);
    this.world.position.set(-vp.x * vp.zoom, -vp.y * vp.zoom);
    this.ensureOrder();

    const visible = visibleWorldBox(vp, this.size);
    const recull =
      !this.inViewBox ||
      !boxContainsBox(this.inViewBox, visible) ||
      vp.zoom > this.inViewZoom * RECULL_ZOOM_IN;
    if (recull) {
      this.inViewBox = expandBox(visible, Math.max(visible.width, visible.height) * IN_VIEW_MARGIN);
      this.inViewZoom = vp.zoom;
      this.inViewIds = new Set(
        this.pageId ? this.options.queryVisible(this.pageId, this.inViewBox) : [],
      );
    }
    const cull = this.inViewBox ?? visible;
    this.drawBackground(cull, vp.zoom);

    // Zoom-aware text (ADR-004 condition 2), only for what is in view, spread over frames.
    if (recull || this.appliedTextRes !== this.textRes) {
      this.queueRaster(visible);
      for (const g of this.groupLayers.values()) this.applyGroupCache(g);
      this.appliedTextRes = this.textRes;
    }
    this.drainRaster();
  }

  /** Whether in-view elements still wait for re-rasterisation at the current resolution. */
  rasterPending(): boolean {
    return this.raster.pending > 0;
  }

  /**
   * Queues the in-view elements whose text or opacity cache is not at `textRes`, and the
   * `zoomDependent` custom elements still to render for this zoom bucket (anywhere on the page):
   * those on screen first, then the rest of the in-view box, then the rest of the page, each part
   * in chunk order so a frame's work touches few chunks.
   */
  private queueRaster(visible: Box): void {
    const onScreen = new Set(this.pageId ? this.options.queryVisible(this.pageId, visible) : []);
    const first: ElementId[] = [];
    const later: ElementId[] = [];
    const rest: ElementId[] = [];
    for (const id of this.inViewIds) {
      const entry = this.entries.get(id);
      if (!entry) continue;
      const stale =
        this.zoomStale.has(id) ||
        (entry.texts.length > 0 && entry.textRes !== this.textRes) ||
        entry.el.opacity < 1;
      if (stale) (onScreen.has(id) ? first : later).push(id);
    }
    for (const id of this.zoomStale) {
      if (this.inViewIds.has(id) || !this.entries.has(id)) continue;
      (onScreen.has(id) ? first : rest).push(id);
    }
    const chunkIndex = new Map<Container, number>(this.chunks.map((c, i) => [c, i]));
    const chunkOf = (id: ElementId): number => {
      const parent = this.entries.get(id)?.node.parent;
      return parent ? (chunkIndex.get(parent) ?? -1) : -1;
    };
    const byChunk = (a: ElementId, b: ElementId) => chunkOf(a) - chunkOf(b);
    this.raster.reset(first.sort(byChunk), [...later.sort(byChunk), ...rest.sort(byChunk)]);
  }

  /**
   * Re-rasterises queued elements up to one budget ({@link RASTER_BUDGET_US}), at most once per
   * {@link RASTER_INTERVAL_MS}. A `zoomDependent` custom element renders again (plugin `render`),
   * charged at its measured time.
   */
  private drainRaster(): void {
    if (this.raster.pending === 0) return;
    const now = this.now();
    if (now - this.lastRasterAt < RASTER_INTERVAL_MS) return;
    this.lastRasterAt = now;
    const touched = new Set<Container | null>();
    this.raster.drain((id) => {
      let entry = this.entries.get(id);
      if (!entry) return 0;
      let cost = 0;
      if (this.zoomStale.has(id)) {
        const t0 = this.now();
        this.upsert(entry.el);
        cost += RASTER_ITEM_US + (this.now() - t0) * 1000;
        entry = this.entries.get(id);
        if (!entry) return cost;
      }
      if (entry.texts.length > 0 && entry.textRes !== this.textRes) {
        for (const t of entry.texts) {
          const res = clampTextResolution(this.textRes, { width: t.width, height: t.height });
          t.resolution = res;
          cost += RASTER_ITEM_US + t.width * t.height * res * res * RASTER_TEXEL_US;
        }
        entry.textRes = this.textRes;
      }
      const cached = this.applyOpacityCache(entry);
      if (cached > 0) cost += RASTER_ITEM_US + cached * RASTER_TEXEL_US;
      if (cost > 0 && !touched.has(entry.node.parent)) {
        touched.add(entry.node.parent);
        cost += RASTER_CHUNK_US;
      }
      return cost;
    });
  }

  /** Background pattern over the cull box; redrawn on zoom (screen-constant weight) or recull. */
  private drawBackground(cull: Box, zoom: number): void {
    const page = this.doc && this.pageId ? this.doc.pages[this.pageId] : undefined;
    const key = this.backgroundKey;
    if (key && key.zoom === zoom && key.cull === cull && key.bg === page?.background) return;
    this.backgroundKey = { zoom, cull, bg: page?.background };
    this.background.clear();
    if (!page) return;
    this.scene.renderer.background.color = hexToNumber(page.background.color);
    const geo = patternGeometry(page.background, cull, zoom);
    const { color, alpha } = patternColor(page.background);
    const c = hexToNumber(color);
    for (const [x1, y1, x2, y2] of geo.lines) this.background.moveTo(x1, y1).lineTo(x2, y2);
    if (geo.lines.length > 0) this.background.stroke({ width: geo.weight, color: c, alpha });
    for (const d of geo.dots) this.background.circle(d.x, d.y, geo.weight);
    if (geo.dots.length > 0) this.background.fill({ color: c, alpha });
  }

  private drawOverlay(): void {
    const vp = this.viewport;
    this.overlayWorld.scale.set(vp.zoom);
    this.overlayWorld.position.set(-vp.x * vp.zoom, -vp.y * vp.zoom);
    this.liveInk.clear();
    this.overlayScreen.clear();
    if (this.previewNode) {
      this.previewNode.destroy({ children: true });
      this.previewNode = null;
    }

    this.drawGhosts();
    const p = this.preview;
    if (p?.kind === 'stroke' && !this.ink) {
      const outline = strokeOutline(p.element);
      if (outline.length >= 6) {
        this.liveInk.poly(outline, true).fill({ color: hexToNumber(p.element.color) });
        this.liveInk.alpha = p.element.opacity;
      }
    } else if (p?.kind === 'shape') {
      const built = drawElement(p.element, {
        ...this.drawContext(),
        imageTexture: () => null,
      });
      if (built) {
        this.previewNode = built.node;
        this.overlayWorld.addChild(built.node);
      }
    } else if (p?.kind === 'marquee') {
      this.screenBox(p.box, { fill: 0.08, stroke: 1 });
    } else if (p?.kind === 'eraser') {
      const pts = p.path.map((q) => worldToScreen(vp, q));
      const r = p.radius * vp.zoom;
      const [first, ...rest] = pts;
      if (first) {
        this.overlayScreen.moveTo(first.x, first.y);
        for (const q of rest) this.overlayScreen.lineTo(q.x, q.y);
        this.overlayScreen.stroke({
          width: r * 2,
          color: 0x9ca3af,
          alpha: 0.35,
          cap: 'round',
          join: 'round',
        });
        const last = pts[pts.length - 1] ?? first;
        this.overlayScreen.circle(last.x, last.y, r).stroke({ width: 1.5, color: 0x374151 });
      }
    }

    if (this.selection) this.drawSelection(this.selection);
  }

  /**
   * Operation ghosts (plugin-api.md §7): shown elements drawn translucent with a dashed outline,
   * deleted ones with a dashed red outline, in world space so they follow pan and zoom. Custom
   * elements get the outline only: plugin code does not run for a preview. Rebuilt only when
   * the ghosts, the page, the zoom or the text resolution change.
   */
  private drawGhosts(): void {
    const key = {
      ghosts: this.ghosts,
      pageId: this.pageId,
      zoom: this.viewport.zoom,
      textRes: this.textRes,
    };
    const k = this.ghostKey;
    if (
      k &&
      k.ghosts === key.ghosts &&
      k.pageId === key.pageId &&
      k.zoom === key.zoom &&
      k.textRes === key.textRes
    ) {
      return;
    }
    this.ghostKey = key;
    this.clearGhosts();
    const ctx: DrawContext = {
      geometry: this.options.geometry,
      layoutText: (el) => this.options.layoutText(el),
      textResolution: this.textRes,
      imageTexture: (assetId) => this.imageTexture(assetId),
    };
    const dash = GHOST_DASH_PX.map((d) => d / key.zoom);
    const width = GHOST_OUTLINE_PX / key.zoom;
    const outline = (el: Element, color: number) => {
      const box = localBox(el, this.options.geometry);
      if (!box) return;
      const c = boxCenter(box);
      const corners = boxCorners(box).map((q) => rotateAbout(q, c, el.rotation));
      for (const run of dashPolyline([...corners, corners[0] as Vec2], dash)) {
        const [first, ...rest] = run as [Vec2, ...Vec2[]];
        this.ghostOutline.moveTo(first.x, first.y);
        for (const q of rest) this.ghostOutline.lineTo(q.x, q.y);
      }
      this.ghostOutline.stroke({ width, color, alpha: 1, cap: 'butt' });
    };
    for (const ghost of this.ghosts) {
      if (ghost.pageId !== this.pageId) continue;
      for (const el of ghost.shown) {
        const built = el.type === 'custom' ? null : drawElement(el, ctx);
        if (built) this.ghostContent.addChild(built.node);
        outline(el, SELECTION_COLOR);
      }
      for (const el of ghost.deleted) outline(el, GHOST_DELETE_COLOR);
    }
  }

  private clearGhosts(): void {
    for (const child of this.ghostContent.removeChildren()) child.destroy({ children: true });
    this.ghostOutline.clear();
  }

  private screenBox(box: Box, style: { fill: number; stroke: number }): void {
    const a = worldToScreen(this.viewport, { x: box.x, y: box.y });
    const b = worldToScreen(this.viewport, { x: box.x + box.width, y: box.y + box.height });
    this.overlayScreen
      .rect(a.x, a.y, b.x - a.x, b.y - a.y)
      .fill({ color: SELECTION_COLOR, alpha: style.fill })
      .stroke({ width: style.stroke, color: SELECTION_COLOR });
  }

  private drawSelection(frame: SelectionFrame): void {
    const vp = this.viewport;
    const c = boxCenter(frame.box);
    const corners: Vec2[] = [
      { x: frame.box.x, y: frame.box.y },
      { x: frame.box.x + frame.box.width, y: frame.box.y },
      { x: frame.box.x + frame.box.width, y: frame.box.y + frame.box.height },
      { x: frame.box.x, y: frame.box.y + frame.box.height },
    ].map((q) => worldToScreen(vp, rotateAbout(q, c, frame.rotation)));
    const flat = corners.flatMap((q) => [q.x, q.y]);
    this.overlayScreen.poly(flat, true).stroke({ width: 1.5, color: SELECTION_COLOR });

    const handles = handlePositions(frame, SELECT_UI.rotateHandleOffsetPx / vp.zoom);
    const r = SELECT_UI.handleDrawPx;
    for (const h of resizeHandlesFor(frame)) {
      const q = worldToScreen(vp, handles[h]);
      this.overlayScreen
        .rect(q.x - r, q.y - r, r * 2, r * 2)
        .fill({ color: 0xffffff })
        .stroke({ width: 1.5, color: SELECTION_COLOR });
    }
    const rot = worldToScreen(vp, handles.rotate);
    this.overlayScreen
      .circle(rot.x, rot.y, r)
      .fill({ color: 0xffffff })
      .stroke({ width: 1.5, color: SELECTION_COLOR });
  }
}

/**
 * Pre-compiles the WebGL programs the scene and overlay use, while the board loads (A2-T2 fix,
 * renderer-spike §6.10). PixiJS links a program the first time a pipeline draws, and checking the
 * link waits for the GPU (`getProgramParameter`, 20–43 ms on D1). Small Graphics are batched, but a
 * Graphics whose geometry has 400 or more attributes is drawn on its own with the `graphics`
 * program; the first committed pen stroke is usually such a Graphics, so its frame stalled. One
 * batched and one non-batched Graphics are drawn into a 4 × 4 offscreen texture, so nothing shows.
 */
export function warmUpPipelines(app: Pick<Application, 'renderer'>): void {
  const target = RenderTexture.create({ width: 4, height: 4 });
  const batched = new Graphics().rect(0, 0, 2, 2).fill(0xffffff);
  const direct = new Graphics();
  direct.context.batchMode = 'no-batch';
  direct.rect(0, 0, 2, 2).fill(0xffffff);
  const container = new Container();
  container.addChild(batched, direct);
  try {
    app.renderer.render({ container, target, clear: true });
  } finally {
    container.destroy({ children: true });
    target.destroy(true);
  }
}

/** Largest PNG side and area: within every WebGL2 GPU's texture limit, and memory-safe. */
export const MAX_EXPORT_SIDE = 8192;
export const MAX_EXPORT_PIXELS = 33_554_432;

/** The requested pixel ratio, lowered so the image stays within the export caps. */
export function exportPixelRatio(bounds: Box, requested: number): number {
  const want = Number.isFinite(requested) && requested > 0 ? requested : 1;
  const fit = Math.min(
    MAX_EXPORT_SIDE / bounds.width,
    MAX_EXPORT_SIDE / bounds.height,
    Math.sqrt(MAX_EXPORT_PIXELS / (bounds.width * bounds.height)),
  );
  return Math.min(want, fit);
}

async function canvasToPng(canvas: ICanvas): Promise<Blob> {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type: 'image/png' });
  const html = canvas as unknown as HTMLCanvasElement;
  return new Promise<Blob>((resolve, reject) => {
    html.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('the PNG could not be encoded'))),
      'image/png',
    );
  });
}
