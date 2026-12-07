import { Sprite, Text, Texture, type Container, type Graphics } from 'pixi.js';
import type { Box, Vec2 } from '../../math/geometry';
import { dashPattern, dashPolyline } from '../dash';
import { elementGraphics, familyList } from '../pixi-draw';
import { FONT_STACKS } from '../text-layout';
import type {
  AssetState,
  BitmapSource,
  FillPaint,
  PathStyle,
  RenderContext,
  StrokePaint,
  TextStyle,
} from './plugin-api';

/** What the renderer supplies for one `render` call. */
export interface RenderHooks {
  zoom: number;
  /** Backing resolution (device pixels per CSS pixel, after the ADR-025 cap). */
  resolution: number;
  /** Zoom-aware text resolution (texels per world unit) for `text`. */
  textResolution: number;
  /** CSS font stack for a schema font family (the app's `FontStackResolver`, A2-T6). */
  fontStack?(family: string): string;
  signal: AbortSignal;
  asset(assetId: string): AssetState;
  assetUrl(assetId: string): Promise<string | null>;
  invalidate(): void;
  /** Draws the labelled placeholder used for unknown types, in the element's local frame. */
  placeholder(target: Container, box: Box, label: string): Text[];
  /** A texture already uploaded for `source` (assets loaded by the renderer), if any. */
  textureFor(source: BitmapSource): Texture | undefined;
}

const HEX = /^#[0-9A-Fa-f]{6}$/u;
/** Upper bounds that keep a buggy or hostile plugin from exhausting memory in one call. */
const MAX_POINTS_PER_CALL = 100_000;
const MAX_TEXT_LENGTH = 10_000;
const ELLIPSE_SEGMENTS = 64;
/**
 * One texture per bitmap source, so re-rendering does not upload it again. A plugin that redraws
 * into the same canvas (re-rasterising a PDF page) gets the texture refreshed on its next draw.
 */
const uploaded = new WeakMap<BitmapSource, Texture>();

function colour(c: string): number {
  if (typeof c !== 'string' || !HEX.test(c)) throw new Error(`invalid colour ${JSON.stringify(c)}`);
  return Number.parseInt(c.slice(1), 16);
}

function alpha(p: FillPaint): number {
  const a = p.alpha ?? 1;
  if (!Number.isFinite(a)) throw new Error('invalid alpha');
  return Math.min(1, Math.max(0, a));
}

function finite(...n: number[]): boolean {
  return n.every(Number.isFinite);
}

function ellipseContour(c: Vec2, r: Vec2): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < ELLIPSE_SEGMENTS; i++) {
    const a = (i / ELLIPSE_SEGMENTS) * 2 * Math.PI;
    out.push({ x: c.x + r.x * Math.cos(a), y: c.y + r.y * Math.sin(a) });
  }
  return out;
}

function roundRectContour(b: Box, radius: number): Vec2[] {
  const r = Math.max(0, Math.min(radius, b.width / 2, b.height / 2));
  if (r === 0) {
    return [
      { x: b.x, y: b.y },
      { x: b.x + b.width, y: b.y },
      { x: b.x + b.width, y: b.y + b.height },
      { x: b.x, y: b.y + b.height },
    ];
  }
  const out: Vec2[] = [];
  const corners: [number, number, number][] = [
    [b.x + b.width - r, b.y + r, -Math.PI / 2],
    [b.x + b.width - r, b.y + b.height - r, 0],
    [b.x + r, b.y + b.height - r, Math.PI / 2],
    [b.x + r, b.y + r, Math.PI],
  ];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= 8; i++) {
      const a = start + (i / 8) * (Math.PI / 2);
      out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
  }
  return out;
}

/**
 * `RenderContext` over PixiJS (plugin-api.md §6). Everything is drawn into `target`, which the
 * renderer has placed at the element's `x`, `y`; plugins never see a PixiJS object (D6). Every
 * input is checked: plugin data is untrusted (§1.6), and a bad call throws, which the renderer
 * turns into a placeholder. Text is plain `Text` (canvas text): markup is never parsed.
 */
