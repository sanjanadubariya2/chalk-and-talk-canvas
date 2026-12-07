/**
 * Insert formats (A4-T10): tables, mind maps, trees, timelines and templates, built from ordinary
 * schema elements. Every builder is pure, bounded and returns a typed error instead of throwing.
 * Dimensions are specified in docs/modules/teaching-tools/insert-formats.md, so AI layouts
 * (Agents 3 and 6) can match them.
 */
import type { Vec2 } from '@cat/contracts';
import {
  FormatBuilder,
  buildFormat,
  centreOf,
  checkCount,
  checkLabel,
  checkSize,
  edgePoint,
  reject,
  type Box,
  type FormatBuildResult,
  type FormatPlacement,
  type FormatStyle,
} from './builder';

interface Common {
  readonly style?: Partial<FormatStyle>;
}

// ---------------------------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------------------------

export const TABLE_LIMITS = { maxRows: 50, maxColumns: 20 } as const;

export interface TableInput extends Common {
  /** Cell text, row by row. Rows may be ragged; missing cells are empty. */
  readonly rows: readonly (readonly string[])[];
  /** Style the first row as a header (accent fill, bold). Default true. */
  readonly header?: boolean;
  readonly cellWidth?: number;
  readonly cellHeight?: number;
}

/** One rectangle per cell, with the cell text as its label, so every cell stays editable. */
export function buildTable(input: TableInput, placement: FormatPlacement): FormatBuildResult {
  return buildFormat(() => {
    const rows = input.rows;
    checkCount(rows.length, 1, TABLE_LIMITS.maxRows, 'rows');
    const columns = Math.max(1, ...rows.map((r) => r.length));
    checkCount(columns, 1, TABLE_LIMITS.maxColumns, 'columns');
    const w = checkSize(input.cellWidth, 160, 'cell width');
    const h = checkSize(input.cellHeight, 48, 'cell height');
    const b = new FormatBuilder(input.style);
    const header = input.header ?? true;
    rows.forEach((row, r) => {
      for (let c = 0; c < columns; c++) {
        const text = checkLabel(row[c] ?? '', `cell ${r + 1},${c + 1}`);
        const isHeader = header && r === 0;
        b.shape(
          'rectangle',
          { x: c * w, y: r * h, width: w, height: h },
          { label: text, bold: isHeader, ...(isHeader ? { fill: b.style.accent } : {}) },
        );
      }
    });
    return b.build(placement);
  });
}

// ---------------------------------------------------------------------------------------------
// Mind map
// ---------------------------------------------------------------------------------------------

export const MIND_MAP_LIMITS = { maxBranches: 12, maxChildren: 8 } as const;

export interface MindMapInput extends Common {
  readonly centre: string;
  readonly branches: readonly { readonly label: string; readonly children?: readonly string[] }[];
}

const MIND_MAP = {
  centre: { width: 220, height: 110 },
  branch: { width: 170, height: 60 },
  child: { width: 150, height: 44 },
  branchRadius: 280,
  childRadius: 500,
} as const;

/** A central ellipse, branches evenly round it, and each branch's children fanned outside it. */
export function buildMindMap(input: MindMapInput, placement: FormatPlacement): FormatBuildResult {
  return buildFormat(() => {
    checkCount(input.branches.length, 1, MIND_MAP_LIMITS.maxBranches, 'branches');
    const b = new FormatBuilder(input.style);
    const boxAt = (c: Vec2, size: { width: number; height: number }): Box => ({
      x: c.x - size.width / 2,
      y: c.y - size.height / 2,
      ...size,
    });
    const centreBox = boxAt({ x: 0, y: 0 }, MIND_MAP.centre);
    const n = input.branches.length;
    const nodes: { box: Box; label: string; kind: 'branch' | 'child' }[] = [];
    const links: [Box, Box, boolean][] = [];
    input.branches.forEach((branch, i) => {
      checkLabel(branch.label, `branch ${i + 1}`);
      const children = branch.children ?? [];
      checkCount(children.length, 0, MIND_MAP_LIMITS.maxChildren, `children of branch ${i + 1}`);
      // Start at the top and go clockwise (y down).
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
      const at = (r: number, a: number): Vec2 => ({ x: r * Math.cos(a), y: r * Math.sin(a) });
      const box = boxAt(at(MIND_MAP.branchRadius, angle), MIND_MAP.branch);
      nodes.push({ box, label: branch.label, kind: 'branch' });
      links.push([centreBox, box, true]);
      // Children share the branch's slice of the circle, leaving a gap between slices.
      const slice = ((2 * Math.PI) / n) * 0.8;
      children.forEach((child, k) => {
        checkLabel(child, `child ${k + 1} of branch ${i + 1}`);
        const a =
          children.length === 1 ? angle : angle - slice / 2 + (slice * k) / (children.length - 1);
        const childBox = boxAt(at(MIND_MAP.childRadius, a), MIND_MAP.child);
        nodes.push({ box: childBox, label: child, kind: 'child' });
        links.push([box, childBox, false]);
      });
    });
    checkLabel(input.centre, 'centre');
    // Connectors first, so the nodes paint over their ends.
    for (const [from, to, fromEllipse] of links) {
      b.line([edgePoint(from, centreOf(to), fromEllipse), edgePoint(to, centreOf(from))]);
    }
    b.shape('ellipse', centreBox, { label: input.centre, bold: true, fill: b.style.accent });
    for (const node of nodes) b.shape('rounded-rectangle', node.box, { label: node.label });
    return b.build(placement);
  });
}

