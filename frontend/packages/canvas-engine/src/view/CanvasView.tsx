import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { EngineCore } from '../engine-core';
import type { GeometryContext } from '../geometry/element-geometry';
import type { TouchPolicy } from '../input/input-router';
import type { PageId, TextElement } from '../model/types';
import type { TextEditRequest, Tool, ToolStyle } from '../tools/tool';
import type { Viewport, ZoomLimits } from '../viewport/viewport';
import {
  browserEnv,
  CanvasController,
  measureHost,
  type CanvasPluginSource,
  type ControllerEnv,
} from './canvas-controller';
import type { ContentViolation } from './overlay/content-guard';
import { defaultFontStack } from './text-layout';
import { PixiRenderer } from './pixi-renderer';
import type { AssetResolver, FrameResult, Renderer, RendererOptions } from './renderer';
import type { PluginRegistry } from './plugins/plugin-api';
import type { FontStackResolver, TextLayout } from './text-layout';
import {
  startLongFrameLogger,
  type LongFrameLogger,
  type LongFrameLoggerOptions,
} from './long-frame-logger';

export interface CanvasViewProps {
  /**
   * The board's engine, or `null` while the board is still loading. With `null` the view
   * already mounts the renderer and runs its load-time warm-up (WebGL pipelines, ink surface),
   * so that cost overlaps the document fetch; the renderer is handed over when the engine
   * arrives.
   */
  engine: EngineCore | null;
  /** The page to show; `null` shows the document's first page. */
  pageId: PageId | null;
  tool: Tool;
  /** Text layout shared with the engine's `GeometryContext` (see `createTextLayout`). */
  layoutText(el: TextElement): TextLayout;
  /**
   * The app's font stacks per style and `handwritingStyle` (A2-T6, ADR-016). Pass the same
   * resolver to `createTextLayout`. Default: the built-in `FONT_STACKS`.
   */
  fontStack?: FontStackResolver;
  /**
   * The text layout from `createTextLayout`: when given, text is laid out and drawn again after
   * web fonts finish loading (`document.fonts`), so measurements match the bundled fonts.
   */
  textLayout?: { invalidate(): void };
  style?: ToolStyle;
  touchPolicy?: TouchPolicy;
  zoomLimits?: ZoomLimits;
  /** Backing-pixel cap (ADR-025); defaults to `DEFAULT_MAX_BACKING_PIXELS`. */
  maxBackingPixels?: number;
  initialViewport?: Viewport;
  resolveAsset?: AssetResolver;
  /**
   * The app's plugin registry (`createPluginRegistry`, plugin-api.md §3): custom elements are
   * drawn by their plugins, overlays are mounted and `openEditor` is used. Pass the same registry
   * to `EngineCore`.
   */
  plugins?: Pick<PluginRegistry, 'elementType'> & CanvasPluginSource;
  onViewportChange?(vp: Viewport): void;
  /** Replaces the built-in text editor overlay when given (see `CanvasController`). */
  onTextEditRequest?(req: TextEditRequest): void;
  /** Blocked world-layer content (plugin-api.md §8). Default: reported as an error. */
  onContentViolation?(error: ContentViolation): void;
  onFrame?(result: FrameResult, time: number): void;
  /** Receives the controller once mounted (imperative API: viewport, keys); `null` on unmount. */
  onController?(controller: CanvasController | null): void;
  /** Renderer factory; defaults to PixiJS. Tests inject a fake. */
  createRenderer?(options: RendererOptions): Renderer;
  env?: ControllerEnv;
  /**
   * Development diagnostics: log long animation frames with what the canvas drew in them
   * (`startLongFrameLogger`). Enable only in development builds or behind a debug flag.
   */
  debugLongFrames?: boolean | LongFrameLoggerOptions;
  'aria-label'?: string;
  className?: string;
  containerStyle?: CSSProperties;
}

const defaultRenderer = (options: RendererOptions): Renderer => new PixiRenderer(options);

