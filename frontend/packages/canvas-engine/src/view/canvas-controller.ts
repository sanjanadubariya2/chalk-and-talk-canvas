import { checkOperations } from '../commands/commands';
import type { ElementOperation } from '../commands/operations';
import type { EngineCore } from '../engine-core';
import { InputRouter, type RouterAction, type TouchPolicy } from '../input/input-router';
import { normalizePointer, type RawPointerInput } from '../input/pointer';
import type { CustomElement, ElementId, PageId } from '../model/types';
import { previewVisibilityElements, type VisibilityPlan } from '../commands/visibility';
import { resolveLeaves, selectableIdFor } from '../selection/selection';
import { selectionFrame } from '../selection/transform';
import {
  DEFAULT_TOOL_STYLE,
  type TextEditRequest,
  type Tool,
  type ToolContext,
  type ToolStyle,
} from '../tools/tool';
import { ToolController } from '../tools/tool-controller';
import {
  applyWheel,
  DEFAULT_ZOOM_LIMITS,
  IDENTITY_VIEWPORT,
  panBy,
  zoomBy,
  type Viewport,
  type ZoomLimits,
} from '../viewport/viewport';
import type { ContentViolation } from './overlay/content-guard';
import { CanvasOverlays } from './overlay/overlay-host';
import { openTextEditor } from './overlay/text-editor';
import type { FontStackResolver } from './text-layout';
import type { CustomElementDefinition, OverlayDefinition, OverlayHost } from './plugins/plugin-api';
import type {
  AssetResolver,
  FrameResult,
  ImageExportResult,
  OperationGhost,
  RenderSize,
  Renderer,
} from './renderer';
import { checkExportBounds, pageContentBounds, type PngExportOptions } from './export/svg-export';
import { backingResolution } from './resolution';

/** Browser services, injectable so the controller is testable in jsdom. */
export interface ControllerEnv {
  requestFrame(cb: (time: number) => void): number;
  cancelFrame(id: number): void;
  devicePixelRatio(): number;
  /** Calls `onChange` once when the DPR changes; returns an unsubscribe. */
  watchDpr(dpr: number, onChange: () => void): () => void;
  observeResize(el: HTMLElement, onResize: () => void): () => void;
}

export const browserEnv = (): ControllerEnv => ({
  requestFrame: (cb) => requestAnimationFrame(cb),
  cancelFrame: (id) => cancelAnimationFrame(id),
  devicePixelRatio: () => window.devicePixelRatio || 1,
  watchDpr: (dpr, onChange) => {
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
    mq.addEventListener('change', onChange, { once: true });
    return () => mq.removeEventListener('change', onChange);
  },
  observeResize: (el, onResize) => {
    const ro = new ResizeObserver(() => onResize());
    ro.observe(el);
    return () => ro.disconnect();
  },
});

export interface CanvasControllerOptions {
  host: HTMLElement;
  engine: EngineCore;
  pageId: PageId;
  tool: Tool;
  renderer: Renderer;
  /**
   * The renderer was already mounted into `host` (warmed up while the board loaded, see
   * `<CanvasView>`): `start()` resizes it instead of mounting it again.
   */
  rendererMounted?: boolean;
  style?: ToolStyle;
  touchPolicy?: TouchPolicy;
  zoomLimits?: ZoomLimits;
  maxBackingPixels?: number;
  initialViewport?: Viewport;
  onViewportChange?(vp: Viewport): void;
  /**
   * Replaces the built-in text editor overlay (A2-T3) when given: the app opens its own editor
   * and calls `commitTextEdit`.
   */
  onTextEditRequest?(req: TextEditRequest): void;
  /**
   * The app's plugin registry (`createPluginRegistry`): overlays are mounted from it and custom
   * element editors (`openEditor`) are looked up in it.
   */
  plugins?: CanvasPluginSource;
  /** Resolves asset ids for `OverlayHost.asset` (checked with `checkAssetUrl`). */
  resolveAsset?: AssetResolver;
  /** Page origin for asset URL checks. Default `location.origin`. */
  origin?: string;
  /** Receives blocked world-layer content (plugin-api.md §8). Default: reported as an error. */
  onContentViolation?(error: ContentViolation): void;
  /** The app's font stacks (A2-T6) for the text editor overlay; same as the text layout's. */
  fontStack?: FontStackResolver;
  /** Called after every rendered frame (metrics, tests). */
  onFrame?(result: FrameResult, time: number): void;
  env?: ControllerEnv;
}

