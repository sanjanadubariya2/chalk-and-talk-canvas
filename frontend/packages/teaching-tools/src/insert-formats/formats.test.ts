import {
  createDocument,
  EngineCore,
  indicesOnTop,
  pageElementsInOrder,
  type ElementOperation,
} from '@cat/canvas-engine';
import { ElementSchema, LIMITS, parseCanvasDocument, type Element } from '@cat/contracts';
import { describe, expect, it } from 'vitest';
import {
  MAX_LABEL_LENGTH,
  buildCycle,
  buildMindMap,
  buildProcessFlow,
  buildTChart,
  buildTable,
  buildTimeline,
  buildTree,
  buildVenn,
  type FormatBuildResult,
  type FormatPlacement,
  type InsertOperation,
  type TreeNode,
} from '../index';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';

function ids() {
  let n = 0;
  return () => `0193a0b2-7c1e-7a10-9a3e-${(0x2f6d1c7b9f00 + n++).toString(16)}`;
}

const placement = (over: Partial<FormatPlacement> = {}): FormatPlacement => ({
  pageId: PAGE,
  origin: { x: 100, y: 50 },
  newId: ids(),
  ...over,
});

function ops(result: FormatBuildResult): readonly InsertOperation[] {
  if (!result.ok) throw new Error(`${result.error.kind}: ${result.error.message}`);
  return result.value.operations;
}

const tree = (depth: number, breadth: number): TreeNode => ({
  label: `d${depth}`,
  children: depth > 1 ? Array.from({ length: breadth }, () => tree(depth - 1, breadth)) : [],
});

/** One valid example of every format. */
const EXAMPLES: [string, (p: FormatPlacement) => FormatBuildResult][] = [
  [
    'table',
    (p) =>
      buildTable(
        {
          rows: [
            ['Name', 'Age'],
            ['Ada', '36'],
            ['Alan', '41', 'extra'],
          ],
        },
        p,
      ),
  ],
  [
    'mind map',
    (p) =>
      buildMindMap(
        {
          centre: 'Plants',
          branches: [
            { label: 'Roots', children: ['Water', 'Anchor'] },
            { label: 'Leaves', children: ['Photosynthesis'] },
            { label: 'Flowers' },
          ],
        },
        p,
      ),
  ],
  ['tree', (p) => buildTree({ root: tree(3, 3) }, p)],
  [
    'timeline',
    (p) =>
      buildTimeline(
        {
          events: [
            { when: '1066', label: 'Battle of Hastings' },
            { when: '1215', label: 'Magna Carta' },
            { when: '1485', label: 'Bosworth' },
          ],
        },
        p,
      ),
  ],
  ['T-chart', (p) => buildTChart({ left: 'Pros', right: 'Cons' }, p)],
  ['Venn (2)', (p) => buildVenn({ sets: ['Mammals', 'Swimmers'], title: 'Animals' }, p)],
  ['Venn (3)', (p) => buildVenn({ sets: ['A', 'B', 'C'] }, p)],
  ['process flow', (p) => buildProcessFlow({ steps: ['Plan', 'Do', 'Check', 'Act', 'Repeat'] }, p)],
  [
    'cycle',
    (p) => buildCycle({ steps: ['Evaporation', 'Condensation', 'Precipitation', 'Collection'] }, p),
  ],
];