/** A renderer mounted before the engine existed, waiting to be handed to the controller. */
interface WarmRenderer {
  readonly renderer: Renderer;
  readonly mounted: Promise<void>;
  readonly config: readonly unknown[];
  stop(): void;
}

const sameConfig = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/**
 * The canvas view: a focusable, keyboard-operable host element that the controller renders into.
 * Server data never enters this component. The document lives in the engine store
 * (CLAUDE.md state placement).
 */
export function CanvasView(props: CanvasViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<CanvasController | null>(null);
  const warmRef = useRef<WarmRenderer | null>(null);
  const loggerRef = useRef<LongFrameLogger | null>(null);
  // Set only from async callbacks: which engine finished starting, and whether start failed.
  const [readyEngine, setReadyEngine] = useState<EngineCore | null>(null);
  const [failed, setFailed] = useState(false);
  // Callbacks are read through a ref so a new function identity does not remount the canvas.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  const {
    engine,
    pageId,
    createRenderer = defaultRenderer,
    maxBackingPixels,
    touchPolicy,
    zoomLimits,
    env,
  } = props;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const p = latest.current;
    const runEnv = env ?? browserEnv();
    const config = [createRenderer, maxBackingPixels, env] as const;

    // The renderer reads the engine through `latest`, so one mounted before the engine
    // existed works unchanged once it arrives. It only uses them after `setDocument`.
    const current = () => {
      const e = latest.current.engine;
      if (!e) throw new Error('CanvasView: the renderer drew before the engine was attached');
      return e;
    };
    const geometry: GeometryContext = {
      measureText: (el) => current().geometry.measureText(el),
      customElement: (el) => latest.current.engine?.geometry.customElement?.(el) ?? null,
    };
    const newRenderer = () =>
      createRenderer({
        geometry,
        layoutText: (el) => latest.current.layoutText(el),
        queryVisible: (page, box) => latest.current.engine?.visibleIds(page, box) ?? [],
        customStatus: (el) => current().customStatus(el),
        plugins: { elementType: (type) => latest.current.plugins?.elementType(type) },
        fontStack: (family, id) => (latest.current.fontStack ?? defaultFontStack)(family, id),
        ...(p.resolveAsset
          ? {
              resolveAsset: (id: string) =>
                latest.current.resolveAsset?.(id) ?? Promise.resolve(null),
            }
          : {}),
      });

    // Take over a renderer warmed up by the previous run of this effect, if it still fits.
    let warm = warmRef.current;
    warmRef.current = null;
    if (warm && !sameConfig(warm.config, config)) {
      warm.stop();
      warm.renderer.destroy();
      warm = null;
    }
    let cancelled = false;

    if (!engine) {
      // Board still loading: mount now and run the warm-up frames until the engine arrives.
      if (!warm) {
        const renderer = newRenderer();
        let frame: number | null = null;
        let stopped = false;
        const step = (time: number) => {
          frame = null;
          if (stopped) return;
          const result = renderer.renderFrame();
          loggerRef.current?.noteFrame(result, time);
          if (result.again) frame = runEnv.requestFrame(step);
        };
        const mounted = renderer
          .mount(host, measureHost(host, runEnv, maxBackingPixels))
          .then(() => {
            if (!stopped) frame = runEnv.requestFrame(step);
          });
        warm = {
          renderer,
          mounted,
          config,
          stop: () => {
            stopped = true;
            if (frame !== null) runEnv.cancelFrame(frame);
            frame = null;
          },
        };
      }
      const held = warm;
      held.mounted.catch(() => {
        if (!cancelled) setFailed(true);
      });
      return () => {
        cancelled = true;
        // Keep it for the next run of this effect (the engine arriving, or StrictMode's second
        // run). If nothing claims it in this commit, it is destroyed.
        warmRef.current = held;
        queueMicrotask(() => {
          if (warmRef.current !== held) return;
          warmRef.current = null;
          held.stop();
          held.renderer.destroy();
        });
      };
    }

    warm?.stop();
    const renderer = warm?.renderer ?? newRenderer();
    const controller = new CanvasController({
      host,
      engine,
      pageId: p.pageId ?? engine.doc.pageOrder[0] ?? '',
      tool: p.tool,
      renderer,
      ...(warm ? { rendererMounted: true } : {}),
      ...(p.style ? { style: p.style } : {}),
      ...(touchPolicy ? { touchPolicy } : {}),
      ...(zoomLimits ? { zoomLimits } : {}),
      ...(maxBackingPixels !== undefined ? { maxBackingPixels } : {}),
      ...(p.initialViewport ? { initialViewport: p.initialViewport } : {}),
      ...(env ? { env } : {}),
      onViewportChange: (vp) => latest.current.onViewportChange?.(vp),
      ...(p.onTextEditRequest
        ? { onTextEditRequest: (req) => latest.current.onTextEditRequest?.(req) }
        : {}),
      plugins: {
        elementType: (type) => latest.current.plugins?.elementType(type),
        overlays: () => latest.current.plugins?.overlays?.() ?? [],
        subscribe: (listener) => latest.current.plugins?.subscribe?.(listener) ?? (() => undefined),
      },
      ...(p.resolveAsset
        ? {
            resolveAsset: (id: string) =>
              latest.current.resolveAsset?.(id) ?? Promise.resolve(null),
          }
        : {}),
      fontStack: (family, id) => (latest.current.fontStack ?? defaultFontStack)(family, id),
      onContentViolation: (err) => {
        const handler = latest.current.onContentViolation;
        if (handler) handler(err);
        else globalThis.reportError?.(err);
      },
      onFrame: (r, t) => {
        loggerRef.current?.noteFrame(r, t);
        latest.current.onFrame?.(r, t);
      },
    });
    controllerRef.current = controller;
    const started = warm
      ? warm.mounted.then(() => (cancelled ? undefined : controller.start()))
      : controller.start();
    started.then(
      () => {
        if (cancelled) return;
        setReadyEngine(engine);
        latest.current.onController?.(controller);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      latest.current.onController?.(null);
      controller.destroy();
      controllerRef.current = null;
    };
    // pageId, tool and style are synced by the effects below without remounting the renderer.
  }, [engine, createRenderer, maxBackingPixels, touchPolicy, zoomLimits, env]);

  const { debugLongFrames } = props;
  useEffect(() => {
    if (!debugLongFrames) return;
    const logger = startLongFrameLogger(debugLongFrames === true ? {} : debugLongFrames);
    loggerRef.current = logger;
    return () => {
      logger.stop();
      if (loggerRef.current === logger) loggerRef.current = null;
    };
  }, [debugLongFrames]);

  useEffect(() => {
    if (pageId) controllerRef.current?.setPage(pageId);
  }, [pageId]);

  // Web fonts (the bundled handwriting fonts) change text metrics when they finish loading.
  const { textLayout } = props;
  useEffect(() => {
    const fonts = hostRef.current?.ownerDocument.fonts;
    if (!textLayout || !fonts || typeof fonts.addEventListener !== 'function') return;
    const onLoaded = () => {
      textLayout.invalidate();
      controllerRef.current?.refreshText();
    };
    fonts.addEventListener('loadingdone', onLoaded);
    return () => fonts.removeEventListener('loadingdone', onLoaded);
  }, [textLayout]);

  useEffect(() => {
    controllerRef.current?.setTool(props.tool);
  }, [props.tool]);

  useEffect(() => {
    if (props.style) controllerRef.current?.setStyle(props.style);
  }, [props.style]);

  const shown = failed ? 'error' : engine && readyEngine === engine ? 'ready' : 'loading';

  return (
    <div
      ref={hostRef}
      role="application"
      aria-roledescription="whiteboard canvas"
      aria-label={props['aria-label'] ?? 'Whiteboard canvas'}
      aria-busy={shown === 'loading'}
      tabIndex={0}
      className={props.className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        outlineOffset: -2,
        ...props.containerStyle,
      }}
      data-status={shown}
    >
      {shown === 'error' ? (
        <p role="alert" style={{ margin: 16 }}>
          The canvas could not start: this browser or device did not provide WebGL.
        </p>
      ) : null}
    </div>
  );
}