// ---------------------------------------------------------------------------------------------
// Tree
// ---------------------------------------------------------------------------------------------

export const TREE_LIMITS = { maxDepth: 6, maxNodes: 200 } as const;

export interface TreeNode {
  readonly label: string;
  readonly children?: readonly TreeNode[];
}

export interface TreeInput extends Common {
  readonly root: TreeNode;
}

const TREE = { node: { width: 150, height: 50 }, gapX: 24, gapY: 80 } as const;

/**
 * Top-down tree: leaves side by side in order, each parent centred over its children, with
 * elbow connectors from a parent's bottom edge to each child's top edge.
 */
export function buildTree(input: TreeInput, placement: FormatPlacement): FormatBuildResult {
  return buildFormat(() => {
    const b = new FormatBuilder(input.style);
    let count = 0;
    let nextLeaf = 0;
    const slotWidth = TREE.node.width + TREE.gapX;
    const rowHeight = TREE.node.height + TREE.gapY;
    const placed: { box: Box; label: string }[] = [];
    const links: [Box, Box][] = [];

    const visit = (node: TreeNode, depth: number, path: string): Box => {
      count++;
      if (count > TREE_LIMITS.maxNodes)
        reject('too-large', `a tree has at most ${TREE_LIMITS.maxNodes} nodes`);
      if (depth > TREE_LIMITS.maxDepth)
        reject('too-large', `a tree is at most ${TREE_LIMITS.maxDepth} levels deep`);
      checkLabel(node.label, `node ${path}`);
      const childBoxes = (node.children ?? []).map((c, i) =>
        visit(c, depth + 1, `${path}.${i + 1}`),
      );
      const first = childBoxes[0];
      const last = childBoxes[childBoxes.length - 1];
      const cx =
        first && last
          ? (centreOf(first).x + centreOf(last).x) / 2
          : nextLeaf++ * slotWidth + TREE.node.width / 2;
      const box: Box = {
        x: cx - TREE.node.width / 2,
        y: (depth - 1) * rowHeight,
        ...TREE.node,
      };
      placed.push({ box, label: node.label });
      for (const child of childBoxes) links.push([box, child]);
      return box;
    };
    visit(input.root, 1, '1');

    for (const [parent, child] of links) {
      const top = centreOf(parent);
      const bottom = centreOf(child);
      const y0 = parent.y + parent.height;
      const midY = y0 + TREE.gapY / 2;
      b.line(
        top.x === bottom.x
          ? [
              { x: top.x, y: y0 },
              { x: bottom.x, y: child.y },
            ]
          : [
              { x: top.x, y: y0 },
              { x: top.x, y: midY },
              { x: bottom.x, y: midY },
              { x: bottom.x, y: child.y },
            ],
      );
    }
    // Root first in paint order is not required; keep reading order (pre-order by depth).
    placed.sort((p, q) => p.box.y - q.box.y || p.box.x - q.box.x);
    placed.forEach((p, i) =>
      b.shape('rounded-rectangle', p.box, {
        label: p.label,
        ...(i === 0 ? { fill: b.style.accent, bold: true } : {}),
      }),
    );
    return b.build(placement);
  });
}

// ---------------------------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------------------------

export const TIMELINE_LIMITS = { minEvents: 2, maxEvents: 50 } as const;