describe.each(EXAMPLES)('%s', (_, build) => {
  it('produces only ordinary, schema-valid insert operations in one group', () => {
    const operations = ops(build(placement()));
    expect(operations.length).toBeGreaterThan(1);
    const [group, ...members] = operations.map((o) => o.element);
    expect(operations.every((o) => o.op === 'insert')).toBe(true);
    expect(group?.type).toBe('group');
    for (const el of members) {
      expect(['shape', 'line', 'text']).toContain(el.type);
      expect(el.groupId).toBe(group?.id);
      expect(el.pageId).toBe(PAGE);
    }
    for (const el of operations.map((o) => o.element)) {
      const parsed = ElementSchema.safeParse(el);
      expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    }
    const allIds = operations.map((o) => o.element.id);
    expect(new Set(allIds).size).toBe(allIds.length);
    const indices = operations.map((o) => o.element.index);
    expect([...indices].sort()).toEqual(indices); // ascending: group just below its members
  });

  it('is placed at the origin', () => {
    const result = build(placement({ origin: { x: 1000, y: -400 } }));
    if (!result.ok) throw new Error('failed');
    const members = result.value.operations.slice(1).map((o) => o.element);
    expect(Math.min(...members.map((e) => e.x))).toBeCloseTo(1000, 1);
    expect(Math.min(...members.map((e) => e.y))).toBeCloseTo(-400, 1);
    expect(result.value.bounds).toMatchObject({ x: 1000, y: -400 });
    expect(result.value.bounds.width).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    expect(build(placement())).toEqual(build(placement()));
  });

  it('inserts as one undo step into a valid document, above the existing elements', () => {
    const newId = ids();
    const doc = createDocument({
      boardId: BOARD,
      firstPageId: PAGE,
      now: '2026-12-06T00:00:00.000Z',
    });
    const engine = new EngineCore(doc, { measureText: () => ({ width: 0, height: 0 }) }, newId);
    const [index] = indicesOnTop(engine.doc.elements, PAGE, 1);
    engine.commands.insertElements([
      {
        id: newId(),
        type: 'shape',
        shape: 'rectangle',
        pageId: PAGE,
        index: index ?? 'a0',
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        rotation: 0,
        opacity: 1,
        locked: false,
        stroke: null,
        fill: { color: '#000000' },
      },
    ]);
    const ordered = pageElementsInOrder(engine.doc.elements, PAGE);
    const above = ordered[ordered.length - 1]?.index ?? null;
    const operations = ops(build(placement({ newId, above })));
    const batch: readonly ElementOperation[] = operations;
    const { inserted } = engine.applyOperations(PAGE, batch);
    expect(parseCanvasDocument(engine.doc).success).toBe(true);
    expect(Object.keys(engine.doc.elements)).toHaveLength(1 + operations.length);
    // The group is the one top-level element, selected, and painted above the existing shape.
    const groupId = operations[0]?.element.id;
    expect(inserted).toEqual([groupId]);
    expect([...engine.selection.get()]).toEqual([groupId]);
    const after = pageElementsInOrder(engine.doc.elements, PAGE).map((e) => e.id);
    expect(after.slice(1)).toEqual(operations.map((o) => o.element.id));
    engine.commands.undo();
    expect(Object.keys(engine.doc.elements)).toHaveLength(1);
  });

  it('applies through applyOperations without an `above` index (re-keyed on top)', () => {
    const newId = ids();
    const doc = createDocument({
      boardId: BOARD,
      firstPageId: PAGE,
      now: '2026-12-06T00:00:00.000Z',
    });
    const engine = new EngineCore(doc, { measureText: () => ({ width: 0, height: 0 }) }, newId);
    const first = ops(build(placement({ newId })));
    const second = ops(build(placement({ newId, origin: { x: 900, y: 50 } })));
    engine.applyOperations(PAGE, first);
    engine.applyOperations(PAGE, second);
    expect(parseCanvasDocument(engine.doc).success).toBe(true);
    const order = pageElementsInOrder(engine.doc.elements, PAGE).map((e) => e.id);
    expect(order).toEqual([...first, ...second].map((o) => o.element.id));
  });
});

