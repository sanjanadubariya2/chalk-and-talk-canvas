/** Test fixtures for the canvas schema (clearly labelled test data, not product data). */
import type { CanvasDocument, CanvasElement } from '../types';

export const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
export const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
export const PAGE_2 = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e03';

let n = 0x10;
/** A fresh v7-style UUID for an element. */
export function id(): string {
  n += 1;
  return `0193a0b2-7c1e-7a10-9a3e-2f6d1c7b${n.toString(16).padStart(4, '0')}`;
}

const base = (type: CanvasElement['type'], index: string) => ({
  id: id(),
  type,
  pageId: PAGE,
  index,
  x: 120,
  y: 80,
  rotation: 0.7853981633974483,
  opacity: 1,
  locked: false,
});

/** One valid element of every type, using the values added in AR-T2. */
export function sampleElements(): CanvasElement[] {
  const label = { paragraphs: [{ runs: [{ text: 'Remember: show your working', bold: true }] }] };
  return [
    {
      ...base('stroke', 'a0'),
      type: 'stroke',
      tool: 'pen',
      points: [0, 0, 0.5, 4.2, 1.1, 0.55],
      color: '#FFFFFF',
      size: 4,
      smoothing: 0.5,
      isComplete: true,
    },
    {
      ...base('shape', 'a1'),
      type: 'shape',
      shape: 'polygon',
      sides: 6,
      width: 100,
      height: 100,
      stroke: { color: '#1F2937', width: 2, dash: 'solid' },
      fill: null,
    },
    {
      ...base('shape', 'a2'),
      type: 'shape',
      shape: 'sticky-note',
      width: 200,
      height: 200,
      cornerRadius: 8,
      stroke: null,
      fill: { color: '#FFE58A' },
      label,
    },
    {
      ...base('shape', 'a3'),
      type: 'shape',
      shape: 'sector',
      sweep: Math.PI / 3,
      width: 120,
      height: 120,
      stroke: null,
      fill: { color: '#93C5FD' },
    },
    {
      ...base('shape', 'a4'),
      type: 'shape',
      shape: 'ring',
      innerRatio: 0.6,
      width: 120,
      height: 120,
      stroke: null,
      fill: { color: '#93C5FD' },
    },
    {
      ...base('line', 'a5'),
      type: 'line',
      points: [0, 0, 189, 0],
      curve: 'straight',
      stroke: { color: '#111827', width: 2, dash: 'solid' },
      startArrow: 'none',
      endArrow: 'arrow',
      measure: { unit: 'cm', decimals: 1 },
    },
    {
      ...base('text', 'a6'),
      type: 'text',
      text: label,
      width: null,
      fontFamily: 'cursive',
      handwritingStyle: 'playwrite-gb-j',
      fontSize: 32,
      color: '#111827',
      align: 'left',
    },
    { ...base('image', 'a7'), type: 'image', assetId: id(), width: 640, height: 480, crop: null },
    {
      ...base('custom', 'a8'),
      type: 'custom',
      customType: 'curriculum/pdf-page',
      customVersion: 1,
      width: 595,
      height: 842,
      data: { assetId: id(), pageNumber: 3 },
    },
  ];
}

export function documentWith(elements: CanvasElement[]): CanvasDocument {
  return {
    schemaVersion: 1,
    boardId: BOARD,
    pages: {
      [PAGE]: {
        id: PAGE,
        title: 'Fractions',
        background: {
          color: '#1F3B2D',
          pattern: 'grid',
          patternSpacing: 32,
          patternColor: '#2E5240',
        },
      },
    },
    pageOrder: [PAGE],
    elements: Object.fromEntries(elements.map((e) => [e.id, e])),
    meta: { createdAt: '2026-11-21T10:00:00Z', updatedAt: '2026-11-21T10:05:00Z' },
  };
}

/** What the backend writes for a new board (BoardService.initialDocument, CR-A3-5). */
export const BACKEND_INITIAL_DOCUMENT = {
  schemaVersion: 1,
  boardId: BOARD,
  pages: { [PAGE]: { id: PAGE, title: '', background: { color: '#FFFFFF', pattern: 'none' } } },
  pageOrder: [PAGE],
  elements: {},
  meta: { createdAt: '2026-12-06T07:28:43.123456Z', updatedAt: '2026-12-06T07:28:43.123456Z' },
};