export interface TimelineInput extends Common {
  readonly events: readonly { readonly when: string; readonly label: string }[];
  /** Distance between events. Default 180. */
  readonly spacing?: number;
}

const TIMELINE = { margin: 60, tick: 16, labelWidth: 160, labelGap: 24 } as const;

/**
 * A horizontal axis with an arrow, a tick per event, and labels alternating above and below so
 * neighbours do not collide. Events are drawn in the order given (left to right, ADR-013).
 */
export function buildTimeline(input: TimelineInput, placement: FormatPlacement): FormatBuildResult {
  return buildFormat(() => {
    const events = input.events;
    checkCount(events.length, TIMELINE_LIMITS.minEvents, TIMELINE_LIMITS.maxEvents, 'events');
    const spacing = checkSize(input.spacing, 180, 'spacing');
    const b = new FormatBuilder(input.style);
    const length = (events.length - 1) * spacing + 2 * TIMELINE.margin;
    b.line(
      [
        { x: 0, y: 0 },
        { x: length, y: 0 },
      ],
      { arrow: true },
    );
    const lineHeight = b.style.fontSize * 1.4;
    events.forEach((event, i) => {
      const when = checkLabel(event.when, `event ${i + 1} date`);
      const label = checkLabel(event.label, `event ${i + 1}`);
      const x = TIMELINE.margin + i * spacing;
      b.line([
        { x, y: -TIMELINE.tick / 2 },
        { x, y: TIMELINE.tick / 2 },
      ]);
      const above = i % 2 === 0;
      const text = when.length > 0 ? `${when}\n${label}` : label;
      const lines = text.split(/\r?\n/).length;
      const y = above ? -TIMELINE.labelGap - lines * lineHeight : TIMELINE.labelGap;
      b.text(text, { x: x - TIMELINE.labelWidth / 2, y }, TIMELINE.labelWidth);
    });
    return b.build(placement);
  });
}

// ---------------------------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------------------------

export interface TChartInput extends Common {
  readonly left: string;
  readonly right: string;
  readonly width?: number;
  readonly height?: number;
}

/** Two headings over a T: one horizontal rule under the headings and a vertical divider. */
export function buildTChart(input: TChartInput, placement: FormatPlacement): FormatBuildResult {
  return buildFormat(() => {
    const w = checkSize(input.width, 640, 'width');
    const h = checkSize(input.height, 420, 'height');
    const b = new FormatBuilder(input.style);
    const headerH = b.style.fontSize * 2.5;
    b.text(checkLabel(input.left, 'left heading'), { x: 0, y: headerH * 0.25 }, w / 2, {
      bold: true,
    });
    b.text(checkLabel(input.right, 'right heading'), { x: w / 2, y: headerH * 0.25 }, w / 2, {
      bold: true,
    });
    b.line([
      { x: 0, y: headerH },
      { x: w, y: headerH },
    ]);
    b.line([
      { x: w / 2, y: headerH },
      { x: w / 2, y: h },
    ]);
    return b.build(placement);
  });
}

export interface VennInput extends Common {
  /** Two or three set names. */
  readonly sets: readonly string[];
  readonly title?: string;
  readonly radius?: number;
}

const VENN_FILLS = ['#F8C9C9', '#C9DDF8', '#CFF0C9'] as const;

/**
 * Two or three overlapping circles, translucent so the overlaps show, each named outside its
 * circle. Circle centres are `radius` apart (two sets) or on an equilateral triangle.
 */
export function buildVenn(input: VennInput, placement: FormatPlacement): FormatBuildResult {
  return buildFormat(() => {
    checkCount(input.sets.length, 2, 3, 'sets');
    const r = checkSize(input.radius, 150, 'radius');
    const b = new FormatBuilder(input.style);
    const d = r * 1.0;
    const centres: Vec2[] =
      input.sets.length === 2
        ? [
            { x: -d / 2, y: 0 },
            { x: d / 2, y: 0 },
          ]
        : [0, 1, 2].map((k) => {
            const a = -Math.PI / 2 + (2 * Math.PI * k) / 3 + Math.PI;
            return { x: (d / Math.sqrt(3)) * Math.cos(a), y: (d / Math.sqrt(3)) * Math.sin(a) };
          });
    const labelWidth = r * 1.4;
    const top = Math.min(...centres.map((c) => c.y)) - r;
    if (input.title !== undefined && input.title.length > 0) {
      b.text(
        checkLabel(input.title, 'title'),
        { x: -labelWidth, y: top - b.style.fontSize * 4 },
        labelWidth * 2,
        {
          bold: true,
        },
      );
    }
    centres.forEach((c, k) => {
      const name = checkLabel(input.sets[k] ?? '', `set ${k + 1}`);
      b.shape(
        'ellipse',
        { x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r },
        { fill: VENN_FILLS[k] ?? null, opacity: 0.6 },
      );
      // Name outside the circle, on the side away from the middle.
      const away =
        Math.hypot(c.x, c.y) > 0
          ? { x: c.x / Math.hypot(c.x, c.y), y: c.y / Math.hypot(c.x, c.y) }
          : { x: 0, y: -1 };
      const at = { x: c.x + away.x * (r + 20), y: c.y + away.y * (r + 20) };
      const y = away.y < 0 ? at.y - b.style.fontSize * 1.6 : at.y;
      b.text(name, { x: at.x - labelWidth / 2, y }, labelWidth, { bold: true });
    });
    return b.build(placement);
  });
}