/** What the canvas reads from the plugin registry (`AppPluginRegistry` satisfies it). */
export interface CanvasPluginSource {
  elementType?(customType: string): CustomElementDefinition | undefined;
  overlays?(): readonly OverlayDefinition[];
  subscribe?(listener: () => void): () => void;
}

/** The host's CSS size, DPR and capped backing resolution (ADR-025). */
export function measureHost(
  host: HTMLElement,
  env: Pick<ControllerEnv, 'devicePixelRatio'>,
  maxBackingPixels?: number,
): RenderSize {
  const rect = host.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = env.devicePixelRatio();
  const input = { cssWidth: width, cssHeight: height, dpr };
  const resolution = backingResolution(
    maxBackingPixels === undefined ? input : { ...input, maxBackingPixels },
  );
  return { width, height, resolution, dpr };
}

/** Keyboard pan step in screen pixels; zoom step factor. */
export const KEY_PAN_PX = 50;
export const KEY_ZOOM_FACTOR = 1.25;

/**
 * Binds an `EngineCore` and a `Renderer` to a DOM element. Framework-free: `<CanvasView>`
 * wraps it for React. It owns the single rAF loop, which runs only while something is dirty.
 *
 * Input (ADR-025): Pointer Events for mouse, touch and pen (with coalesced samples and pen
 * pressure), two-finger pan and pinch zoom and palm rejection via `InputRouter`, wheel and
 * trackpad zoom, and keyboard (tool keys, undo/redo, arrow-key pan, +/−/0 zoom). Nothing depends
 * on hover. Resolution: `ResizeObserver`, DPR changes, backing resolution capped by
 * `backingResolution`.
 */
export class CanvasController {
  private readonly env: ControllerEnv;
  private readonly router: InputRouter;
  private readonly tools: ToolController;
  private readonly ctx: ToolContext;
  private viewport: Viewport;
  private size: RenderSize = { width: 1, height: 1, resolution: 1, dpr: 1 };
  private frameId: number | null = null;
  private readonly cleanups: (() => void)[] = [];
  private unwatchDpr: (() => void) | null = null;
  private started = false;
  private destroyed = false;
  private pageId: PageId;
  /** The Improve visibility preview being shown (A2-T5), if any. */
  private visibilityPreview: { readonly cancel: () => void } | null = null;
  private readonly ghosts = new Set<OperationGhost>();
  private overlays: CanvasOverlays | null = null;
  /** The open editor (text overlay or a plugin's `openEditor`); one at a time. */
  private editor: { elementId: ElementId | null; close(): void } | null = null;
  /** The display filter (`setDisplayFilter`, CR-A1-10): the only elements drawn, or null. */
  private filter: ReadonlySet<ElementId> | null = null;

