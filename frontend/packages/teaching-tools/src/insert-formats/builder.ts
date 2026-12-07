/**
 * Shared plumbing for the insert-format builders (A4-T10).
 *
 * A builder lays out ordinary schema elements (shapes, lines, text, one group) and returns them
 * as `insert` operations, the shape `engine.applyOperations` takes (plugin-api.md §7). It adds no
 * element types. Builders are pure: no engine, no DOM, no randomness (ids come from `newId`).
 * Layout specification: docs/modules/teaching-tools/insert-formats.md.
 */
import { indexBetween, plainTextToRichText } from '@cat/canvas-engine';
import {
  LIMITS,
  type Element,
  type GroupElement,
  type LineElement,
  type RichText,
  type ShapeElement,
  type ShapeKind,
  type TextElement,
  type Vec2,
} from '@cat/contracts';
import { err, ok, type Result } from '../shared/result';

/**
 * One `insert` operation. Structurally the insert case of the engine's `ElementOperation`
 * (plugin-api.md §7), which is not exported yet; the engine's type accepts it unchanged.
 */
export interface InsertOperation {
  readonly op: 'insert';
  readonly element: Element;
}

export interface FormatPlacement {
  readonly pageId: string;
  /** Top-left corner of the inserted format, in world units. */
  readonly origin: Vec2;
  /** Element id generator, such as `engine.newId`. */
  readonly newId: () => string;
  /**
   * Index of the page's current top element, so the batch can also go through `insertElements`.
   * `applyOperations` re-keys inserts above the top element anyway. Default `null`.
   */
  readonly above?: string | null;
}

export interface FormatStyle {
  /** `#RRGGBB` for outlines and connectors. */
  readonly stroke: string;
  readonly strokeWidth: number;
  /** `#RRGGBB` fill of boxes, or null for none. */
  readonly fill: string | null;
  /** `#RRGGBB` fill of header cells and central nodes. */
  readonly accent: string;
  readonly text: string;
  /** Font size of labels, world units (8..400). */
  readonly fontSize: number;
}

export const DEFAULT_FORMAT_STYLE: FormatStyle = {
  stroke: '#1E1E1E',
  strokeWidth: 2,
  fill: '#FFFFFF',
  accent: '#E3ECFA',
  text: '#1E1E1E',
  fontSize: 18,
};

export type FormatErrorKind = 'invalid' | 'too-large';

export interface FormatError {
  readonly kind: FormatErrorKind;
  readonly message: string;
}

