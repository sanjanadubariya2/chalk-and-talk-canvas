import type { EngineCore } from '../../engine-core';
import { linePoints, localBox, shapeContours, worldBounds } from '../../geometry/element-geometry';
import { boxCenter, unionBoxes, type Box, type Vec2 } from '../../math/geometry';
import { pageElementsInOrder } from '../../ordering/fractional-order';
import type {
  ArrowHead,
  CustomElement,
  Element,
  ImageElement,
  LineElement,
  PageId,
  ShapeElement,
  StrokeElement,
  StrokeStyle,
  TextElement,
} from '../../model/types';
import { patternColor, patternGeometry } from '../background';
import { dashPattern } from '../dash';
import { measureLabel } from '../line-label';
import type {
  AssetState,
  BitmapSource,
  CustomElementDefinition,
  FillPaint,
  PathStyle,
  RenderContext,
  StrokePaint,
} from '../plugins/plugin-api';
import { strokeOutline } from '../stroke-outline';
import {
  defaultFontStack,
  resolveFontStack,
  type FontStackResolver,
  type TextLayout,
} from '../text-layout';

/** An image embedded in the export: a `data:` URL and its pixel size (for crops). */
export interface EmbeddedImage {
  readonly href: string;
  readonly width: number;
  readonly height: number;
}

export interface PageExportOptions {
  /** The text layout the canvas uses (`createTextLayout`), so exported text wraps the same. */
  layoutText(el: TextElement): TextLayout;
  /** Font stacks for plugin text (A2-T6); text elements use their layout's stack. */
  fontStack?: FontStackResolver;
  /** Plugin element types (the registry). Without it, custom elements export as placeholders. */
  plugins?: { elementType(customType: string): CustomElementDefinition | undefined };
  /**
   * Image bytes for embedding (`createAssetEmbedder`). The file must stand alone, so images are
   * never linked. Without it, or when it answers `null`, an image exports as a placeholder.
   */
  embedAsset?(assetId: string): Promise<EmbeddedImage | null>;
  /** Asset bitmaps for plugins (`RenderContext.asset`). Without it, plugin assets are missing. */
  loadBitmap?(assetId: string): Promise<BitmapSource | null>;
  /** World area to export. Default: the page content's bounds plus `padding`. */
  bounds?: Box;
  /** Margin around the content, world units. Default 24. */
  padding?: number;
  /** Draw the page background colour and pattern. Default true. */
  background?: boolean;
  /** Pixels per world unit for plugin bitmaps and the PNG. Default 2. */
  pixelRatio?: number;
  /** Upper bound for waiting on plugin assets and re-renders, ms. Default 5000. */
  timeoutMs?: number;
}

/** A page as an SVG picture: the document's elements in page order (A2-T7). */
export interface PageSvg {
  readonly svg: string;
  /** The world area the picture shows; 1 world unit is 1 CSS pixel. */
  readonly bounds: Box;
}

/** Content area when a page is empty, so the export is never zero-sized. */
const EMPTY_PAGE: Box = { x: 0, y: 0, width: 800, height: 600 };
const MAX_SIDE = 32_768;
const HEX = /^#[0-9A-Fa-f]{6}$/u;
const RAD_TO_DEG = 180 / Math.PI;

/* --------------------------------------------------------------------------- XML text */

/** Escapes text for XML content and double-quoted attributes. Text is never parsed as markup. */
export function xmlEscape(value: string): string {
  let out = '';
  // By code point: characters XML 1.0 does not allow (most C0 controls, lone surrogates,
  // U+FFFE and U+FFFF) are dropped, and markup characters are escaped.
  for (const ch of value) {
    const c = ch.codePointAt(0) ?? 0;
    if (c === 0x26) out += '&amp;';
    else if (c === 0x3c) out += '&lt;';
    else if (c === 0x3e) out += '&gt;';
    else if (c === 0x22) out += '&quot;';
    else if (c === 0x27) out += '&apos;';
    else if (
      c === 0x9 ||
      c === 0xa ||
      c === 0xd ||
      (c >= 0x20 && c <= 0xd7ff) ||
      (c >= 0xe000 && c <= 0xfffd) ||
      c >= 0x10000
    )
      out += ch;
  }
  return out;
}