  constructor(private readonly options: CanvasControllerOptions) {
    this.env = options.env ?? browserEnv();
    this.viewport = options.initialViewport ?? IDENTITY_VIEWPORT;
    this.pageId = options.pageId;
    const zoomLimits = options.zoomLimits ?? DEFAULT_ZOOM_LIMITS;
    this.router = new InputRouter(() => this.viewport, {
      zoomLimits,
      ...(options.touchPolicy ? { touchPolicy: options.touchPolicy } : {}),
    });
    this.ctx = {
      engine: options.engine,
      pageId: this.pageId,
      viewport: () => this.viewport,
      style: options.style ?? DEFAULT_TOOL_STYLE,
      setPreview: (p) => {
        options.renderer.setPreview(p);
        this.schedule();
      },
      requestTextEdit: options.onTextEditRequest ?? ((req) => this.openTextEditor(req)),
      requestElementEdit: (el) => this.openElementEditor(el),
    };
    this.tools = new ToolController(options.tool, this.ctx, (vp) => this.setViewport(vp));
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const { host, engine, renderer } = this.options;
    host.style.position = host.style.position || 'relative';
    host.style.touchAction = 'none';
    host.style.userSelect = 'none';
    this.size = this.measure();
    if (this.options.rendererMounted) renderer.resize(this.size);
    else await renderer.mount(host, this.size);
    if (this.destroyed) return;
    renderer.setDocument(engine.doc, this.pageId);
    renderer.setViewport(this.viewport);
    this.syncSelection();

    renderer.setFrameRequester?.(() => this.schedule());
    const overlays = new CanvasOverlays({
      host,
      engine,
      pageId: () => this.pageId,
      viewport: () => this.viewport,
      devicePixelRatio: () => this.size.dpr,
      activeToolId: () => this.tools.active.id,
      previewOperations: (pageId, operations) => this.previewOperations(pageId, operations),
      focusCanvas: () => this.focusCanvas(),
      requestFrame: () => this.schedule(),
      ...(this.options.resolveAsset ? { resolveAsset: this.options.resolveAsset } : {}),
      ...(this.options.origin ? { origin: this.options.origin } : {}),
      ...(this.options.onContentViolation
        ? { onContentViolation: this.options.onContentViolation }
        : {}),
    });
    this.overlays = overlays;
    const plugins = this.options.plugins;
    overlays.sync(plugins?.overlays?.() ?? []);
    const onOverlayKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.editor) {
        e.preventDefault();
        this.closeEditor();
        this.focusCanvas();
      }
    };
    overlays.root.addEventListener('keydown', onOverlayKey);
    this.cleanups.push(
      engine.onPluginsChange(() => {
        renderer.refreshCustom?.();
        this.schedule();
      }),
      engine.store.subscribe((doc, changes) => {
        // Any document change ends a visibility preview: it was made for the old content.
        if (this.visibilityPreview) this.endVisibilityPreview();
        else renderer.applyChanges(doc, changes);
        if (changes.elements.size > 0) this.syncSelection();
        const editing = this.editor?.elementId;
        if (editing && changes.elements.has(editing) && !doc.elements[editing]) this.closeEditor();
        this.schedule();
      }),
      engine.selection.subscribe((ids) => {
        this.syncSelection();
        const editing = this.editor?.elementId;
        const el = editing ? engine.doc.elements[editing] : undefined;
        if (el?.type === 'custom' && !ids.has(selectableIdFor(el))) this.closeEditor();
        this.schedule();
      }),
      plugins?.subscribe?.(() => overlays.sync(plugins.overlays?.() ?? [])) ?? (() => undefined),
      () => overlays.root.removeEventListener('keydown', onOverlayKey),
      this.env.observeResize(host, () => this.handleResize()),
    );
    this.watchDpr();
    this.listen();
    this.schedule();
  }

  get activeTool(): Tool {
    return this.tools.active;
  }

  setTool(tool: Tool): void {
    if (tool === this.tools.active) return;
    this.closeEditor();
    this.tools.setTool(tool);
    this.options.renderer.setPreview(null);
    this.overlays?.toolChanged(tool.id);
    this.schedule();
  }

  /**
   * Lays out and redraws all text again, for example after a web font finished loading (call the
   * text layout's `invalidate()` first). Rebuilds the spatial index, since text bounds change.
   */
  refreshText(): void {
    if (!this.started || this.destroyed) return;
    const { engine, renderer } = this.options;
    engine.index.rebuild(engine.doc.elements);
    renderer.setDocument(engine.doc, this.pageId);
    this.syncSelection();
    this.schedule();
  }

  /** The overlay host of this canvas (plugin-api.md §8), once started. */
  get overlayHost(): OverlayHost | null {
    return this.overlays?.api ?? null;
  }

  focusCanvas(): void {
    this.options.host.focus({ preventScroll: true });
  }

  /** Opens the built-in text editor overlay (A2-T3). Closes any other editor first. */
  openTextEditor(req: TextEditRequest): void {
    const overlays = this.overlays;
    if (!overlays || this.destroyed || this.filter) return;
    this.closeEditor();
    const entry: { elementId: ElementId | null; close(): void } = {
      elementId: req.mode === 'edit' ? req.element.id : null,
      close: () => undefined,
    };
    this.editor = entry;
    entry.close = openTextEditor(overlays.api, req, {
      setHidden: (ids) => {
        this.options.renderer.setHidden?.(ids);
        this.schedule();
      },
      onClose: () => {
        if (this.editor === entry) this.editor = null;
      },
      ...(this.options.fontStack ? { fontStack: this.options.fontStack } : {}),
    });
  }

  /**
   * Opens a custom element's editor (`openEditor`, plugin-api.md §8): on double-click or Enter
   * with one custom element selected. Elements shown as placeholders (unknown, newer or invalid)
   * are not editable. The editor closes on Esc, a tool or page switch, deselection or deletion.
   */
  openElementEditor(el: CustomElement): void {
    const overlays = this.overlays;
    if (!overlays || this.destroyed || this.filter) return;
    const status = this.options.engine.customStatus(el);
    const def = this.options.plugins?.elementType?.(el.customType);
    if (status.kind !== 'ready' || !def?.openEditor) return;
    this.closeEditor();
    try {
      const close = def.openEditor(status.element, overlays.api);
      this.editor = {
        elementId: el.id,
        close: typeof close === 'function' ? close : () => undefined,
      };
    } catch (err) {
      globalThis.reportError?.(err);
    }
  }

  /** Closes the open editor, if any (a text editor commits first). */
  closeEditor(): void {
    const e = this.editor;
    this.editor = null;
    if (!e) return;
    try {
      e.close();
    } catch (err) {
      globalThis.reportError?.(err);
    }
  }

  /**
   * A view-only display filter (CR-A1-10), for example to replay how a page was built: only the
   * elements in `ids` are drawn; `null` clears the filter and draws everything again.
   *
   * While a filter is set the controller accepts no editing input: pointer input does not reach
   * the active tool (an unfinished gesture is cancelled), tool and undo/redo keys are ignored and
   * no editor opens (an open one is closed first). Navigation still works: wheel, pinch,
   * two-finger, middle-button and space-drag pan, and the arrow and +/−/0 keys. Selection chrome
   * shows only selected elements inside the filter.
   *
   * Nothing is persisted and the document, history and selection are not changed. Hit-testing
   * (`engine.elementAt`), commands and export read the document and ignore the filter. Document
   * changes made through the engine while a filter is set are applied, but an element is drawn
   * only if its id is in `ids`. The filter stays set across `setPage`. Ids on other pages, or
   * unknown ids, are ignored. Group elements draw nothing themselves: list their members.
   */
  setDisplayFilter(ids: Iterable<ElementId> | null): void {
    if (this.destroyed || (ids === null && this.filter === null)) return;
    const { renderer } = this.options;
    if (!renderer.setDisplayFilter) {
      throw new Error('This renderer does not support display filters (setDisplayFilter).');
    }
    const next = ids === null ? null : new Set(ids);
    if (next && !this.filter) {
      this.closeEditor();
      this.tools.active.onPointerCancel(this.ctx);
      renderer.setPreview(null);
    }
    this.filter = next;
    renderer.setDisplayFilter(next);
    if (this.started) this.syncSelection();
    this.schedule();
  }

  /** The display filter that is set (`setDisplayFilter`), or null. */
  get displayFilter(): ReadonlySet<ElementId> | null {
    return this.filter;
  }

  setStyle(style: ToolStyle): void {
    this.ctx.style = style;
  }

  setPage(pageId: PageId): void {
    if (pageId === this.pageId) return;
    this.closeEditor();
    this.tools.active.onPointerCancel(this.ctx);
    this.pageId = pageId;
    this.ctx.pageId = pageId;
    this.options.engine.selection.clear();
    this.visibilityPreview = null;
    this.options.renderer.setDocument(this.options.engine.doc, pageId);
    this.overlays?.viewportChanged();
    this.schedule();
  }

  /**
   * Improve visibility, step 2 (A2-T5, ADR-018): draws the page with the plan's proposed colours
   * without changing the document or history. Returns a function that ends the preview (Cancel);
   * apply with `engine.commands.applyVisibility(plan)` (Apply), which also ends it. Any document
   * change or page switch ends it too, and a newer preview replaces it. Hit-testing and selection
   * keep working on the real document, since only colours differ.
   */
  previewVisibility(plan: VisibilityPlan): () => void {
    if (!this.started || this.destroyed) return () => undefined;
    const { engine, renderer } = this.options;
    const base = engine.doc;
    const elements = { ...base.elements };
    for (const [id, el] of previewVisibilityElements(base, plan)) elements[id] = el;
    const entry = {
      cancel: () => {
        if (this.visibilityPreview === entry) this.endVisibilityPreview();
      },
    };
    this.visibilityPreview = entry;
    renderer.setDocument({ ...base, elements }, this.pageId);
    this.schedule();
    return entry.cancel;
  }

  private endVisibilityPreview(): void {
    this.visibilityPreview = null;
    if (this.destroyed) return;
    this.options.renderer.setDocument(this.options.engine.doc, this.pageId);
    this.syncSelection();
    this.schedule();
  }

  /**
   * Shows `operations` as a ghost over `pageId` without changing the document or the history
   * (plugin-api.md §7, CR-A6-3): inserted and updated elements translucent with a dashed
   * outline, deleted ones with a dashed red outline. World space, so it follows pan and zoom;
   * drawn by the renderer, so it is not interactive and costs no layout. It shows while
   * `pageId` is the current page. The batch is checked like `applyOperations` (page bounds,
   * schemas, invariants, `LIMITS`) against the current document, and an invalid batch throws
   * `CommandError`. The ghost is a snapshot: re-check before applying. Call the returned
   * function to remove it (idempotent). The overlay host's `previewOperations` delegates here.
   */
  previewOperations(pageId: PageId, operations: readonly ElementOperation[]): () => void {
    const plan = checkOperations(this.options.engine.doc, pageId, operations);
    const ghost: OperationGhost = {
      pageId,
      shown: [...plan.inserted, ...plan.updated],
      deleted: plan.deleted,
    };
    this.ghosts.add(ghost);
    this.pushGhosts();
    return () => {
      if (!this.ghosts.delete(ghost)) return;
      this.pushGhosts();
    };
  }

  private pushGhosts(): void {
    if (this.destroyed) return;
    this.options.renderer.setGhosts?.([...this.ghosts]);
    this.schedule();
  }

  /**
   * Exports a page as PNG (A2-T7) through the mounted renderer, so it looks like the canvas,
   * web fonts included. Default: the current page's content plus 24 units of padding, at 2 pixels
   * per world unit (lowered to stay within `MAX_EXPORT_SIDE` and `MAX_EXPORT_PIXELS`), with the
   * page background. Reads the document only. For SVG, use `exportPageSvg`.
   */
  async exportPng(options: PngExportOptions = {}): Promise<ImageExportResult> {
    const { engine, renderer } = this.options;
    if (!this.started || this.destroyed) throw new Error('the canvas is not running');
    if (!renderer.exportImage) throw new Error('this renderer cannot export images');
    const pageId = options.pageId ?? this.pageId;
    return renderer.exportImage({
      doc: engine.doc,
      pageId,
      bounds: checkExportBounds(
        options.bounds ?? pageContentBounds(engine, pageId, options.padding),
      ),
      pixelRatio: options.pixelRatio ?? 2,
      background: options.background ?? true,
      timeoutMs: options.timeoutMs ?? 5000,
    });
  }

  getViewport(): Viewport {
    return this.viewport;
  }

  setViewport(vp: Viewport): void {
    if (vp.x === this.viewport.x && vp.y === this.viewport.y && vp.zoom === this.viewport.zoom)
      return;
    this.viewport = vp;
    this.options.renderer.setViewport(vp);
    this.overlays?.viewportChanged();
    this.syncSelection();
    this.options.onViewportChange?.(vp);
    this.schedule();
  }

  getSize(): RenderSize {
    return this.size;
  }

  destroy(): void {
    this.closeEditor();
    this.destroyed = true;
    this.visibilityPreview = null;
    this.filter = null;
    if (this.frameId !== null) this.env.cancelFrame(this.frameId);
    this.frameId = null;
    for (const c of this.cleanups.splice(0)) c();
    this.ghosts.clear();
    this.overlays?.destroy();
    this.overlays = null;
    this.unwatchDpr?.();
    this.options.renderer.destroy();
  }

  /* --------------------------------------------------------------------- loop */

  /** Request one frame. Multiple requests before the frame coalesce. */
  schedule(): void {
    if (this.frameId !== null || this.destroyed || !this.started) return;
    this.frameId = this.env.requestFrame((time) => {
      this.frameId = null;
      const result = this.options.renderer.renderFrame();
      this.overlays?.flush();
      this.options.onFrame?.(result, time);
      if (result.again) this.schedule();
    });
  }

  /* --------------------------------------------------------------- resolution */

  private measure(): RenderSize {
    return measureHost(this.options.host, this.env, this.options.maxBackingPixels);
  }

  private handleResize(): void {
    const next = this.measure();
    const s = this.size;
    if (
      next.width === s.width &&
      next.height === s.height &&
      next.resolution === s.resolution &&
      next.dpr === s.dpr
    )
      return;
    this.size = next;
    this.options.renderer.resize(next);
    this.overlays?.viewportChanged();
    this.schedule();
  }

  private watchDpr(): void {
    this.unwatchDpr?.();
    this.unwatchDpr = this.env.watchDpr(this.env.devicePixelRatio(), () => {
      if (this.destroyed) return;
      this.handleResize();
      this.watchDpr();
    });
  }

  /* -------------------------------------------------------------------- input */

  private syncSelection(): void {
    const { engine, renderer } = this.options;
    const filter = this.filter;
    const leaves = resolveLeaves(engine.doc, engine.selection.get()).filter(
      (el) => el.pageId === this.pageId && (filter === null || filter.has(el.id)),
    );
    renderer.setSelection(selectionFrame(leaves, engine.geometry));
  }

  private dispatch(actions: readonly RouterAction[]): void {
    // A display filter blocks editing: only viewport actions (pan, pinch) get through.
    const allowed = this.filter ? actions.filter((a) => a.type === 'viewport') : actions;
    if (allowed.length === 0) return;
    this.tools.dispatch(allowed);
    this.schedule();
  }

  private origin(): { x: number; y: number } {
    const r = this.options.host.getBoundingClientRect();
    return { x: r.left, y: r.top };
  }

  private toRaw(e: PointerEvent): RawPointerInput {
    const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    return {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      clientX: e.clientX,
      clientY: e.clientY,
      pressure: e.pressure,
      button: e.button,
      buttons: e.buttons,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      timeStamp: e.timeStamp,
      coalesced: coalesced.map((c) => ({
        clientX: c.clientX,
        clientY: c.clientY,
        pressure: c.pressure,
        timeStamp: c.timeStamp,
      })),
    };
  }

  private listen(): void {
    const host = this.options.host;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      host.addEventListener(type, fn, opts);
      this.cleanups.push(() => host.removeEventListener(type, fn, opts));
    };
    const event = (e: PointerEvent) =>
      normalizePointer(this.toRaw(e), this.viewport, this.origin());
    // Events from interactive world layers belong to their overlay, not to the canvas (§8).
    const mine = (e: Event) => !this.overlays?.owns(e);

    on('pointerdown', (e) => {
      if (!mine(e)) return;
      if (e.pointerType === 'mouse' && e.button === 2) return;
      e.preventDefault();
      host.focus({ preventScroll: true });
      try {
        host.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events have no active pointer to capture.
      }
      this.dispatch(this.router.pointerDown(event(e)));
    });
    on('pointermove', (e) => {
      if (mine(e)) this.dispatch(this.router.pointerMove(event(e)));
    });
    on('pointerup', (e) => {
      if (mine(e)) this.dispatch(this.router.pointerUp(event(e)));
    });
    on('pointercancel', (e) => {
      if (mine(e)) this.dispatch(this.router.pointerCancel(event(e)));
    });
    on('contextmenu', (e) => {
      if (mine(e)) e.preventDefault();
    });
    on(
      'wheel',
      (e) => {
        if (!mine(e)) return;
        e.preventDefault();
        const o = this.origin();
        this.setViewport(
          applyWheel(
            this.viewport,
            {
              deltaX: e.deltaX,
              deltaY: e.deltaY,
              deltaMode: e.deltaMode === 1 ? 1 : e.deltaMode === 2 ? 2 : 0,
              ctrlKey: e.ctrlKey,
              metaKey: e.metaKey,
              screen: { x: e.clientX - o.x, y: e.clientY - o.y },
            },
            this.options.zoomLimits ?? DEFAULT_ZOOM_LIMITS,
          ),
        );
      },
      { passive: false },
    );
    on('keydown', (e) => {
      if (!mine(e)) return;
      if (
        this.handleKey(e.key, { shift: e.shiftKey, mod: e.ctrlKey || e.metaKey, alt: e.altKey })
      ) {
        e.preventDefault();
      }
    });
    on('keyup', (e) => {
      if (mine(e) && e.key === ' ') this.router.setSpaceHeld(false);
    });
    on('blur', () => this.router.setSpaceHeld(false));
  }

  /** Keyboard handling, public so it can be driven and tested without DOM events. */
  handleKey(key: string, mods: { shift: boolean; mod: boolean; alt: boolean }): boolean {
    if (key === ' ') {
      this.router.setSpaceHeld(true);
      return true;
    }
    if (!this.filter && this.tools.keyDown(key, mods)) {
      this.schedule();
      return true;
    }
    const limits = this.options.zoomLimits ?? DEFAULT_ZOOM_LIMITS;
    const centre = { x: this.size.width / 2, y: this.size.height / 2 };
    switch (key) {
      case '+':
      case '=':
        this.setViewport(zoomBy(this.viewport, KEY_ZOOM_FACTOR, centre, limits));
        return true;
      case '-':
      case '_':
        this.setViewport(zoomBy(this.viewport, 1 / KEY_ZOOM_FACTOR, centre, limits));
        return true;
      case '0':
        this.setViewport(zoomBy(this.viewport, 1 / this.viewport.zoom, centre, limits));
        return true;
      case 'ArrowLeft':
        this.setViewport(panBy(this.viewport, { x: KEY_PAN_PX, y: 0 }));
        return true;
      case 'ArrowRight':
        this.setViewport(panBy(this.viewport, { x: -KEY_PAN_PX, y: 0 }));
        return true;
      case 'ArrowUp':
        this.setViewport(panBy(this.viewport, { x: 0, y: KEY_PAN_PX }));
        return true;
      case 'ArrowDown':
        this.setViewport(panBy(this.viewport, { x: 0, y: -KEY_PAN_PX }));
        return true;
      default:
        return false;
    }
  }
}
