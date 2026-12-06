/**
 * TEST FIXTURES ONLY. Not exported from the package entry point.
 * Deterministic ids, a fixed text measurer and synthetic pointer events.
 */
import { EngineCore } from '../engine-core';
import type { GeometryContext } from '../geometry/element-geometry';
import type { CanvasPointerEvent, PointerKind } from '../input/pointer';
import type {
  CanvasDocument,
  Element,
  LineElement,
  ShapeElement,
  StrokeElement,
  TextElement,
} from '../model/types';
import { IDENTITY_VIEWPORT, screenToWorld, type Viewport } from '../viewport/viewport';
import { DEFAULT_TOOL_STYLE, type Tool, type ToolContext, type ToolPreview } from '../tools/tool';
import { must } from '../util/must';

export const BOARD_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
export const PAGE_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';

/** The example document from canvas-document-schema.md §7, verbatim. */
export function schemaExampleDocument(): CanvasDocument {
  return {
    schemaVersion: 1,
    boardId: BOARD_ID,
    pageOrder: [PAGE_ID],
    pages: {
      [PAGE_ID]: {
        id: PAGE_ID,
        title: 'Fractions',
        background: {
          color: '#1F3B2D',
          pattern: 'grid',
          patternSpacing: 32,
          patternColor: '#2E5240',
        },
      },
    },
    elements: {
      '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10': {
        id: '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10',
        type: 'stroke',
        pageId: PAGE_ID,
        index: 'a0',
        x: 120,
        y: 80,
        rotation: 0,
        opacity: 1,
        locked: false,
        tool: 'pen',
        points: [0, 0, 0.5, 4.2, 1.1, 0.55, 9.8, 3.0, 0.6],
        color: '#FFFFFF',
        size: 4,
        smoothing: 0.5,
        isComplete: true,
      },
    },
    meta: { createdAt: '2026-11-21T10:00:00Z', updatedAt: '2026-11-21T10:05:00Z' },
  };
}

export function emptyDocument(): CanvasDocument {
  const d = schemaExampleDocument();
  return { ...d, elements: {} };
}

/** Sequential, valid-looking UUID v7 strings: 00000000-0000-7000-8000-000000000001, ... */
/**
 * A valid UUID v7 for a short test name, so tests stay readable while documents satisfy the
 * canonical schema (`z.uuid()`). Names of up to 6 ASCII characters; lexical order is preserved.
 */
export function uid(name: string): string {
  if (name.length > 6) throw new Error(`uid name too long: ${name}`);
  const hex = [...name].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  return `0193a0b2-0000-7000-8000-${hex.padEnd(12, '0')}`;
}