/** A number for SVG output: finite, at most 3 decimals. */
function n(v: number): string {
  if (!Number.isFinite(v)) throw new Error('non-finite coordinate in export');
  return String(Math.round(v * 1000) / 1000);
}

const colour = (hex: string): string => (HEX.test(hex) ? hex.toLowerCase() : '#000000');
const alpha = (a: number | undefined): number =>
  a === undefined || !Number.isFinite(a) ? 1 : Math.min(1, Math.max(0, a));

function attrs(values: Record<string, string | number | undefined>): string {
  let out = '';
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined) continue;
    out += ` ${k}="${typeof v === 'number' ? n(v) : xmlEscape(v)}"`;
  }
  return out;
}

function pathData(contours: readonly (readonly Vec2[])[], closed: boolean): string {
  let d = '';
  for (const c of contours) {
    c.forEach((p, i) => {
      d += `${i === 0 ? 'M' : 'L'}${n(p.x)} ${n(p.y)}`;
    });
    if (closed && c.length > 0) d += 'Z';
  }
  return d;
}

function strokeAttrs(s: StrokeStyle): Record<string, string | number | undefined> {
  const pattern = dashPattern(s.dash, s.width);
  return {
    fill: 'none',
    stroke: colour(s.color),
    'stroke-width': s.width,
    'stroke-linecap': s.dash === 'dotted' ? 'round' : 'butt',
    'stroke-linejoin': 'round',
    'stroke-dasharray': pattern ? pattern.map(n).join(' ') : undefined,
  };
}

/* ----------------------------------------------------------------------- core elements */

function textLayoutSvg(
  el: Pick<TextElement, 'fontFamily' | 'fontSize' | 'color'>,
  layout: TextLayout,
  ox: number,
  oy: number,
): string {
  const family = layout.fontStack ?? defaultFontStack(el.fontFamily);
  let out = '';
  let underline = '';
  for (const line of layout.lines) {
    for (const seg of line.segments) {
      if (!seg.text) continue;
      out += `<text${attrs({
        x: ox + seg.x,
        y: oy + line.y + layout.lineHeight / 2,
        'dominant-baseline': 'central',
        'font-family': family,
        'font-size': el.fontSize,
        'font-weight': seg.bold ? 'bold' : undefined,
        'font-style': seg.italic ? 'italic' : undefined,
        fill: colour(el.color),
        'xml:space': 'preserve',
      })}>${xmlEscape(seg.text)}</text>`;
      if (seg.underline) {
        const y = oy + line.y + el.fontSize * 1.1;
        underline += `M${n(ox + seg.x)} ${n(y)}L${n(ox + seg.x + seg.width)} ${n(y)}`;
      }
    }
  }
  if (underline)
    out += `<path${attrs({
      d: underline,
      stroke: colour(el.color),
      'stroke-width': Math.max(1, el.fontSize / 16),
    })}/>`;
  return out;
}

function strokeSvg(el: StrokeElement): string {
  const flat = strokeOutline(el);
  if (flat.length < 6) return '';
  const pts: Vec2[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push({ x: flat[i] ?? 0, y: flat[i + 1] ?? 0 });
  return `<path${attrs({ d: pathData([pts], true), fill: colour(el.color) })}/>`;
}

function shapeSvg(el: ShapeElement, contours: readonly Vec2[][], options: PageExportOptions) {
  let out = '';
  if (el.fill && contours.length > 0)
    out += `<path${attrs({
      d: pathData(contours, true),
      fill: colour(el.fill.color),
      'fill-rule': 'evenodd',
    })}/>`;
  if (el.stroke)
    out += `<path${attrs({ d: pathData(contours, true), ...strokeAttrs(el.stroke) })}/>`;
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
    const layout = options.layoutText(label);
    out += textLayoutSvg(label, layout, el.x, el.y + (el.height - layout.height) / 2);
  }
  return out;
}