export function createPixiRenderContext(
  target: Container,
  hooks: RenderHooks,
): { ctx: RenderContext; texts: Text[] } {
  const texts: Text[] = [];
  let points = 0;
  const count = (n: number) => {
    points += n;
    if (points > MAX_POINTS_PER_CALL) throw new Error('too many points in one render');
  };

  const strokeRuns = (g: Graphics, contour: readonly Vec2[], s: StrokePaint, closed: boolean) => {
    if (contour.length < 2) return;
    const width = s.screenWidth ? s.width / hooks.zoom : s.width;
    if (!(width > 0) || !Number.isFinite(width)) throw new Error('invalid stroke width');
    const path = closed ? [...contour, contour[0] as Vec2] : [...contour];
    const pattern =
      s.dash === undefined
        ? null
        : typeof s.dash === 'string'
          ? dashPattern(s.dash, width)
          : s.dash;
    const runs = pattern ? dashPolyline(path, pattern) : [path];
    for (const run of runs) {
      const [first, ...rest] = run;
      if (!first) continue;
      g.moveTo(first.x, first.y);
      for (const p of rest) g.lineTo(p.x, p.y);
    }
    g.stroke({
      width,
      color: colour(s.color),
      alpha: alpha(s),
      cap: s.cap ?? (s.dash === 'dotted' ? 'round' : 'butt'),
      join: s.join ?? 'round',
    });
  };

  const drawContours = (
    contours: readonly (readonly Vec2[])[],
    style: PathStyle,
    closed: boolean,
  ) => {
    const clean = contours.filter((c) => c.length > 0);
    for (const c of clean) {
      count(c.length);
      if (!c.every((p) => finite(p.x, p.y))) throw new Error('non-finite coordinate');
    }
    const g = elementGraphics();
    const [outer, ...holes] = clean;
    if (style.fill && outer && outer.length >= 3) {
      g.poly(
        outer.flatMap((p) => [p.x, p.y]),
        true,
      ).fill({
        color: colour(style.fill.color),
        alpha: alpha(style.fill),
      });
      for (const hole of holes)
        if (hole.length >= 3)
          g.poly(
            hole.flatMap((p) => [p.x, p.y]),
            true,
          ).cut();
    }
    if (style.stroke) for (const c of clean) strokeRuns(g, c, style.stroke, closed);
    target.addChild(g);
  };

  const ctx: RenderContext = {
    zoom: hooks.zoom,
    resolution: hooks.resolution,
    signal: hooks.signal,

    path(contours, style) {
      drawContours(contours, style, style.closed ?? false);
    },
    rect(box, style) {
      if (!finite(box.x, box.y, box.width, box.height)) throw new Error('non-finite box');
      drawContours([roundRectContour(box, style.radius ?? 0)], style, true);
    },
    ellipse(center, radii, style) {
      if (!finite(center.x, center.y, radii.x, radii.y)) throw new Error('non-finite ellipse');
      drawContours(
        [ellipseContour(center, { x: Math.abs(radii.x), y: Math.abs(radii.y) })],
        style,
        true,
      );
    },
    text(value, at, style: TextStyle) {
      if (!finite(at.x, at.y, style.fontSize) || !(style.fontSize > 0))
        throw new Error('invalid text position or size');
      const stack =
        hooks.fontStack?.(style.fontFamily) ?? FONT_STACKS[style.fontFamily] ?? FONT_STACKS.sans;
      const t = new Text({
        // Plain text only (plugin-api.md §1.6): Pixi `Text` draws characters, never markup.
        text: String(value).slice(0, MAX_TEXT_LENGTH),
        style: {
          fontFamily: familyList(stack),
          fontSize: style.fontSize,
          fill: colour(style.color),
          fontWeight: style.bold ? 'bold' : 'normal',
          fontStyle: style.italic ? 'italic' : 'normal',
          align: style.align ?? 'left',
        },
        // Refined per text by the renderer's zoom pass (clampTextResolution), like text elements.
        resolution: hooks.textResolution,
      });
      t.anchor.set(
        style.align === 'center' ? 0.5 : style.align === 'right' ? 1 : 0,
        style.baseline === 'middle'
          ? 0.5
          : style.baseline === 'bottom'
            ? 1
            : style.baseline === 'alphabetic'
              ? 0.8
              : 0,
      );
      t.position.set(at.x, at.y);
      target.addChild(t);
      texts.push(t);
    },
    bitmap(source, box, options) {
      if (!finite(box.x, box.y, box.width, box.height)) throw new Error('non-finite box');
      let texture = hooks.textureFor(source);
      if (!texture) {
        texture = uploaded.get(source);
        if (texture) texture.source.update();
        else {
          texture = Texture.from(source);
          uploaded.set(source, texture);
        }
      }
      if (options?.smoothing === false) texture.source.scaleMode = 'nearest';
      const s = new Sprite(texture);
      s.position.set(box.x, box.y);
      s.width = box.width;
      s.height = box.height;
      target.addChild(s);
    },
    placeholder(box, label) {
      texts.push(...hooks.placeholder(target, box, String(label).slice(0, 200)));
    },
    asset: (assetId) => hooks.asset(assetId),
    assetUrl: (assetId) => hooks.assetUrl(assetId),
    invalidate: () => {
      if (!hooks.signal.aborted) hooks.invalidate();
    },
  };
  return { ctx, texts };
}
