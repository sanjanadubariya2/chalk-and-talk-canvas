import type { ElementOperation } from '../../commands/operations';
import type { EngineCore } from '../../engine-core';
import type { Box, Vec2 } from '../../math/geometry';
import type { PageId } from '../../model/types';
import { screenToWorld, worldToScreen, type Viewport } from '../../viewport/viewport';
import { checkAssetUrl } from '../plugins/asset-url';
import type {
  OverlayDefinition,
  OverlayHost,
  ScreenRect,
  WorldLayer,
  WorldLayerOptions,
} from '../plugins/plugin-api';
import type { AssetResolver } from '../renderer';
import { guardLayerContent, type ContentViolation } from './content-guard';
import { layerPlacement } from './world-transform';

/** What the overlay host needs from the canvas (`CanvasController`). */
export interface OverlayHostDeps {
  /** The canvas host element; the overlay root is appended to it. */
  readonly host: HTMLElement;
  readonly engine: EngineCore;
  pageId(): PageId;
  viewport(): Viewport;
  devicePixelRatio(): number;
  activeToolId(): string;
  previewOperations(pageId: PageId, operations: readonly ElementOperation[]): () => void;
  focusCanvas(): void;
  /** Ask the canvas for a frame; layers are placed in `flush()`, once per frame. */
  requestFrame(): void;
  resolveAsset?: AssetResolver;
  /** Page origin for the asset URL check. Default `location.origin`. */
  origin?: string;
  onContentViolation?: (error: ContentViolation) => void;
}

/** Stacking: above the scene (0), overlay (1) and live ink (2) canvases. */
const OVERLAY_Z = '3';

class Layer implements WorldLayer {
  readonly element: HTMLDivElement;
  private box: Box;
  private rotation: number;
  private interactive: boolean;
  private readonly sizing: 'scale' | 'resize';
  private readonly label: string | undefined;
  private readonly rectListeners = new Set<(rect: ScreenRect) => void>();
  private lastRect: ScreenRect | null = null;
  private lastTransform = '';
  private lastSize = '';
  private readonly stopGuard: () => void;
  dirty = true;
  destroyed = false;

  constructor(
    private readonly owner: CanvasOverlays,
    options: WorldLayerOptions,
  ) {
    if (options.interactive && !options.label?.trim()) {
      throw new Error('an interactive world layer needs an accessible label');
    }
    checkBox(options.box);
    this.box = { ...options.box };
    this.rotation = options.rotation ?? 0;
    this.interactive = options.interactive ?? false;
    this.sizing = options.sizing ?? 'scale';
    this.label = options.label;
    const doc = owner.root.ownerDocument;
    const el = doc.createElement('div');
    el.dataset.catWorldLayer = '';
    el.style.position = 'absolute';
    el.style.left = '0';
    el.style.top = '0';
    el.style.transformOrigin = '0 0';
    el.style.willChange = 'transform';
    el.style.boxSizing = 'border-box';
    this.element = el;
    this.applyInteractive();
    owner.root.appendChild(el);
    this.place(owner.deps.viewport());
    this.stopGuard = guardLayerContent(el, {
      allowedUrls: owner.allowedUrls,
      origin: owner.origin(),
      ...(owner.deps.onContentViolation ? { onViolation: owner.deps.onContentViolation } : {}),
    });
  }

  update(options: Partial<Pick<WorldLayerOptions, 'box' | 'rotation' | 'interactive'>>): void {
    if (this.destroyed) return;
    if (options.box) {
      checkBox(options.box);
      this.box = { ...options.box };
    }
    if (options.rotation !== undefined) this.rotation = options.rotation;
    if (options.interactive !== undefined && options.interactive !== this.interactive) {
      if (options.interactive && !this.label?.trim()) {
        throw new Error('an interactive world layer needs an accessible label');
      }
      this.interactive = options.interactive;
      this.applyInteractive();
    }
    this.dirty = true;
    this.owner.deps.requestFrame();
  }

  onScreenRect(listener: (rect: ScreenRect) => void): () => void {
    this.rectListeners.add(listener);
    if (this.lastRect) listener(this.lastRect);
    return () => this.rectListeners.delete(listener);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopGuard();
    this.rectListeners.clear();
    this.element.remove();
    this.owner.forget(this);
  }

  /** Writes the transform (and size) only when they changed: no layout reads. */
  place(vp: Viewport): void {
    this.dirty = false;
    const p = layerPlacement(vp, this.box, this.rotation, this.sizing);
    const size = `${p.width}x${p.height}`;
    if (size !== this.lastSize) {
      this.element.style.width = `${p.width}px`;
      this.element.style.height = `${p.height}px`;
      this.lastSize = size;
    }
    if (p.transform !== this.lastTransform) {
      this.element.style.transform = p.transform;
      this.lastTransform = p.transform;
    }
    const rect: ScreenRect = { ...p.screen, devicePixelRatio: this.owner.deps.devicePixelRatio() };
    const last = this.lastRect;
    if (
      !last ||
      last.x !== rect.x ||
      last.y !== rect.y ||
      last.width !== rect.width ||
      last.height !== rect.height ||
      last.rotation !== rect.rotation ||
      last.devicePixelRatio !== rect.devicePixelRatio
    ) {
      this.lastRect = rect;
      for (const l of [...this.rectListeners]) l(rect);
    }
  }

  private applyInteractive(): void {
    const el = this.element;
    el.style.pointerEvents = this.interactive ? 'auto' : 'none';
    if (this.interactive) {
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', this.label ?? '');
    } else {
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
    }
  }
}