function arrowSvg(tip: Vec2, from: Vec2, head: ArrowHead, s: StrokeStyle): string {
  if (head === 'none') return '';
  const fill = colour(s.color);
  const len = Math.max(8, s.width * 4);
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const wing = (a: number): Vec2 => ({
    x: tip.x - len * Math.cos(angle + a),
    y: tip.y - len * Math.sin(angle + a),
  });
  if (head === 'dot')
    return `<circle${attrs({ cx: tip.x, cy: tip.y, r: Math.max(3, s.width * 1.5), fill })}/>`;
  const l = wing(Math.PI / 7);
  const r = wing(-Math.PI / 7);
  if (head === 'triangle') return `<path${attrs({ d: pathData([[tip, l, r]], true), fill })}/>`;
  return `<path${attrs({
    d: pathData([[l, tip, r]], false),
    fill: 'none',
    stroke: fill,
    'stroke-width': s.width,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  })}/>`;
}

function lineSvg(el: LineElement): string {
  const pts = linePoints(el);
  let out = `<path${attrs({ d: pathData([pts], false), ...strokeAttrs(el.stroke) })}/>`;
  const [first, second] = pts;
  const last = pts[pts.length - 1];
  const beforeLast = pts[pts.length - 2];
  if (first && second) out += arrowSvg(first, second, el.startArrow, el.stroke);
  if (last && beforeLast) out += arrowSvg(last, beforeLast, el.endArrow, el.stroke);
  const label = measureLabel(el);
  if (label && first && last)
    out += `<text${attrs({
      x: (first.x + last.x) / 2,
      y: (first.y + last.y) / 2 - el.stroke.width - 2,
      'text-anchor': 'middle',
      'font-family': defaultFontStack('sans'),
      'font-size': 14,
      fill: colour(el.stroke.color),
    })}>${xmlEscape(label)}</text>`;
  return out;
}

/** The labelled "not available" box, as the canvas draws it (schema §1.5). */
function placeholderSvg(box: Box, label: string): string {
  return (
    `<rect${attrs({
      x: box.x,
      y: box.y,
      width: Math.max(0, box.width),
      height: Math.max(0, box.height),
      fill: '#f1f3f5',
      stroke: '#6b7280',
      'stroke-width': 1.5,
      'stroke-dasharray': '6 4.5',
    })}/>` +
    `<text${attrs({
      x: box.x + 8,
      y: box.y + 8,
      'dominant-baseline': 'hanging',
      'font-family': defaultFontStack('sans'),
      'font-size': 14,
      fill: '#374151',
    })}>${xmlEscape(label.slice(0, 200))}</text>`
  );
}

async function imageSvg(el: ImageElement, options: PageExportOptions): Promise<string> {
  let image: EmbeddedImage | null;
  try {
    image = (await options.embedAsset?.(el.assetId)) ?? null;
  } catch {
    image = null;
  }
  if (!image || !isSafeImageHref(image.href)) return placeholderSvg(el, 'Image not available');
  const crop = el.crop ?? { x: 0, y: 0, width: image.width, height: image.height };
  // A nested viewport shows exactly the crop rectangle, stretched to the element's box.
  return `<svg${attrs({
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
    viewBox: `${n(crop.x)} ${n(crop.y)} ${n(crop.width)} ${n(crop.height)}`,
    preserveAspectRatio: 'none',
  })}><image${attrs({
    width: image.width,
    height: image.height,
    href: image.href,
    preserveAspectRatio: 'none',
  })}/></svg>`;
}

/** Only embedded raster images: never a link, script-capable type or SVG. */
export function isSafeImageHref(href: string): boolean {
  return /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/u.test(href);
}

/* ------------------------------------------------------------------- custom elements */

interface CustomPass {
  readonly assets: Map<string, AssetState>;
  readonly pending: Set<Promise<unknown>>;
  invalidated: boolean;
}

/**
 * Draws a custom element through its plugin's `render` (plugin-api.md §6, "an export path calls
 * the same render against an export surface"), into SVG markup in the element's local frame.
 */
