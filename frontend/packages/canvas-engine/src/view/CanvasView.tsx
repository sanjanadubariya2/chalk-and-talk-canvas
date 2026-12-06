import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { EngineCore } from '../engine-core';
import type { TouchPolicy } from '../input/input-router';
import type { PageId, TextElement } from '../model/types';
import type { TextEditRequest, Tool, ToolStyle } from '../tools/tool';
import type { Viewport, ZoomLimits } from '../viewport/viewport';
import { CanvasController, type ControllerEnv } from './canvas-controller';
import { PixiRenderer } from './pixi-renderer';
import type { AssetResolver, FrameResult, Renderer, RendererOptions } from './renderer';
import type { TextLayout } from './text-layout';

export interface CanvasViewProps {
  engine: EngineCore;
  pageId: PageId;
  tool: Tool;
  /** Text layout shared with the engine's `GeometryContext` (see `createTextLayout`). */
  layoutText(el: TextElement): TextLayout;
  style?: ToolStyle;
  touchPolicy?: TouchPolicy;
  zoomLimits?: ZoomLimits;
  /** Backing-pixel cap (ADR-025); defaults to `DEFAULT_MAX_BACKING_PIXELS`. */
  maxBackingPixels?: number;
  initialViewport?: Viewport;
  resolveAsset?: AssetResolver;
  onViewportChange?(vp: Viewport): void;
  onTextEditRequest?(req: TextEditRequest): void;
  onFrame?(result: FrameResult, time: number): void;
  /** Receives the controller once mounted (imperative API: viewport, keys); `null` on unmount. */
  onController?(controller: CanvasController | null): void;
  /** Renderer factory; defaults to PixiJS. Tests inject a fake. */
  createRenderer?(options: RendererOptions): Renderer;
  env?: ControllerEnv;
  'aria-label'?: string;
  className?: string;
  containerStyle?: CSSProperties;
}

const defaultRenderer = (options: RendererOptions): Renderer => new PixiRenderer(options);

/**
 * The canvas view: a focusable, keyboard-operable host element that the controller renders into.
 * Server data never enters this component. The document lives in the engine store
 * (CLAUDE.md state placement).
 */
export function CanvasView(props: CanvasViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<CanvasController | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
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
    const renderer = createRenderer({
      geometry: engine.geometry,
      layoutText: (el) => latest.current.layoutText(el),
      queryVisible: (page, box) => engine.visibleIds(page, box),
      ...(p.resolveAsset
        ? {
            resolveAsset: (id: string) =>
              latest.current.resolveAsset?.(id) ?? Promise.resolve(null),
          }
        : {}),
    });
    const controller = new CanvasController({
      host,
      engine,
      pageId: p.pageId,
      tool: p.tool,
      renderer,
      ...(p.style ? { style: p.style } : {}),
      ...(touchPolicy ? { touchPolicy } : {}),
      ...(zoomLimits ? { zoomLimits } : {}),
      ...(maxBackingPixels !== undefined ? { maxBackingPixels } : {}),
      ...(p.initialViewport ? { initialViewport: p.initialViewport } : {}),
      ...(env ? { env } : {}),
      onViewportChange: (vp) => latest.current.onViewportChange?.(vp),
      onTextEditRequest: (req) => latest.current.onTextEditRequest?.(req),
      onFrame: (r, t) => latest.current.onFrame?.(r, t),
    });
    controllerRef.current = controller;
    let cancelled = false;
    setStatus('loading');
    controller.start().then(
      () => {
        if (cancelled) return;
        setStatus('ready');
        latest.current.onController?.(controller);
      },
      () => {
        if (!cancelled) setStatus('error');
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

  useEffect(() => {
    controllerRef.current?.setPage(pageId);
  }, [pageId]);

  useEffect(() => {
    controllerRef.current?.setTool(props.tool);
  }, [props.tool]);

  useEffect(() => {
    if (props.style) controllerRef.current?.setStyle(props.style);
  }, [props.style]);

  return (
    <div
      ref={hostRef}
      role="application"
      aria-roledescription="whiteboard canvas"
      aria-label={props['aria-label'] ?? 'Whiteboard canvas'}
      aria-busy={status === 'loading'}
      tabIndex={0}
      className={props.className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        outlineOffset: -2,
        ...props.containerStyle,
      }}
      data-status={status}
    >
      {status === 'error' ? (
        <p role="alert" style={{ margin: 16 }}>
          The canvas could not start: this browser or device did not provide WebGL.
        </p>
      ) : null}
    </div>
  );
}
