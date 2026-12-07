// Performance harness scenes and statistics (docs/modules/canvas-engine/performance.md).
// Bench-only: the browser bench page (`bench/`) and this module's tests import it. Nothing in the
// product imports it and it is not exported from the package entry points.
import { generateNKeysBetween } from 'fractional-indexing';
import { createUuidV7Generator } from '../model/ids';
import type {
  CanvasDocument,
  Element,
  LineElement,
  ShapeElement,
  StrokeElement,
  TextElement,
} from '../model/types';

/** A benchmark document and the world area its content covers. */
export interface PerfScene {
  name: PerfSceneName;
  doc: CanvasDocument;
  pageId: string;
  world: { width: number; height: number };
}

export type PerfSceneName = 'elements10k' | 'handwriting2k';

/** Deterministic PRNG (mulberry32), so every run builds the same document. */
export function seededRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const INK = ['#1E1E1E', '#C0392B', '#2563EB', '#16A34A', '#9333EA', '#EA580C'] as const;
const FILLS = ['#FDE68A', '#BFDBFE', '#BBF7D0', '#FECACA'] as const;
const pick = <T>(xs: readonly T[], i: number): T => xs[i % xs.length] as T;

function deterministicIds(seed: number) {
  const r = seededRandom(seed);
  let clock = Date.UTC(2026, 0, 1);
  return createUuidV7Generator({
    now: () => clock++,
    random: (bytes) => {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(r() * 256);
      return bytes;
    },
  });
}

function documentOf(
  newId: () => string,
  pageId: string,
  build: (keys: string[]) => Element[],
  count: number,
): CanvasDocument {
  const keys = generateNKeysBetween(null, null, count);
  const elements = build(keys);
  const at = '2026-01-01T00:00:00.000Z';
  return {
    schemaVersion: 1,
    boardId: newId(),
    pages: {
      [pageId]: { id: pageId, title: '', background: { color: '#FFFFFF', pattern: 'none' } },
    },
    pageOrder: [pageId],
    elements: Object.fromEntries(elements.map((e) => [e.id, e])),
    meta: { createdAt: at, updatedAt: at },
  };
}

/**
 * 10,000 mixed elements on one page (`LIMITS.maxElementsPerPage`): a 100 × 100 grid of 60 × 40
 * cells holding rectangles, ellipses and triangles (some filled), straight lines, short pen
 * strokes and short text labels. The world is 6,000 × 4,000.
 */
export function elementsScene(count = 10_000): PerfScene {
  const newId = deterministicIds(11);
  const pageId = newId();
  const r = seededRandom(11);
  const cols = 100;
  const cell = { w: 60, h: 40 };
  const doc = documentOf(
    newId,
    pageId,
    (keys) =>
      keys.map((index, i): Element => {
        const x = (i % cols) * cell.w + 6;
        const y = Math.floor(i / cols) * cell.h + 6;
        const base = { id: newId(), pageId, index, rotation: 0, opacity: 1, locked: false };
        const stroke = { color: pick(INK, i), width: 2, dash: 'solid' as const };
        const kind = i % 10;
        if (kind < 4) {
          const shape: ShapeElement = {
            ...base,
            type: 'shape',
            shape:
              kind === 0
                ? 'rectangle'
                : kind === 1
                  ? 'ellipse'
                  : kind === 2
                    ? 'triangle'
                    : 'rectangle',
            x,
            y,
            width: 44,
            height: 28,
            stroke,
            fill: kind % 2 === 0 ? { color: pick(FILLS, i) } : null,
          };
          return shape;
        }
        if (kind < 6) {
          const line: LineElement = {
            ...base,
            type: 'line',
            x,
            y,
            points: [0, 0, round2(20 + r() * 24), round2(r() * 28)],
            curve: 'straight',
            stroke,
            startArrow: 'none',
            endArrow: 'none',
          };
          return line;
        }
        if (kind < 9) {
          const points: number[] = [];
          let px = 0;
          let py = 14;
          const n = 10 + Math.floor(r() * 14);
          for (let j = 0; j < n; j++) {
            px += 2 + r() * 2;
            py = Math.min(28, Math.max(0, py + (r() - 0.5) * 8));
            points.push(round2(px), round2(py), round2(0.3 + r() * 0.6));
          }
          const s: StrokeElement = {
            ...base,
            type: 'stroke',
            x,
            y,
            tool: 'pen',
            points,
            color: pick(INK, i),
            size: 3,
            smoothing: 0.5,
            isComplete: true,
          };
          return s;
        }
        const text: TextElement = {
          ...base,
          type: 'text',
          x,
          y,
          width: null,
          fontFamily: 'sans',
          fontSize: 12,
          color: '#1E1E1E',
          align: 'left',
          text: { paragraphs: [{ runs: [{ text: `Item ${String(i)}` }] }] },
        };
        return text;
      }),
    count,
  );
  return {
    name: 'elements10k',
    doc,
    pageId,
    world: { width: cols * cell.w, height: Math.ceil(count / cols) * cell.h },
  };
}