describe('content and layout', () => {
  const elements = (r: FormatBuildResult): Element[] => ops(r).map((o) => o.element);
  const labels = (r: FormatBuildResult): string[] =>
    elements(r).flatMap((e) =>
      e.type === 'shape' && e.label
        ? [e.label.paragraphs.map((p) => p.runs.map((x) => x.text).join('')).join('\n')]
        : e.type === 'text'
          ? [e.text.paragraphs.map((p) => p.runs.map((x) => x.text).join('')).join('\n')]
          : [],
    );

  it('table: one rectangle per cell, ragged rows padded, header bold', () => {
    const r = buildTable({ rows: [['A', 'B', 'C'], ['1']] }, placement());
    const cells = elements(r).filter((e) => e.type === 'shape');
    expect(cells).toHaveLength(6);
    const first = cells[0];
    expect(first?.type === 'shape' && first.label?.paragraphs[0]?.runs[0]?.bold).toBe(true);
    // Cells tile without gaps: columns 160 apart, rows 48 apart.
    const xs = [...new Set(cells.map((c) => c.x))].sort((a, b) => a - b);
    expect(xs.map((x) => x - (xs[0] ?? 0))).toEqual([0, 160, 320]);
  });

  it('table: markup in a cell is stored as plain text', () => {
    const r = buildTable({ rows: [['<img src=x onerror=alert(1)>']] }, placement());
    expect(labels(r)).toEqual(['<img src=x onerror=alert(1)>']);
  });

  it('mind map: a connector per branch and child, drawn under the nodes', () => {
    const r = buildMindMap(
      { centre: 'C', branches: [{ label: 'A', children: ['a1', 'a2'] }, { label: 'B' }] },
      placement(),
    );
    const els = elements(r).slice(1);
    const lines = els.filter((e) => e.type === 'line');
    expect(lines).toHaveLength(4);
    const lastLine = els.map((e) => e.type).lastIndexOf('line');
    const firstShape = els.findIndex((e) => e.type === 'shape');
    expect(lastLine).toBeLessThan(firstShape);
    expect(labels(r)).toEqual(['C', 'A', 'a1', 'a2', 'B']);
  });

  it('tree: parents are centred over their children; levels are 130 apart', () => {
    const r = buildTree(
      { root: { label: 'R', children: [{ label: 'x' }, { label: 'y' }, { label: 'z' }] } },
      placement(),
    );
    const shapes = elements(r).filter((e) => e.type === 'shape');
    const root = shapes[0];
    const kids = shapes.slice(1);
    if (root?.type !== 'shape') throw new Error('root');
    const kidCentres = kids.map((k) => (k.type === 'shape' ? k.x + k.width / 2 : NaN));
    expect(root.x + root.width / 2).toBeCloseTo(
      ((kidCentres[0] ?? 0) + (kidCentres[2] ?? 0)) / 2,
      9,
    );
    expect((kids[0]?.y ?? 0) - root.y).toBe(130);
  });

  it('timeline: events left to right in the given order, labels alternate above and below', () => {
    const r = buildTimeline(
      {
        events: [
          { when: '1', label: 'a' },
          { when: '2', label: 'b' },
          { when: '3', label: 'c' },
        ],
      },
      placement(),
    );
    const texts = elements(r).filter((e) => e.type === 'text');
    expect(texts.map((t) => t.x)).toEqual([...texts.map((t) => t.x)].sort((a, b) => a - b));
    const axis = elements(r).find((e) => e.type === 'line');
    const axisY = axis?.y ?? 0;
    expect((texts[0]?.y ?? 0) < axisY).toBe(true);
    expect((texts[1]?.y ?? 0) > axisY).toBe(true);
    expect(axis?.type === 'line' && axis.endArrow).toBe('arrow');
  });

  it('Venn: translucent circles so the overlaps show', () => {
    const circles = elements(buildVenn({ sets: ['A', 'B', 'C'] }, placement())).filter(
      (e) => e.type === 'shape',
    );
    expect(circles).toHaveLength(3);
    for (const c of circles) expect(c.opacity).toBeLessThan(1);
  });

  it('process flow wraps onto a new row after perRow steps', () => {
    const r = buildProcessFlow({ steps: ['1', '2', '3', '4', '5'], perRow: 2 }, placement());
    const ys = new Set(
      elements(r)
        .filter((e) => e.type === 'shape')
        .map((e) => e.y),
    );
    expect(ys.size).toBe(3);
    expect(elements(r).filter((e) => e.type === 'line')).toHaveLength(4);
  });

  it('cycle: an arrow from every step to the next, closing the loop', () => {
    const r = buildCycle({ steps: ['a', 'b', 'c'] }, placement());
    const arrows = elements(r).filter((e) => e.type === 'line' && e.endArrow === 'arrow');
    expect(arrows).toHaveLength(3);
  });
});