function checkBox(box: Box): void {
  if (
    ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
    box.width < 0 ||
    box.height < 0
  ) {
    throw new Error('a world layer box needs finite coordinates and a non-negative size');
  }
}

/**
 * The world-space DOM and WebGL overlay host of one canvas (plugin-api.md §8). It owns a root
 * element above the canvases, mounts the registered overlays, and keeps every world layer aligned
 * with its world box: `flush()` runs once per rendered frame and writes one CSS transform per
 * layer that changed, with no layout reads. Layers stack in creation order.
 */
export class CanvasOverlays {
  readonly root: HTMLDivElement;
  readonly allowedUrls = new Set<string>();
  /** The `OverlayHost` handed to overlays and editors. */
  readonly api: OverlayHost;
  private readonly layers = new Set<Layer>();
  private readonly viewportListeners = new Set<(vp: Viewport) => void>();
  private readonly toolListeners = new Set<(toolId: string) => void>();
  private readonly mounted = new Map<OverlayDefinition, () => void>();
  private viewportDirty = false;
  private destroyed = false;

  constructor(readonly deps: OverlayHostDeps) {
    const root = deps.host.ownerDocument.createElement('div');
    root.dataset.catOverlays = '';
    root.style.position = 'absolute';
    root.style.inset = '0';
    root.style.zIndex = OVERLAY_Z;
    root.style.pointerEvents = 'none';
    root.style.overflow = 'hidden';
    deps.host.appendChild(root);
    this.root = root;
    this.api = {
      get engine() {
        return deps.engine;
      },
      pageId: () => deps.pageId(),
      viewport: () => deps.viewport(),
      onViewportChange: (listener) => {
        this.viewportListeners.add(listener);
        return () => this.viewportListeners.delete(listener);
      },
      worldToScreen: (p: Vec2) => worldToScreen(deps.viewport(), p),
      screenToWorld: (p: Vec2) => screenToWorld(deps.viewport(), p),
      activeToolId: () => deps.activeToolId(),
      onToolChange: (listener) => {
        this.toolListeners.add(listener);
        return () => this.toolListeners.delete(listener);
      },
      createWorldLayer: (options) => this.createLayer(options),
      previewOperations: (pageId, operations) => deps.previewOperations(pageId, operations),
      asset: (assetId) => this.asset(assetId),
      focusCanvas: () => deps.focusCanvas(),
    };
  }

  origin(): string {
    return this.deps.origin ?? globalThis.location?.origin ?? '';
  }

  /**
   * Whether a DOM event came from a world layer (the canvas must not handle it). Uses the
   * event path from dispatch time, so it holds even if a handler removed the target meanwhile.
   */
  owns(event: Event): boolean {
    const path = event.composedPath();
    const i = path.indexOf(this.root);
    return i > 0;
  }

  /** Mounts overlays that are new in `defs` and unmounts those no longer listed. */
  sync(defs: readonly OverlayDefinition[]): void {
    if (this.destroyed) return;
    const wanted = new Set(defs);
    for (const [def, unmount] of [...this.mounted]) {
      if (wanted.has(def)) continue;
      this.mounted.delete(def);
      guardedCall(unmount);
    }
    for (const def of defs) {
      if (this.mounted.has(def)) continue;
      try {
        const unmount = def.mount(this.api);
        this.mounted.set(def, typeof unmount === 'function' ? unmount : () => undefined);
      } catch (err) {
        globalThis.reportError?.(err);
      }
    }
  }

  /** Pan, zoom, resize, DPR or page change: layers move on the next frame. */
  viewportChanged(): void {
    this.viewportDirty = true;
    for (const l of this.layers) l.dirty = true;
  }

  toolChanged(toolId: string): void {
    for (const l of [...this.toolListeners]) guardedCall(() => l(toolId));
  }

  /** Called once per rendered frame: place dirty layers, then tell viewport listeners. */
  flush(): void {
    if (this.destroyed) return;
    const vp = this.deps.viewport();
    for (const layer of this.layers) if (layer.dirty) layer.place(vp);
    if (this.viewportDirty) {
      this.viewportDirty = false;
      for (const l of [...this.viewportListeners]) guardedCall(() => l(vp));
    }
  }

  createLayer(options: WorldLayerOptions): WorldLayer {
    if (this.destroyed) throw new Error('the canvas overlay host was destroyed');
    const layer = new Layer(this, options);
    this.layers.add(layer);
    return layer;
  }

  forget(layer: Layer): void {
    this.layers.delete(layer);
  }

  private async asset(assetId: string): Promise<string | null> {
    const resolve = this.deps.resolveAsset;
    if (!resolve || typeof assetId !== 'string') return null;
    try {
      const url = checkAssetUrl(await resolve(assetId), assetId, this.origin());
      if (url) this.allowedUrls.add(url);
      return url;
    } catch {
      return null;
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    for (const unmount of [...this.mounted.values()]) guardedCall(unmount);
    this.mounted.clear();
    for (const layer of [...this.layers]) layer.destroy();
    this.viewportListeners.clear();
    this.toolListeners.clear();
    this.destroyed = true;
    this.root.remove();
  }
}

/** Plugin callbacks must not break the canvas: errors are reported, not thrown. */
function guardedCall(fn: () => void): void {
  try {
    fn();
  } catch (err) {
    globalThis.reportError?.(err);
  }
}