export const FLOW_LIMITS = { minSteps: 2, maxSteps: 12 } as const;

export interface ProcessFlowInput extends Common {
  readonly steps: readonly string[];
  /** Steps per row before wrapping to the next row. Default 4. */
  readonly perRow?: number;
}

const FLOW = { box: { width: 170, height: 70 }, gapX: 70, gapY: 70 } as const;

/** Boxes left to right with arrows between them, wrapping onto new rows (each read left to right). */
export function buildProcessFlow(
  input: ProcessFlowInput,
  placement: FormatPlacement,
): FormatBuildResult {
  return buildFormat(() => {
    checkCount(input.steps.length, FLOW_LIMITS.minSteps, FLOW_LIMITS.maxSteps, 'steps');
    const perRow = input.perRow ?? 4;
    checkCount(perRow, 1, FLOW_LIMITS.maxSteps, 'steps per row');
    const b = new FormatBuilder(input.style);
    const boxes = input.steps.map((_, i): Box => ({
      x: (i % perRow) * (FLOW.box.width + FLOW.gapX),
      y: Math.floor(i / perRow) * (FLOW.box.height + FLOW.gapY),
      ...FLOW.box,
    }));
    boxes.forEach((box, i) => {
      const next = boxes[i + 1];
      if (!next) return;
      if (next.y === box.y) {
        b.line([edgePoint(box, centreOf(next)), edgePoint(next, centreOf(box))], { arrow: true });
      } else {
        // Wrap: down from this box, back along the gap, down into the next row's first box.
        const c = centreOf(box);
        const n = centreOf(next);
        const midY = box.y + box.height + FLOW.gapY / 2;
        b.line(
          [
            { x: c.x, y: box.y + box.height },
            { x: c.x, y: midY },
            { x: n.x, y: midY },
            { x: n.x, y: next.y },
          ],
          { arrow: true },
        );
      }
    });
    boxes.forEach((box, i) =>
      b.shape('rounded-rectangle', box, {
        label: checkLabel(input.steps[i] ?? '', `step ${i + 1}`),
      }),
    );
    return b.build(placement);
  });
}

export const CYCLE_LIMITS = { minSteps: 3, maxSteps: 10 } as const;

export interface CycleInput extends Common {
  readonly steps: readonly string[];
  readonly radius?: number;
}

/** Steps clockwise round a circle from the top, with an arrow from each step to the next. */
export function buildCycle(input: CycleInput, placement: FormatPlacement): FormatBuildResult {
  return buildFormat(() => {
    const n = input.steps.length;
    checkCount(n, CYCLE_LIMITS.minSteps, CYCLE_LIMITS.maxSteps, 'steps');
    const r = checkSize(input.radius, 220, 'radius');
    const b = new FormatBuilder(input.style);
    const size = { width: 160, height: 64 };
    const boxes = input.steps.map((_, i): Box => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return { x: r * Math.cos(a) - size.width / 2, y: r * Math.sin(a) - size.height / 2, ...size };
    });
    boxes.forEach((box, i) => {
      const next = boxes[(i + 1) % n];
      if (next)
        b.line([edgePoint(box, centreOf(next)), edgePoint(next, centreOf(box))], { arrow: true });
    });
    boxes.forEach((box, i) =>
      b.shape('rounded-rectangle', box, {
        label: checkLabel(input.steps[i] ?? '', `step ${i + 1}`),
      }),
    );
    return b.build(placement);
  });
}
