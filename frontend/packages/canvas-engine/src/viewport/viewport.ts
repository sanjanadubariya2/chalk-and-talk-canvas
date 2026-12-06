import { clamp, dist, mid, type Box, type Vec2 } from '../math/geometry';

/**
 * Camera over one page. Ephemeral UI state: never part of the document (schema §1.6).
 *
 * `x`, `y` are the world coordinates shown at the screen origin (top-left of the canvas
 * element). `zoom` is screen pixels per world unit. Therefore:
 *   screen = (world - (x, y)) * zoom
 *   world  = screen / zoom + (x, y)
 * Screen coordinates are CSS pixels relative to the canvas element, not the page.
 */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface ZoomLimits {
  min: number;
  max: number;
}

export const DEFAULT_ZOOM_LIMITS: ZoomLimits = { min: 0.1, max: 8 };

export const IDENTITY_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 };

export function screenToWorld(vp: Viewport, p: Vec2): Vec2 {
  return { x: p.x / vp.zoom + vp.x, y: p.y / vp.zoom + vp.y };
}

export function worldToScreen(vp: Viewport, p: Vec2): Vec2 {
  return { x: (p.x - vp.x) * vp.zoom, y: (p.y - vp.y) * vp.zoom };
}

/** World-space rectangle currently visible in a `size` screen area. Used for culling. */
export function visibleWorldBox(vp: Viewport, size: { width: number; height: number }): Box {
  return { x: vp.x, y: vp.y, width: size.width / vp.zoom, height: size.height / vp.zoom };
}

/** Pan by a screen-space delta (finger or mouse movement). */
export function panBy(vp: Viewport, screenDelta: Vec2): Viewport {
  return { x: vp.x - screenDelta.x / vp.zoom, y: vp.y - screenDelta.y / vp.zoom, zoom: vp.zoom };
}

/** Set zoom so the world point under `screenAnchor` stays under it. */
export function zoomTo(
  vp: Viewport,
  zoom: number,
  screenAnchor: Vec2,
  limits: ZoomLimits = DEFAULT_ZOOM_LIMITS,
): Viewport {
  const z = clamp(zoom, limits.min, limits.max);
  const anchorWorld = screenToWorld(vp, screenAnchor);
  return { x: anchorWorld.x - screenAnchor.x / z, y: anchorWorld.y - screenAnchor.y / z, zoom: z };
}

export function zoomBy(
  vp: Viewport,
  factor: number,
  screenAnchor: Vec2,
  limits: ZoomLimits = DEFAULT_ZOOM_LIMITS,
): Viewport {
  return zoomTo(vp, vp.zoom * factor, screenAnchor, limits);
}

/**
 * Fit `worldBox` into a `size` screen area with `padding` screen pixels on each side.
 * Never zooms in beyond `maxFitZoom` (default 1), so a single small element is not blown up.
 */
export function zoomToFit(
  worldBox: Box,
  size: { width: number; height: number },
  options: { padding?: number; maxFitZoom?: number; limits?: ZoomLimits } = {},
): Viewport {
  const padding = options.padding ?? 48;
  const limits = options.limits ?? DEFAULT_ZOOM_LIMITS;
  const maxFit = options.maxFitZoom ?? 1;
  const availW = Math.max(1, size.width - 2 * padding);
  const availH = Math.max(1, size.height - 2 * padding);
  const raw =
    worldBox.width === 0 && worldBox.height === 0
      ? maxFit
      : Math.min(
          worldBox.width > 0 ? availW / worldBox.width : Infinity,
          worldBox.height > 0 ? availH / worldBox.height : Infinity,
        );
  const zoom = clamp(Math.min(raw, maxFit), limits.min, limits.max);
  const cx = worldBox.x + worldBox.width / 2;
  const cy = worldBox.y + worldBox.height / 2;
  return { x: cx - size.width / 2 / zoom, y: cy - size.height / 2 / zoom, zoom };
}

/** Structural subset of DOM `WheelEvent` the engine needs. */
export interface WheelInput {
  deltaX: number;
  deltaY: number;
  /** 0 = pixel, 1 = line, 2 = page (DOM `WheelEvent.deltaMode`). */
  deltaMode: 0 | 1 | 2;
  ctrlKey: boolean;
  metaKey: boolean;
  /** Pointer position in screen (canvas-relative) coordinates. */
  screen: Vec2;
}

const LINE_HEIGHT_PX = 16;
const PAGE_HEIGHT_PX = 800;

/**
 * Wheel policy:
 *  - ctrl/meta + wheel, and trackpad pinch (browsers report pinch as ctrl+wheel), zoom about the pointer.
 *  - plain wheel / two-finger trackpad scroll pans.
 * Returns the new viewport.
 */
export function applyWheel(
  vp: Viewport,
  input: WheelInput,
  limits: ZoomLimits = DEFAULT_ZOOM_LIMITS,
): Viewport {
  const unit = input.deltaMode === 1 ? LINE_HEIGHT_PX : input.deltaMode === 2 ? PAGE_HEIGHT_PX : 1;
  const dx = input.deltaX * unit;
  const dy = input.deltaY * unit;
  if (input.ctrlKey || input.metaKey) {
    // Exponential mapping keeps zoom speed consistent across devices; clamp per-event step.
    const step = clamp(-dy * 0.01, -0.5, 0.5);
    return zoomBy(vp, Math.exp(step), input.screen, limits);
  }
  return panBy(vp, { x: -dx, y: -dy });
}

/** Two-finger state captured when a pinch starts. */
export interface PinchStart {
  viewport: Viewport;
  a: Vec2;
  b: Vec2;
}

/**
 * Pinch-zoom plus two-finger pan. The world point under the starting midpoint follows the
 * current midpoint, and zoom scales with finger distance.
 */
export function applyPinch(
  start: PinchStart,
  a: Vec2,
  b: Vec2,
  limits: ZoomLimits = DEFAULT_ZOOM_LIMITS,
): Viewport {
  const startDist = Math.max(1, dist(start.a, start.b));
  const zoom = clamp((start.viewport.zoom * dist(a, b)) / startDist, limits.min, limits.max);
  const anchorWorld = screenToWorld(start.viewport, mid(start.a, start.b));
  const m = mid(a, b);
  return { x: anchorWorld.x - m.x / zoom, y: anchorWorld.y - m.y / zoom, zoom };
}

/** Convert a screen-pixel tolerance (e.g. 6 px hit slop) into world units at this zoom. */
export function screenToWorldDistance(vp: Viewport, screenPx: number): number {
  return screenPx / vp.zoom;
}