/**
 * A handwritten page: 2,000 pen strokes laid out as lines of "words" on a 2,400 × 3,200 page.
 * Each stroke is a letter-sized random walk of 16 to 40 pressure samples, pen size 2.5 to 4,
 * mostly dark ink, like a teacher's worked notes.
 */
export function handwritingScene(strokes = 2_000): PerfScene {
  const newId = deterministicIds(23);
  const pageId = newId();
  const r = seededRandom(23);
  const page = { width: 2_400, height: 3_200 };
  const margin = 80;
  const lineHeight = 64;
  let cx = margin;
  let cy = margin;
  const doc = documentOf(
    newId,
    pageId,
    (keys) =>
      keys.map((index, i): StrokeElement => {
        const letterWidth = 14 + r() * 14;
        if (cx + letterWidth > page.width - margin) {
          cx = margin;
          cy += lineHeight;
        }
        const points: number[] = [];
        let px = 0;
        let py = 20 + r() * 10;
        let angle = r() * Math.PI * 2;
        const n = 16 + Math.floor(r() * 25);
        for (let j = 0; j < n; j++) {
          angle += (r() - 0.5) * 1.6;
          px = Math.min(letterWidth, Math.max(0, px + Math.cos(angle) * 2.5));
          py = Math.min(40, Math.max(0, py + Math.sin(angle) * 2.5));
          points.push(round2(px), round2(py), round2(0.35 + r() * 0.5));
        }
        const s: StrokeElement = {
          id: newId(),
          pageId,
          index,
          rotation: 0,
          opacity: 1,
          locked: false,
          type: 'stroke',
          x: round2(cx),
          y: round2(cy),
          tool: 'pen',
          points,
          color: i % 23 === 0 ? '#C0392B' : '#1E1E1E',
          size: round2(2.5 + r() * 1.5),
          smoothing: 0.5,
          isComplete: true,
        };
        // A word gap after every 3 to 7 letters.
        cx += letterWidth + (r() < 0.22 ? 26 : 4);
        return s;
      }),
    strokes,
  );
  return { name: 'handwriting2k', doc, pageId, world: page };
}

export function perfScene(name: PerfSceneName): PerfScene {
  return name === 'elements10k' ? elementsScene() : handwritingScene();
}

/** Camera at time `t` (s): the centre orbits the content while zoom swings 0.25 to 2 (log). */
export function cameraAt(
  t: number,
  view: { width: number; height: number },
  world: { width: number; height: number },
): { x: number; y: number; zoom: number } {
  const lo = Math.log(0.25);
  const hi = Math.log(2);
  const zoom = Math.exp(lo + ((Math.sin(t * 0.9) + 1) / 2) * (hi - lo));
  const cx = world.width / 2 + Math.cos(t * 0.5) * world.width * 0.3;
  const cy = world.height / 2 + Math.sin(t * 0.7) * world.height * 0.3;
  return { x: cx - view.width / 2 / zoom, y: cy - view.height / 2 / zoom, zoom };
}

export interface Summary {
  n: number;
  avg: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

/** Nearest-rank percentiles, rounded to 0.01. An empty sample gives all zeros. */
export function summarise(samples: readonly number[]): Summary {
  if (samples.length === 0) return { n: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const s = [...samples].sort((a, b) => a - b);
  const at = (p: number) => s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] ?? 0;
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    n: s.length,
    avg: round2(sum / s.length),
    p50: round2(at(50)),
    p95: round2(at(95)),
    p99: round2(at(99)),
    max: round2(s[s.length - 1] ?? 0),
  };
}

/** A budget: the value at `path` (dot-separated) in a scenario's result must be at most `max`. */
export interface Budget {
  scenario: PerfSceneName;
  path: string;
  max: number;
  /** Frame times depend on a real GPU and display: checked only in headed runs. */
  headedOnly?: boolean;
  note?: string;
}

export interface BudgetCheck extends Budget {
  value: number | null;
  ok: boolean;
}

/** Checks results against budgets. A missing or non-numeric value fails. */
export function checkBudgets(
  results: Readonly<Partial<Record<PerfSceneName, unknown>>>,
  budgets: readonly Budget[],
): BudgetCheck[] {
  return budgets.map((b) => {
    let v: unknown = results[b.scenario];
    for (const key of b.path.split('.')) {
      v = typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[key] : undefined;
    }
    const value = typeof v === 'number' && Number.isFinite(v) ? v : null;
    return { ...b, value, ok: value !== null && value <= b.max };
  });
}