function customSvg(
  el: CustomElement,
  def: CustomElementDefinition,
  element: CustomElement,
  pass: CustomPass,
  options: PageExportOptions,
  signal: AbortSignal,
): string {
  let out = '';
  const pixelRatio = options.pixelRatio ?? 2;
  const finite = (...v: number[]) => v.every(Number.isFinite);
  const fillAttrs = (f: FillPaint | undefined) =>
    f ? { fill: colour(f.color), 'fill-opacity': alpha(f.alpha) } : { fill: 'none' };
  const strokeOf = (s: StrokePaint | undefined) => {
    if (!s) return {};
    if (!(s.width > 0) || !Number.isFinite(s.width)) throw new Error('invalid stroke width');
    const pattern =
      s.dash === undefined
        ? null
        : typeof s.dash === 'string'
          ? dashPattern(s.dash, s.width)
          : s.dash;
    return {
      stroke: colour(s.color),
      'stroke-opacity': alpha(s.alpha),
      'stroke-width': s.width,
      'vector-effect': s.screenWidth ? 'non-scaling-stroke' : undefined,
      'stroke-linecap': s.cap ?? (s.dash === 'dotted' ? 'round' : 'butt'),
      'stroke-linejoin': s.join ?? 'round',
      'stroke-dasharray': pattern?.length ? pattern.map(n).join(' ') : undefined,
    };
  };
  const style = (s: PathStyle) => ({ ...fillAttrs(s.fill), ...strokeOf(s.stroke) });
  const ctx: RenderContext = {
    zoom: 1,
    resolution: pixelRatio,
    signal,
    path(contours, s) {
      const clean = contours.filter((c) => c.length > 0);
      for (const c of clean)
        if (!c.every((p) => finite(p.x, p.y))) throw new Error('non-finite coordinate');
      out += `<path${attrs({
        d: pathData(clean, s.closed ?? false),
        'fill-rule': 'evenodd',
        ...style(s),
      })}/>`;
    },
    rect(box, s) {
      if (!finite(box.x, box.y, box.width, box.height)) throw new Error('non-finite box');
      const r = Math.max(0, s.radius ?? 0);
      out += `<rect${attrs({
        x: Math.min(box.x, box.x + box.width),
        y: Math.min(box.y, box.y + box.height),
        width: Math.abs(box.width),
        height: Math.abs(box.height),
        rx: r > 0 ? r : undefined,
        ...style(s),
      })}/>`;
    },
    ellipse(center, radii, s) {
      if (!finite(center.x, center.y, radii.x, radii.y)) throw new Error('non-finite ellipse');
      out += `<ellipse${attrs({
        cx: center.x,
        cy: center.y,
        rx: Math.abs(radii.x),
        ry: Math.abs(radii.y),
        ...style(s),
      })}/>`;
    },
    text(value, at, s) {
      if (!finite(at.x, at.y, s.fontSize) || !(s.fontSize > 0))
        throw new Error('invalid text position or size');
      const baseline =
        s.baseline === 'middle'
          ? 'central'
          : s.baseline === 'bottom'
            ? 'text-after-edge'
            : s.baseline === 'alphabetic'
              ? 'alphabetic'
              : 'hanging';
      out += `<text${attrs({
        x: at.x,
        y: at.y,
        'text-anchor': s.align === 'center' ? 'middle' : s.align === 'right' ? 'end' : 'start',
        'dominant-baseline': baseline,
        'font-family': resolveFontStack(options.fontStack, s.fontFamily),
        'font-size': s.fontSize,
        'font-weight': s.bold ? 'bold' : undefined,
        'font-style': s.italic ? 'italic' : undefined,
        fill: colour(s.color),
        'xml:space': 'preserve',
      })}>${xmlEscape(String(value).slice(0, 10_000))}</text>`;
    },
    bitmap(source, box) {
      if (!finite(box.x, box.y, box.width, box.height)) throw new Error('non-finite box');
      const href = bitmapDataUrl(source);
      out += href
        ? `<image${attrs({
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            href,
            preserveAspectRatio: 'none',
          })}/>`
        : placeholderSvg(box, 'Image not available');
    },
    placeholder(box, label) {
      out += placeholderSvg(box, String(label));
    },
    asset(assetId) {
      const known = pass.assets.get(assetId);
      if (known) return known;
      if (!options.loadBitmap || typeof assetId !== 'string') return { status: 'missing' };
      const loading: AssetState = { status: 'loading' };
      pass.assets.set(assetId, loading);
      // The plugin drew a loading state: draw again once the asset has settled.
      pass.invalidated = true;
      const p = options
        .loadBitmap(assetId)
        .then(
          (bitmap) =>
            pass.assets.set(assetId, bitmap ? { status: 'ready', bitmap } : { status: 'missing' }),
          () => pass.assets.set(assetId, { status: 'missing' }),
        )
        .finally(() => pass.pending.delete(p));
      pass.pending.add(p);
      return loading;
    },
    assetUrl: () => Promise.resolve(null),
    invalidate() {
      pass.invalidated = true;
    },
  };
  def.render(element, ctx);
  return `<g${attrs({ transform: `translate(${n(el.x)} ${n(el.y)})` })}>${out}</g>`;
}