describe('bounds and errors (never throws)', () => {
  const p = placement();
  const cases: [string, () => FormatBuildResult, 'invalid' | 'too-large'][] = [
    ['an empty table', () => buildTable({ rows: [] }, p), 'invalid'],
    [
      '51 rows',
      () => buildTable({ rows: Array.from({ length: 51 }, () => ['x']) }, p),
      'too-large',
    ],
    [
      '21 columns',
      () => buildTable({ rows: [Array.from({ length: 21 }, () => 'x')] }, p),
      'too-large',
    ],
    [
      'a long label',
      () => buildTable({ rows: [['x'.repeat(MAX_LABEL_LENGTH + 1)]] }, p),
      'invalid',
    ],
    ['a non-text label', () => buildTable({ rows: [[42 as unknown as string]] }, p), 'invalid'],
    ['a NaN cell width', () => buildTable({ rows: [['x']], cellWidth: NaN }, p), 'invalid'],
    [
      '13 branches',
      () =>
        buildMindMap(
          { centre: 'c', branches: Array.from({ length: 13 }, () => ({ label: 'b' })) },
          p,
        ),
      'too-large',
    ],
    ['no branches', () => buildMindMap({ centre: 'c', branches: [] }, p), 'invalid'],
    ['a tree 7 levels deep', () => buildTree({ root: tree(7, 1) }, p), 'too-large'],
    ['a tree of 341 nodes', () => buildTree({ root: tree(5, 4) }, p), 'too-large'],
    [
      'a one-event timeline',
      () => buildTimeline({ events: [{ when: '', label: 'x' }] }, p),
      'invalid',
    ],
    [
      '51 events',
      () =>
        buildTimeline({ events: Array.from({ length: 51 }, () => ({ when: '', label: 'x' })) }, p),
      'too-large',
    ],
    ['a one-set Venn', () => buildVenn({ sets: ['a'] }, p), 'invalid'],
    ['a four-set Venn', () => buildVenn({ sets: ['a', 'b', 'c', 'd'] }, p), 'too-large'],
    ['a two-step cycle', () => buildCycle({ steps: ['a', 'b'] }, p), 'invalid'],
    [
      '13 flow steps',
      () => buildProcessFlow({ steps: Array.from({ length: 13 }, () => 's') }, p),
      'too-large',
    ],
    [
      'a bad colour',
      () => buildTChart({ left: 'a', right: 'b', style: { stroke: 'red' } }, p),
      'invalid',
    ],
    [
      'a font size over the limit',
      () => buildTChart({ left: 'a', right: 'b', style: { fontSize: 500 } }, p),
      'invalid',
    ],
    [
      'a NaN origin',
      () => buildTChart({ left: 'a', right: 'b' }, placement({ origin: { x: NaN, y: 0 } })),
      'invalid',
    ],
  ];

  it.each(cases)('%s', (_, run, kind) => {
    const result = run();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe(kind);
  });

  it('the largest table stays well under the per-page limit', () => {
    const r = buildTable(
      { rows: Array.from({ length: 50 }, () => Array.from({ length: 20 }, () => 'x')) },
      placement(),
    );
    expect(ops(r).length).toBe(1001);
    expect(ops(r).length).toBeLessThan(LIMITS.maxElementsPerPage);
  });
});
