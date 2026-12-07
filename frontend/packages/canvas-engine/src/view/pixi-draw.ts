import {
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture,
  type TextStyleOptions,
} from 'pixi.js';
import {
  linePoints,
  localBox,
  shapeContours,
  type GeometryContext,
} from '../geometry/element-geometry';
import { boxCenter, type Vec2 } from '../math/geometry';
import type {
  ArrowHead,
  CustomElement,
  Element,
  ImageElement,
  LineElement,
  ShapeElement,
  StrokeElement,
  StrokeStyle,
  TextElement,
} from '../model/types';
import type { CustomStatus } from '../plugins/custom-elements';
import { dashPattern, dashPolyline } from './dash';
import { createPixiRenderContext, type RenderHooks } from './plugins/pixi-render-context';
import type { CustomElementDefinition } from './plugins/plugin-api';
import { measureLabel } from './line-label';
import { strokeOutline } from './stroke-outline';
import { defaultFontStack, FONT_STACKS, type TextLayout } from './text-layout';

export const hexToNumber = (hex: string): number => Number.parseInt(hex.slice(1), 16);

/** Split a CSS font stack into the family list Pixi expects. */
export function familyList(stack: string): string[] {
  return stack
    .split(',')
    .map((f) => f.trim().replace(/^(["'])(.*)\1$/u, '$2'))
    .filter((f) => f.length > 0);
}

export interface DrawContext {
  geometry: GeometryContext;
  layoutText(el: TextElement): TextLayout;
  /** Current zoom-aware text resolution (texels per world unit). */
  textResolution: number;
  /** Image textures resolved so far, by asset id. `null` = not available. */
  imageTexture(assetId: string): Texture | null | undefined;
  /** Plugin rendering (plugin-api.md §6). Absent: every custom element is a placeholder. */
  custom?: CustomDraw;
}

export interface CustomDraw {
  status(el: CustomElement): CustomStatus;
  definition(customType: string): CustomElementDefinition | undefined;
  hooks(el: CustomElement): RenderHooks;
  /** A plugin's `render` threw; the element is drawn as a placeholder instead. */
  onError?(el: CustomElement, error: unknown): void;
}

/** Display objects for one element. `texts` are re-rasterised when zoom changes. */
export interface ElementNode {
  node: Container;
  texts: Text[];
}

/**
 * A `Graphics` for a committed element, always batched. PixiJS's default (`batchMode: 'auto'`)
 * batches a Graphics only below 400 vertex attributes and draws a larger one on its own: one
 * draw call, VAO bind and uniform upload per element on EVERY frame, even when only the camera
 * moved. Outlined shapes (round joins), long lines and real pen strokes are often over that size,
 * so a busy page cost about 7 ms of main-thread time per frame for 4,000 shapes on D1
 * (performance.md §4). Batched geometry is packed when its render-group chunk is rebuilt (a
 * commit into that chunk), not per frame, so panning and zooming cost the same at any size.
 */
export function elementGraphics(): Graphics {
  const g = new Graphics();
  g.context.batchMode = 'batch';
  return g;
}

/** Draw a polyline, solid or dashed. */
function strokePolyline(
  g: Graphics,
  pts: readonly Vec2[],
  style: StrokeStyle,
  closed: boolean,
): void {
  if (pts.length < 2) return;
  const path = closed ? [...pts, pts[0] as Vec2] : [...pts];
  const pattern = dashPattern(style.dash, style.width);
  const runs = pattern ? dashPolyline(path, pattern) : [path];
  for (const run of runs) {
    const [first, ...rest] = run;
    if (!first) continue;
    g.moveTo(first.x, first.y);
    for (const p of rest) g.lineTo(p.x, p.y);
  }
  g.stroke({
    width: style.width,
    color: hexToNumber(style.color),
    cap: style.dash === 'dotted' ? 'round' : 'butt',
    join: 'round',
  });
}

function drawStroke(el: StrokeElement): Container {
  const g = elementGraphics();
  const outline = strokeOutline(el);
  if (outline.length >= 6) g.poly(outline, true).fill({ color: hexToNumber(el.color) });
  return g;
}

function drawShape(el: ShapeElement, ctx: DrawContext): { node: Container; texts: Text[] } {
  const c = new Container();
  const g = elementGraphics();
  const [outer, ...holes] = shapeContours(el);
  if (el.fill && outer) {
    g.poly(
      outer.flatMap((p) => [p.x, p.y]),
      true,
    ).fill({ color: hexToNumber(el.fill.color) });
    // Inner contours are holes (`ring`), as hit-testing treats them (even-odd).
    for (const hole of holes)
      g.poly(
        hole.flatMap((p) => [p.x, p.y]),
        true,
      ).cut();
  }
  if (el.stroke)
    for (const contour of shapeContours(el)) strokePolyline(g, contour, el.stroke, true);
  c.addChild(g);
  const texts: Text[] = [];
  if (el.label && el.label.paragraphs.some((p) => p.runs.some((r) => r.text.trim()))) {
    const label: TextElement = {
      ...el,
      type: 'text',
      text: el.label,
      width: el.width,
      fontFamily: 'sans',
      fontSize: 20,
      color: '#1E1E1E',
      align: 'center',
    };
    const layout = ctx.layoutText(label);
    const top = el.y + (el.height - layout.height) / 2;
    texts.push(...addTextLayout(c, label, layout, el.x, top, ctx.textResolution));
  }
  return { node: c, texts };
}

function arrowHead(g: Graphics, tip: Vec2, from: Vec2, head: ArrowHead, style: StrokeStyle): void {
  if (head === 'none') return;
  const color = hexToNumber(style.color);
  const len = Math.max(8, style.width * 4);
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const wing = (a: number): Vec2 => ({
    x: tip.x - len * Math.cos(angle + a),
    y: tip.y - len * Math.sin(angle + a),
  });
  if (head === 'dot') {
    g.circle(tip.x, tip.y, Math.max(3, style.width * 1.5)).fill({ color });
  } else if (head === 'triangle') {
    const l = wing(Math.PI / 7);
    const r = wing(-Math.PI / 7);
    g.poly([tip.x, tip.y, l.x, l.y, r.x, r.y], true).fill({ color });
  } else {
    const l = wing(Math.PI / 7);
    const r = wing(-Math.PI / 7);
    g.moveTo(l.x, l.y).lineTo(tip.x, tip.y).lineTo(r.x, r.y);
    g.stroke({ width: style.width, color, cap: 'round', join: 'round' });
  }
}

function drawLine(el: LineElement, ctx: DrawContext): { node: Container; texts: Text[] } {
  const c = new Container();
  const g = elementGraphics();
  const pts = linePoints(el);
  strokePolyline(g, pts, el.stroke, false);
  const first = pts[0];
  const second = pts[1];
  const last = pts[pts.length - 1];
  const beforeLast = pts[pts.length - 2];
  if (first && second) arrowHead(g, first, second, el.startArrow, el.stroke);
  if (last && beforeLast) arrowHead(g, last, beforeLast, el.endArrow, el.stroke);
  c.addChild(g);
  const texts: Text[] = [];
  const label = measureLabel(el);
  if (label && first && last) {
    const t = new Text({
      text: label,
      style: {
        fontFamily: familyList(FONT_STACKS.sans),
        fontSize: 14,
        fill: hexToNumber(el.stroke.color),
      },
      resolution: ctx.textResolution,
    });
    t.anchor.set(0.5, 1);
    t.position.set((first.x + last.x) / 2, (first.y + last.y) / 2 - el.stroke.width - 2);
    c.addChild(t);
    texts.push(t);
  }
  return { node: c, texts };
}

function addTextLayout(
  parent: Container,
  el: Pick<TextElement, 'fontFamily' | 'fontSize' | 'color'>,
  layout: TextLayout,
  ox: number,
  oy: number,
  resolution: number,
): Text[] {
  const texts: Text[] = [];
  const color = hexToNumber(el.color);
  const underline = elementGraphics();
  let underlined = false;
  for (const line of layout.lines) {
    for (const seg of line.segments) {
      if (!seg.text) continue;
      const style: TextStyleOptions = {
        fontFamily: familyList(layout.fontStack ?? defaultFontStack(el.fontFamily)),
        fontSize: el.fontSize,
        fontWeight: seg.bold ? 'bold' : 'normal',
        fontStyle: seg.italic ? 'italic' : 'normal',
        fill: color,
        lineHeight: layout.lineHeight,
      };
      const t = new Text({ text: seg.text, style, resolution });
      t.position.set(ox + seg.x, oy + line.y);
      parent.addChild(t);
      texts.push(t);
      if (seg.underline) {
        const y = oy + line.y + el.fontSize * 1.1;
        underline.moveTo(ox + seg.x, y).lineTo(ox + seg.x + seg.width, y);
        underlined = true;
      }
    }
  }
  if (underlined) {
    underline.stroke({ width: Math.max(1, el.fontSize / 16), color });
    parent.addChild(underline);
  } else {
    underline.destroy();
  }
  return texts;
}

function drawText(el: TextElement, ctx: DrawContext): { node: Container; texts: Text[] } {
  const c = new Container();
  const layout = ctx.layoutText(el);
  const texts = addTextLayout(c, el, layout, el.x, el.y, ctx.textResolution);
  return { node: c, texts };
}

/** Labelled placeholder (schema §1.5 for unknown custom types; images without an asset URL). */
export function placeholder(
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  ctx: Pick<DrawContext, 'textResolution'>,
): { node: Container; texts: Text[] } {
  const c = new Container();
  const g = elementGraphics();
  g.rect(x, y, w, h).fill({ color: 0xf1f3f5 });
  strokePolyline(
    g,
    [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ],
    { color: '#6B7280', width: 1.5, dash: 'dashed' },
    true,
  );
  c.addChild(g);
  const t = new Text({
    text: label,
    style: { fontFamily: familyList(FONT_STACKS.sans), fontSize: 14, fill: 0x374151 },
    resolution: ctx.textResolution,
  });
  t.position.set(x + 8, y + 8);
  c.addChild(t);
  return { node: c, texts: [t] };
}

function drawImage(el: ImageElement, ctx: DrawContext): { node: Container; texts: Text[] } {
  const texture = ctx.imageTexture(el.assetId);
  if (!texture) {
    return placeholder(
      el.x,
      el.y,
      el.width,
      el.height,
      texture === null ? 'Image not available' : 'Loading image…',
      ctx,
    );
  }
  const frameTexture = el.crop
    ? new Texture({
        source: texture.source,
        frame: new Rectangle(el.crop.x, el.crop.y, el.crop.width, el.crop.height),
      })
    : texture;
  const s = new Sprite(frameTexture);
  s.position.set(el.x, el.y);
  s.width = el.width;
  s.height = el.height;
  return { node: s, texts: [] };
}

const PLACEHOLDER_LABEL: Record<Exclude<CustomStatus['kind'], 'ready'>, string> = {
  unknown: 'is not available',
  newer: 'needs a newer version of the app',
  invalid: "can't be shown",
};

/**
 * A custom element: drawn by its plugin through `RenderContext` in the element's local frame
 * (plugin-api.md §6), or a labelled placeholder when the type is unknown, newer or invalid
 * (§4), or when `render` throws.
 */
function drawCustom(el: CustomElement, ctx: DrawContext): { node: Container; texts: Text[] } {
  const status = ctx.custom?.status(el) ?? { kind: 'unknown' as const };
  const fallback = (label: string) =>
    placeholder(el.x, el.y, el.width, el.height, `${el.customType} ${label}`, ctx);
  if (status.kind !== 'ready') return fallback(PLACEHOLDER_LABEL[status.kind]);
  const def = ctx.custom?.definition(el.customType);
  if (!def || !ctx.custom) return fallback(PLACEHOLDER_LABEL.unknown);
  const node = new Container();
  node.position.set(el.x, el.y);
  try {
    const { ctx: rc, texts } = createPixiRenderContext(node, ctx.custom.hooks(el));
    def.render(status.element, rc);
    return { node, texts };
  } catch (err) {
    node.destroy({ children: true });
    ctx.custom.onError?.(el, err);
    return fallback('could not be drawn');
  }
}

/**
 * Build the display objects for an element, in world coordinates. The returned node is
 * rotated about the centre of the element's local box (schema §2).
 */
export function drawElement(el: Element, ctx: DrawContext): ElementNode | null {
  let built: { node: Container; texts: Text[] };
  switch (el.type) {
    case 'stroke':
      built = { node: drawStroke(el), texts: [] };
      break;
    case 'shape':
      built = drawShape(el, ctx);
      break;
    case 'line':
      built = drawLine(el, ctx);
      break;
    case 'text':
      built = drawText(el, ctx);
      break;
    case 'image':
      built = drawImage(el, ctx);
      break;
    case 'custom':
      built = drawCustom(el, ctx);
      break;
    case 'group':
      return null;
  }
  const wrapper = new Container();
  wrapper.addChild(built.node);
  wrapper.alpha = el.opacity;
  if (el.rotation !== 0) {
    const box = localBox(el, ctx.geometry);
    if (box) {
      const c = boxCenter(box);
      wrapper.pivot.set(c.x, c.y);
      wrapper.position.set(c.x, c.y);
      wrapper.rotation = el.rotation;
    }
  }
  return { node: wrapper, texts: built.texts };
}