/** A plugin bitmap as a PNG `data:` URL, or null where the platform cannot encode it. */
function bitmapDataUrl(source: BitmapSource): string | null {
  try {
    const doc = globalThis.document;
    if (!doc) return null;
    const canvas = doc.createElement('canvas');
    canvas.width = Math.max(1, source.width);
    canvas.height = Math.max(1, source.height);
    const c2d = canvas.getContext('2d');
    if (!c2d) return null;
    c2d.drawImage(source as CanvasImageSource, 0, 0);
    const url = canvas.toDataURL('image/png');
    return isSafeImageHref(url) ? url : null;
  } catch {
    return null;
  }
}

/* --------------------------------------------------------------------------- the page */

const PLACEHOLDER_LABEL = {
  unknown: 'is not available',
  newer: 'needs a newer version of the app',
  invalid: "can't be shown",
} as const;

/** Options for `CanvasController.exportPng`. */
export interface PngExportOptions {
  /** Default: the canvas's current page. */
  pageId?: PageId;
  /** World area. Default: the page content plus `padding`. */
  bounds?: Box;
  /** Default 24. */
  padding?: number;
  /** Pixels per world unit. Default 2. */
  pixelRatio?: number;
  /** Default true. */
  background?: boolean;
  /** Wait for images up to this long, ms. Default 5000. */
  timeoutMs?: number;
}

/** Validates an export area: finite, positive, at most 32,768 units a side. */
export function checkExportBounds(bounds: Box): Box {
  if (
    ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) ||
    !(bounds.width > 0 && bounds.height > 0) ||
    bounds.width > MAX_SIDE ||
    bounds.height > MAX_SIDE
  )
    throw new Error(`export bounds must be positive and at most ${MAX_SIDE} units a side`);
  return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
}

/** The world area an export of `pageId` covers by default: its content plus `padding`. */
export function pageContentBounds(engine: EngineCore, pageId: PageId, padding = 24): Box {
  const doc = engine.doc;
  const boxes: Box[] = [];
  for (const el of Object.values(doc.elements)) {
    if (el.pageId !== pageId || el.type === 'group') continue;
    const b = worldBounds(el, engine.geometry, doc.elements);
    if (b) boxes.push(b);
  }
  const u = unionBoxes(boxes);
  if (!u) return { ...EMPTY_PAGE };
  const p = Math.max(0, padding);
  return { x: u.x - p, y: u.y - p, width: u.width + 2 * p, height: u.height + 2 * p };
}

/**
 * Exports one page as a standalone SVG picture (A2-T7): the background (colour and pattern), then
 * every element in page order, with each element's opacity and rotation and translucent groups
 * composited once. Text is written as SVG text with the layout the canvas uses; images are
 * embedded; custom elements are drawn by their plugin's `render`, or as the canvas's labelled
 * placeholder. All text and attribute values are escaped, so content is never parsed as markup.
 * The document is only read.
 */
