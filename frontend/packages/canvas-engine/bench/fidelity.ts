// Rendering-fidelity scene for the performance harness (performance.md §3): every element type,
// dashed and dotted strokes, a translucent highlighter over ink, a translucent group, a plugin
// element drawn through RenderContext, and 300 overlapping rectangles so paint order crosses a
// 256-element render-group chunk boundary. Screenshots of it are compared before and after a
// renderer change (`bench -- --scenario fidelity --label <name>`, then `--compare a,b`).
import { generateNKeysBetween } from 'fractional-indexing';
import type { CanvasDocument, Element } from '../src/index';
import type { CustomElementDefinition } from '../src/view/index';
import { seededRandom } from '../src/perf/scenes';

const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';

/** Deterministic UUIDv7-shaped ids, so the document is identical on every run. */
function ids(): () => string {
  let n = 0x100;
  return () => `0193a0b2-7c1e-7a10-9a3e-${(n++).toString(16).padStart(12, '0')}`;
}

/** A plugin element drawn with every RenderContext primitive (plugin-api.md §6). */
export const FIDELITY_PLUGIN: CustomElementDefinition = {
  customType: 'bench/dial',
  version: 1,
  dataSchema: { safeParse: (data: unknown) => ({ success: true as const, data }) },
  render(el, ctx) {
    const w = el.width;
    const h = el.height;
    ctx.rect(
      { x: 0, y: 0, width: w, height: h },
      {
        fill: { color: '#E0F2FE' },
        stroke: { color: '#0369A1', width: 3, dash: 'dashed' },
        radius: 12,
      },
    );
    ctx.ellipse(
      { x: w / 2, y: h / 2 },
      { x: w / 3, y: h / 3 },
      {
        stroke: { color: '#7C3AED', width: 2, dash: [6, 4] },
        fill: { color: '#7C3AED', alpha: 0.2 },
      },
    );
    ctx.path(
      [
        Array.from({ length: 60 }, (_, i) => ({
          x: (i / 59) * w,
          y: h / 2 + Math.sin(i / 4) * (h / 4),
        })),
      ],
      { stroke: { color: '#DC2626', width: 4, cap: 'round' } },
    );
    ctx.text(
      'Dial 3/4',
      { x: w / 2, y: 18 },
      {
        fontFamily: 'sans',
        fontSize: 16,
        color: '#111827',
        align: 'center',
        bold: true,
        italic: true,
      },
    );
  },
};

export interface FidelityView {
  label: string;
  viewport: { x: number; y: number; zoom: number };
  /** Screen point to hover (select tool hover highlight), in CSS px of the canvas. */
  hover: { x: number; y: number };
}

export const FIDELITY_SIZE = { width: 1280, height: 720 };

