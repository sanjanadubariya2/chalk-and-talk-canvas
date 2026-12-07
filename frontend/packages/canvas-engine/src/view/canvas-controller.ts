import { checkOperations } from '../commands/commands';
import type { ElementOperation } from '../commands/operations';
import type { EngineCore } from '../engine-core';
import { InputRouter, type RouterAction, type TouchPolicy } from '../input/input-router';
import { normalizePointer, type RawPointerInput } from '../input/pointer';
import type { PageId } from '../model/types';
import { previewVisibilityElements, type VisibilityPlan } from '../commands/visibility';
import { resolveLeaves } from '../selection/selection';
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
import type { FrameResult, OperationGhost, RenderSize, Renderer } from './renderer';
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
  onTextEditRequest?(req: TextEditRequest): void;
  /** Called after every rendered frame (metrics, tests). */
  onFrame?(result: FrameResult, time: number): void;
  env?: ControllerEnv;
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
      ...(options.onTextEditRequest ? { requestTextEdit: options.onTextEditRequest } : {}),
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
        this.schedule();
      }),
      engine.selection.subscribe(() => {
        this.syncSelection();
        this.schedule();
      }),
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
    this.tools.setTool(tool);
    this.options.renderer.setPreview(null);
    this.schedule();
  }

  setStyle(style: ToolStyle): void {
    this.ctx.style = style;
  }

  setPage(pageId: PageId): void {
    if (pageId === this.pageId) return;
    this.tools.active.onPointerCancel(this.ctx);
    this.pageId = pageId;
    this.ctx.pageId = pageId;
    this.options.engine.selection.clear();
    this.visibilityPreview = null;
    this.options.renderer.setDocument(this.options.engine.doc, pageId);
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

  getViewport(): Viewport {
    return this.viewport;
  }

  setViewport(vp: Viewport): void {
    if (vp.x === this.viewport.x && vp.y === this.viewport.y && vp.zoom === this.viewport.zoom)
      return;
    this.viewport = vp;
    this.options.renderer.setViewport(vp);
    this.syncSelection();
    this.options.onViewportChange?.(vp);
    this.schedule();
  }

  getSize(): RenderSize {
    return this.size;
  }

  destroy(): void {
    this.destroyed = true;
    this.visibilityPreview = null;
    if (this.frameId !== null) this.env.cancelFrame(this.frameId);
    this.frameId = null;
    for (const c of this.cleanups.splice(0)) c();
    this.ghosts.clear();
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
    const leaves = resolveLeaves(engine.doc, engine.selection.get()).filter(
      (el) => el.pageId === this.pageId,
    );
    renderer.setSelection(selectionFrame(leaves, engine.geometry));
  }

  private dispatch(actions: readonly RouterAction[]): void {
    if (actions.length === 0) return;
    this.tools.dispatch(actions);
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

    on('pointerdown', (e) => {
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
    on('pointermove', (e) => this.dispatch(this.router.pointerMove(event(e))));
    on('pointerup', (e) => this.dispatch(this.router.pointerUp(event(e))));
    on('pointercancel', (e) => this.dispatch(this.router.pointerCancel(event(e))));
    on('contextmenu', (e) => e.preventDefault());
    on(
      'wheel',
      (e) => {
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
      if (
        this.handleKey(e.key, { shift: e.shiftKey, mod: e.ctrlKey || e.metaKey, alt: e.altKey })
      ) {
        e.preventDefault();
      }
    });
    on('keyup', (e) => {
      if (e.key === ' ') this.router.setSpaceHeld(false);
    });
    on('blur', () => this.router.setSpaceHeld(false));
  }

  /** Keyboard handling, public so it can be driven and tested without DOM events. */
  handleKey(key: string, mods: { shift: boolean; mod: boolean; alt: boolean }): boolean {
    if (key === ' ') {
      this.router.setSpaceHeld(true);
      return true;
    }
    if (this.tools.keyDown(key, mods)) {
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