export interface FormatResult {
  /** The group first, then its members in paint order. One `applyOperations` batch. */
  readonly operations: readonly InsertOperation[];
  /** Id of the group that holds every inserted element. */
  readonly groupId: string;
  /** World-space box of the inserted format. */
  readonly bounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export type FormatBuildResult = Result<FormatResult, FormatError>;

/** Longest label a builder accepts, in characters. */
export const MAX_LABEL_LENGTH = 500;
/** Most elements one format may insert: well under the per-page limit, so a page keeps room. */
export const MAX_FORMAT_ELEMENTS = Math.min(2_000, LIMITS.maxElementsPerPage);

export class FormatInputError extends Error {
  constructor(
    readonly kind: FormatErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/** Throws a `FormatInputError`; `build` turns it into an error result. */
export function reject(kind: FormatErrorKind, message: string): never {
  throw new FormatInputError(kind, message);
}

export function checkLabel(label: unknown, what: string): string {
  if (typeof label !== 'string') reject('invalid', `${what} must be text`);
  if (label.length > MAX_LABEL_LENGTH)
    reject('invalid', `${what} is longer than ${MAX_LABEL_LENGTH} characters`);
  return label;
}

export function checkCount(n: number, min: number, max: number, what: string): void {
  if (!Number.isInteger(n) || n < min) reject('invalid', `${what}: at least ${min}`);
  if (n > max) reject('too-large', `${what}: at most ${max}`);
}

export function checkSize(v: number | undefined, fallback: number, what: string): number {
  const value = v ?? fallback;
  if (!Number.isFinite(value) || value < 8 || value > 2_000)
    reject('invalid', `${what} must be between 8 and 2000`);
  return value;
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

function checkStyle(style: FormatStyle): FormatStyle {
  for (const colour of [
    style.stroke,
    style.accent,
    style.text,
    ...(style.fill ? [style.fill] : []),
  ])
    if (!HEX.test(colour)) reject('invalid', `colour ${JSON.stringify(colour)} is not #RRGGBB`);
  if (!(style.strokeWidth > 0 && style.strokeWidth <= 50))
    reject('invalid', 'stroke width must be in (0, 50]');
  if (!(style.fontSize >= LIMITS.minFontSize && style.fontSize <= LIMITS.maxFontSize))
    reject('invalid', `font size must be ${LIMITS.minFontSize}..${LIMITS.maxFontSize}`);
  return style;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const centreOf = (b: Box): Vec2 => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Where the ray from the centre of `b` towards `towards` leaves the box (or ellipse). */
export function edgePoint(b: Box, towards: Vec2, ellipse = false): Vec2 {
  const c = centreOf(b);
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const a = b.width / 2;
  const h = b.height / 2;
  const t = ellipse
    ? 1 / Math.hypot(dx / a, dy / h)
    : Math.min(dx === 0 ? Infinity : a / Math.abs(dx), dy === 0 ? Infinity : h / Math.abs(dy));
  return { x: c.x + dx * t, y: c.y + dy * t };
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

type Draft = Omit<Element, 'id' | 'pageId' | 'index' | 'groupId'> & {
  readonly type: Element['type'];
};

/**
 * Collects elements in local coordinates (relative to the format's own top-left), then places,
 * groups and keys them in `build`.
 */
export class FormatBuilder {
  private readonly drafts: Draft[] = [];
  readonly style: FormatStyle;

  constructor(style: Partial<FormatStyle> = {}) {
    this.style = checkStyle({ ...DEFAULT_FORMAT_STYLE, ...style });
  }

  label(text: string, bold = false): RichText {
    const rich = plainTextToRichText(text);
    if (!bold) return rich;
    return {
      paragraphs: rich.paragraphs.map((p) => ({ runs: p.runs.map((r) => ({ ...r, bold: true })) })),
    };
  }

  shape(
    shape: ShapeKind,
    box: Box,
    options: { label?: string; bold?: boolean; fill?: string | null; opacity?: number } = {},
  ): Box {
    const fill = options.fill === undefined ? this.style.fill : options.fill;
    const draft: Omit<ShapeElement, 'id' | 'pageId' | 'index'> = {
      type: 'shape',
      shape,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      rotation: 0,
      opacity: options.opacity ?? 1,
      locked: false,
      stroke: { color: this.style.stroke, width: this.style.strokeWidth, dash: 'solid' },
      fill: fill === null ? null : { color: fill },
      ...(options.label !== undefined && options.label.length > 0
        ? { label: this.label(options.label, options.bold) }
        : {}),
    };
    this.drafts.push(draft as Draft);
    return box;
  }

  line(
    points: readonly Vec2[],
    options: { arrow?: boolean; dash?: 'solid' | 'dashed' } = {},
  ): void {
    const [first] = points;
    if (!first || points.length < 2) return;
    const draft: Omit<LineElement, 'id' | 'pageId' | 'index'> = {
      type: 'line',
      x: first.x,
      y: first.y,
      rotation: 0,
      opacity: 1,
      locked: false,
      points: points.flatMap((p) => [r2(p.x - first.x), r2(p.y - first.y)]),
      curve: 'straight',
      stroke: {
        color: this.style.stroke,
        width: this.style.strokeWidth,
        dash: options.dash ?? 'solid',
      },
      startArrow: 'none',
      endArrow: options.arrow ? 'arrow' : 'none',
    };
    this.drafts.push(draft as Draft);
  }

  text(
    value: string,
    at: Vec2,
    width: number,
    options: { bold?: boolean; align?: 'left' | 'center' | 'right'; fontSize?: number } = {},
  ): void {
    const draft: Omit<TextElement, 'id' | 'pageId' | 'index'> = {
      type: 'text',
      x: at.x,
      y: at.y,
      rotation: 0,
      opacity: 1,
      locked: false,
      text: this.label(value, options.bold),
      width,
      fontFamily: 'sans',
      fontSize: options.fontSize ?? this.style.fontSize,
      color: this.style.text,
      align: options.align ?? 'center',
    };
    this.drafts.push(draft as Draft);
  }

  /** Places the drafts at `placement.origin`, wraps them in one group and keys them in order. */
  build(placement: FormatPlacement): FormatResult {
    if (this.drafts.length === 0) reject('invalid', 'nothing to insert');
    if (this.drafts.length + 1 > MAX_FORMAT_ELEMENTS)
      reject('too-large', `a format may insert at most ${MAX_FORMAT_ELEMENTS} elements`);
    const { origin } = placement;
    if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y))
      reject('invalid', 'origin must be finite');

    const extents = this.drafts.flatMap((d) => {
      if (d.type === 'line') {
        const pts = (d as LineElement).points;
        const out: Vec2[] = [];
        for (let i = 0; i + 1 < pts.length; i += 2)
          out.push({ x: d.x + (pts[i] ?? 0), y: d.y + (pts[i + 1] ?? 0) });
        return out;
      }
      const w = (d as ShapeElement).width;
      const h =
        d.type === 'text'
          ? (d as TextElement).fontSize * 1.4 * (d as TextElement).text.paragraphs.length
          : (d as ShapeElement).height;
      return [
        { x: d.x, y: d.y },
        { x: d.x + (typeof w === 'number' ? w : 0), y: d.y + h },
      ];
    });
    const minX = Math.min(...extents.map((p) => p.x));
    const minY = Math.min(...extents.map((p) => p.y));
    const maxX = Math.max(...extents.map((p) => p.x));
    const maxY = Math.max(...extents.map((p) => p.y));
    const dx = origin.x - minX;
    const dy = origin.y - minY;

    let previous = placement.above ?? null;
    const nextIndex = (): string => {
      previous = indexBetween(previous, null);
      return previous;
    };
    const groupId = placement.newId();
    const group: GroupElement = {
      id: groupId,
      type: 'group',
      pageId: placement.pageId,
      index: nextIndex(),
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
    };
    const members = this.drafts.map(
      (d) =>
        ({
          ...d,
          id: placement.newId(),
          pageId: placement.pageId,
          index: nextIndex(),
          groupId,
          x: r2(d.x + dx),
          y: r2(d.y + dy),
        }) as Element,
    );
    const operations: InsertOperation[] = [group, ...members].map((element) => ({
      op: 'insert',
      element,
    }));
    if (JSON.stringify(operations).length > LIMITS.maxDocumentBytes / 4)
      reject('too-large', 'the format is too large for one document');
    return {
      operations,
      groupId,
      bounds: { x: origin.x, y: origin.y, width: maxX - minX, height: maxY - minY },
    };
  }
}

/** Runs a layout and turns input errors into a typed error result. Never throws. */
export function buildFormat(run: () => FormatResult): FormatBuildResult {
  try {
    return ok(run());
  } catch (e) {
    if (e instanceof FormatInputError) return err({ kind: e.kind, message: e.message });
    return err({ kind: 'invalid', message: e instanceof Error ? e.message : String(e) });
  }
}