export function fidelityScene(): {
  doc: CanvasDocument;
  pageId: string;
  selected: string;
  views: FidelityView[];
} {
  const newId = ids();
  const r = seededRandom(5);
  const els: Element[] = [];
  const keys = generateNKeysBetween(null, null, 360);
  let k = 0;
  const base = () => ({
    id: newId(),
    pageId: PAGE,
    index: keys[k++] as string,
    rotation: 0,
    opacity: 1,
    locked: false,
  });
  const ink = { color: '#1E1E1E', width: 3, dash: 'solid' as const };

  // 300 overlapping rectangles in paint order: elements 0–255 are chunk 1, 256–299 chunk 2.
  for (let i = 0; i < 300; i++) {
    els.push({
      ...base(),
      type: 'shape',
      shape: 'rectangle',
      x: 20 + (i % 30) * 9,
      y: 20 + Math.floor(i / 30) * 14 + (i % 30),
      width: 40,
      height: 28,
      stroke: { color: '#1E1E1E', width: 1, dash: 'solid' },
      fill: { color: ['#FDE68A', '#93C5FD', '#FCA5A5', '#86EFAC'][i % 4] as string },
    });
  }
  const star = { ...base(), rotation: Math.PI / 12 };
  els.push(
    {
      ...base(),
      type: 'shape',
      shape: 'rectangle',
      x: 400,
      y: 40,
      width: 160,
      height: 100,
      stroke: ink,
      fill: { color: '#FDE68A' },
      label: { paragraphs: [{ runs: [{ text: 'Label' }] }] },
    },
    {
      ...base(),
      type: 'shape',
      shape: 'ellipse',
      x: 600,
      y: 40,
      width: 160,
      height: 100,
      stroke: { ...ink, dash: 'dashed' },
      fill: { color: '#BFDBFE' },
    },
    {
      ...star,
      type: 'shape',
      shape: 'star',
      x: 800,
      y: 30,
      width: 120,
      height: 120,
      stroke: ink,
      fill: { color: '#93C5FD' },
    },
    {
      ...base(),
      type: 'shape',
      shape: 'polygon',
      sides: 6,
      x: 960,
      y: 40,
      width: 120,
      height: 110,
      stroke: { ...ink, dash: 'dotted' },
      fill: null,
    },
    {
      ...base(),
      type: 'shape',
      shape: 'triangle',
      x: 1110,
      y: 40,
      width: 120,
      height: 100,
      stroke: { color: '#B91C1C', width: 6, dash: 'dashed' },
      fill: { color: '#FCA5A5' },
    },
    {
      ...base(),
      type: 'line',
      x: 400,
      y: 200,
      points: [0, 0, 300, 60],
      curve: 'straight',
      stroke: { color: '#2563EB', width: 4, dash: 'solid' },
      startArrow: 'dot',
      endArrow: 'arrow',
    },
    {
      ...base(),
      type: 'line',
      x: 740,
      y: 200,
      points: [0, 60, 120, 0, 240, 60],
      curve: 'smooth',
      stroke: { color: '#16A34A', width: 3, dash: 'dashed' },
      startArrow: 'none',
      endArrow: 'triangle',
    },
    {
      ...base(),
      type: 'line',
      x: 1020,
      y: 230,
      points: [0, 0, 189, 0],
      curve: 'straight',
      stroke: { color: '#9333EA', width: 2, dash: 'dotted' },
      startArrow: 'none',
      endArrow: 'none',
      measure: { unit: 'cm' },
    },
    {
      ...base(),
      type: 'text',
      x: 400,
      y: 300,
      width: null,
      fontFamily: 'sans',
      fontSize: 28,
      color: '#111827',
      align: 'left',
      text: {
        paragraphs: [
          {
            runs: [
              { text: 'Rich ' },
              { text: 'bold ', bold: true },
              { text: 'italic ', italic: true },
              { text: 'underline', underline: true },
            ],
          },
        ],
      },
    },
    {
      ...base(),
      type: 'image',
      x: 400,
      y: 380,
      width: 200,
      height: 120,
      assetId: newId(),
      crop: null,
    },
    {
      ...base(),
      type: 'custom',
      x: 640,
      y: 380,
      width: 240,
      height: 140,
      customType: 'bench/dial',
      customVersion: 1,
      data: {},
    },
  );
  // A long pen stroke (well over 400 vertex attributes) with a translucent highlighter across it
  // and across a shape: the highlighter's alpha must composite once over both.
  const pen: number[] = [];
  let px = 0;
  for (let i = 0; i < 220; i++) {
    px += 2.2;
    const py = Math.sin(i / 9) * 40 + (r() - 0.5) * 2;
    pen.push(
      Math.round(px * 100) / 100,
      Math.round(py * 100) / 100,
      0.3 + 0.6 * Math.abs(Math.sin(i / 17)),
    );
  }
  els.push(
    {
      ...base(),
      type: 'stroke',
      x: 920,
      y: 450,
      tool: 'pen',
      points: pen,
      color: '#C0392B',
      size: 8,
      smoothing: 0.5,
      isComplete: true,
    },
    {
      ...base(),
      type: 'shape',
      shape: 'rectangle',
      x: 980,
      y: 560,
      width: 120,
      height: 60,
      stroke: ink,
      fill: { color: '#1D4ED8' },
    },
    {
      ...base(),
      type: 'stroke',
      x: 900,
      y: 470,
      tool: 'highlighter',
      points: [0, 0, 0.5, 160, 40, 0.5, 340, 120, 0.5],
      color: '#FFD400',
      size: 28,
      smoothing: 0.5,
      isComplete: true,
      opacity: 0.4,
    },
  );
  // Group opacity: two overlapping members composited once at 0.5.
  const group = { ...base(), type: 'group' as const, x: 0, y: 0, opacity: 0.5 };
  els.push(
    {
      ...base(),
      type: 'shape',
      shape: 'rectangle',
      x: 40,
      y: 520,
      width: 140,
      height: 90,
      stroke: ink,
      fill: { color: '#DC2626' },
      groupId: group.id,
    },
    {
      ...base(),
      type: 'shape',
      shape: 'rectangle',
      x: 110,
      y: 570,
      width: 140,
      height: 90,
      stroke: ink,
      fill: { color: '#2563EB' },
      groupId: group.id,
    },
    group,
  );
  // Shape labels on fills (AI contract §7.3 rule 6, #121): dark, mid and light fills either side of
  // the #FFFFFF / #1A1A1A crossover, and no fill. Far below the other views (outside zoom0.6).
  const fills = ['#1E3A8A', '#2563EB', '#767676', '#808080', '#A0A0A0', '#FDE68A', null];
  fills.forEach((fill, i) => {
    els.push({
      ...base(),
      type: 'shape',
      shape: 'rectangle',
      x: 30 + i * 175,
      y: 1420,
      width: 160,
      height: 100,
      stroke: ink,
      fill: fill === null ? null : { color: fill },
      label: { paragraphs: [{ runs: [{ text: fill ?? 'no fill', bold: true }] }] },
    });
  });
  const at = '2026-01-01T00:00:00.000Z';
  return {
    doc: {
      schemaVersion: 1,
      boardId: BOARD,
      pages: {
        [PAGE]: {
          id: PAGE,
          title: '',
          background: { color: '#FFFFFF', pattern: 'grid', patternSpacing: 40 },
        },
      },
      pageOrder: [PAGE],
      elements: Object.fromEntries(els.map((e) => [e.id, e])),
      meta: { createdAt: at, updatedAt: at },
    },
    pageId: PAGE,
    selected: star.id,
    views: [
      { label: 'zoom1', viewport: { x: 0, y: 0, zoom: 1 }, hover: { x: 1020, y: 95 } },
      { label: 'zoom2.5-ink', viewport: { x: 880, y: 420, zoom: 2.5 }, hover: { x: 640, y: 500 } },
      { label: 'zoom0.6', viewport: { x: -100, y: -60, zoom: 0.6 }, hover: { x: 140, y: 60 } },
      { label: 'zoom4-chunks', viewport: { x: 150, y: 100, zoom: 4 }, hover: { x: 10, y: 10 } },
      { label: 'labels', viewport: { x: 0, y: 1360, zoom: 1 }, hover: { x: 10, y: 10 } },
    ],
  };
}