export function sequentialIds(prefix = 0): () => string {
  let n = prefix;
  return () => {
    n++;
    return `00000000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
  };
}

/** Fixed metrics: 10 world units per character at fontSize 20 (scales linearly), 1.25 line height. */
export const testGeometry: GeometryContext = {
  measureText: (el: TextElement) => {
    const lines = el.text.paragraphs.map((p) => p.runs.map((r) => r.text).join(''));
    const longest = Math.max(1, ...lines.map((l) => l.length));
    return {
      width: (longest * el.fontSize) / 2,
      height: Math.max(1, lines.length) * el.fontSize * 1.25,
    };
  },
};

let idx = 0;
const nextIndex = () => `a${(idx++).toString(36).padStart(4, '0')}`;

export function stroke(id: string, overrides: Partial<StrokeElement> = {}): StrokeElement {
  return {
    id,
    type: 'stroke',
    pageId: PAGE_ID,
    index: nextIndex(),
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    tool: 'pen',
    points: [0, 0, 0.5, 100, 0, 0.5],
    color: '#000000',
    size: 4,
    smoothing: 0.5,
    isComplete: true,
    ...overrides,
  };
}

export function rect(id: string, overrides: Partial<ShapeElement> = {}): ShapeElement {
  return {
    id,
    type: 'shape',
    pageId: PAGE_ID,
    index: nextIndex(),
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    rotation: 0,
    opacity: 1,
    locked: false,
    shape: 'rectangle',
    stroke: { color: '#000000', width: 2, dash: 'solid' },
    fill: null,
    ...overrides,
  };
}

export function line(id: string, overrides: Partial<LineElement> = {}): LineElement {
  return {
    id,
    type: 'line',
    pageId: PAGE_ID,
    index: nextIndex(),
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    points: [0, 0, 100, 100],
    curve: 'straight',
    stroke: { color: '#000000', width: 2, dash: 'solid' },
    startArrow: 'none',
    endArrow: 'none',
    ...overrides,
  };
}

export function text(id: string, overrides: Partial<TextElement> = {}): TextElement {
  return {
    id,
    type: 'text',
    pageId: PAGE_ID,
    index: nextIndex(),
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    text: { paragraphs: [{ runs: [{ text: 'hello' }] }] },
    width: null,
    fontFamily: 'sans',
    fontSize: 20,
    color: '#000000',
    align: 'left',
    ...overrides,
  };
}

export function docWith(...elements: Element[]): CanvasDocument {
  const d = emptyDocument();
  return { ...d, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}

export function makeEngine(doc: CanvasDocument = emptyDocument(), now?: () => number): EngineCore {
  return new EngineCore(doc, testGeometry, sequentialIds(), now ? { history: { now } } : {});
}

export interface Harness {
  engine: EngineCore;
  ctx: ToolContext;
  previews: (ToolPreview | null)[];
  textRequests: unknown[];
  viewport: Viewport;
}

export function makeHarness(doc?: CanvasDocument, viewport: Viewport = IDENTITY_VIEWPORT): Harness {
  const engine = makeEngine(doc);
  const previews: (ToolPreview | null)[] = [];
  const textRequests: unknown[] = [];
  const h: Harness = {
    engine,
    previews,
    textRequests,
    viewport,
    ctx: {
      engine,
      pageId: PAGE_ID,
      viewport: () => h.viewport,
      style: DEFAULT_TOOL_STYLE,
      setPreview: (p) => previews.push(p),
      requestTextEdit: (r) => textRequests.push(r),
    },
  };
  return h;
}

let t = 1000;

/** Synthetic pointer event at SCREEN (x, y); world is derived from `vp`. */
export function pe(
  x: number,
  y: number,
  opts: {
    id?: number;
    type?: PointerKind;
    button?: number;
    buttons?: number;
    shift?: boolean;
    alt?: boolean;
    mod?: boolean;
    pressure?: number;
    vp?: Viewport;
    time?: number;
    samples?: { x: number; y: number; pressure?: number }[];
  } = {},
): CanvasPointerEvent {
  const vp = opts.vp ?? IDENTITY_VIEWPORT;
  const time = opts.time ?? (t += 16);
  const mk = (sx: number, sy: number, p: number) => ({
    screen: { x: sx, y: sy },
    world: screenToWorld(vp, { x: sx, y: sy }),
    pressure: p,
    time,
  });
  const own = mk(x, y, opts.pressure ?? 0.5);
  const samples = opts.samples
    ? [...opts.samples.map((s) => mk(s.x, s.y, s.pressure ?? 0.5)), own]
    : [own];
  return {
    ...own,
    pointerId: opts.id ?? 1,
    pointerType: opts.type ?? 'mouse',
    button: opts.button ?? 0,
    buttons: opts.buttons ?? 1,
    shiftKey: opts.shift ?? false,
    altKey: opts.alt ?? false,
    modKey: opts.mod ?? false,
    samples,
  };
}

/** Drag helper: down at a, moves through `path`, up at the last point. */
export function drag(
  tool: Pick<Tool, 'onPointerDown' | 'onPointerMove' | 'onPointerUp'>,
  ctx: ToolContext,
  points: [number, number][],
  opts: Parameters<typeof pe>[2] = {},
): void {
  const [first, ...rest] = points;
  tool.onPointerDown(pe(must(first)[0], must(first)[1], opts), ctx);
  for (const [x, y] of rest) tool.onPointerMove(pe(x, y, opts), ctx);
  const last = must(points[points.length - 1]);
  tool.onPointerUp(pe(last[0], last[1], { ...opts, buttons: 0 }), ctx);
}