export async function exportPageSvg(
  engine: EngineCore,
  pageId: PageId,
  options: PageExportOptions,
): Promise<PageSvg> {
  const doc = engine.doc;
  const page = doc.pages[pageId];
  if (!page) throw new Error(`page "${pageId}" does not exist`);
  const bounds = checkExportBounds(
    options.bounds ?? pageContentBounds(engine, pageId, options.padding),
  );

  const elements = pageElementsInOrder(doc.elements, pageId);

  // Images first, in parallel: each is embedded once, however often it is used.
  const images = new Map<ImageElement, Promise<string>>();
  for (const el of elements) if (el.type === 'image') images.set(el, imageSvg(el, options));

  const abort = new AbortController();
  const deadline = Date.now() + (options.timeoutMs ?? 5000);
  const pass: CustomPass = { assets: new Map(), pending: new Set(), invalidated: false };
  const renderCustom = (el: CustomElement): string => {
    const status = engine.customStatus(el);
    const label = (l: string) => placeholderSvg(el, `${el.customType} ${l}`);
    if (status.kind !== 'ready') return label(PLACEHOLDER_LABEL[status.kind]);
    const def = options.plugins?.elementType(el.customType);
    if (!def) return label(PLACEHOLDER_LABEL.unknown);
    try {
      return customSvg(el, def, status.element, pass, options, abort.signal);
    } catch {
      return label('could not be drawn');
    }
  };

  const draw = async (): Promise<string> => {
    let body = '';
    let groupOpen: string | null = null;
    for (const el of elements) {
      if (el.type === 'group') continue;
      // Members of a translucent group are contiguous: composite them in one <g> (CR-A2-5).
      const group = el.groupId ? doc.elements[el.groupId] : undefined;
      const translucent = group?.type === 'group' && group.opacity < 1 ? group : undefined;
      if (groupOpen !== (translucent?.id ?? null)) {
        if (groupOpen) body += '</g>';
        groupOpen = translucent?.id ?? null;
        if (translucent) body += `<g${attrs({ opacity: translucent.opacity })}>`;
      }
      body += await elementSvg(el);
    }
    if (groupOpen) body += '</g>';
    return body;
  };

  const elementSvg = async (el: Element): Promise<string> => {
    let inner: string;
    switch (el.type) {
      case 'stroke':
        inner = strokeSvg(el);
        break;
      case 'shape':
        inner = shapeSvg(el, shapeContours(el), options);
        break;
      case 'line':
        inner = lineSvg(el);
        break;
      case 'text':
        inner = textLayoutSvg(el, options.layoutText(el), el.x, el.y);
        break;
      case 'image':
        inner = (await images.get(el)) ?? '';
        break;
      case 'custom':
        inner = renderCustom(el);
        break;
      default:
        return '';
    }
    if (!inner) return '';
    let transform: string | undefined;
    if (el.rotation !== 0) {
      const box = localBox(el, engine.geometry);
      if (box) {
        const c = boxCenter(box);
        transform = `rotate(${n(el.rotation * RAD_TO_DEG)} ${n(c.x)} ${n(c.y)})`;
      }
    }
    const wrapper = attrs({ transform, opacity: el.opacity < 1 ? el.opacity : undefined });
    return wrapper ? `<g${wrapper}>${inner}</g>` : inner;
  };

  let body = await draw();
  // Plugins that load assets or rasterise asynchronously draw again once that has settled.
  while ((pass.pending.size > 0 || pass.invalidated) && Date.now() < deadline) {
    const waits = [...pass.pending];
    pass.invalidated = false;
    await Promise.race([
      Promise.allSettled(waits).then(() => new Promise((r) => setTimeout(r, 30))),
      new Promise((r) => setTimeout(r, Math.max(0, deadline - Date.now()))),
    ]);
    body = await draw();
  }
  abort.abort();

  let backdrop = '';
  if (options.background !== false) {
    backdrop += `<rect${attrs({ ...bounds, fill: colour(page.background.color) })}/>`;
    const geo = patternGeometry(page.background, bounds, 1);
    const { color, alpha: a } = patternColor(page.background);
    if (geo.lines.length > 0) {
      const d = geo.lines
        .map(([x1, y1, x2, y2]) => `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`)
        .join('');
      backdrop += `<path${attrs({ d, stroke: colour(color), 'stroke-opacity': a, 'stroke-width': geo.weight })}/>`;
    }
    if (geo.dots.length > 0) {
      const r = geo.weight;
      const d = geo.dots
        .map(
          (p) =>
            `M${n(p.x - r)} ${n(p.y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`,
        )
        .join('');
      backdrop += `<path${attrs({ d, fill: colour(color), 'fill-opacity': a })}/>`;
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg"${attrs({
    width: bounds.width,
    height: bounds.height,
    viewBox: `${n(bounds.x)} ${n(bounds.y)} ${n(bounds.width)} ${n(bounds.height)}`,
  })}><title>${xmlEscape(page.title)}</title>${backdrop}${body}</svg>`;
  return { svg, bounds: { ...bounds } };
}
