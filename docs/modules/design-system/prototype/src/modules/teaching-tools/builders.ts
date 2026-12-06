/**
 * Structure builders: turn a few lines of text into ordinary board elements (shapes, lines, text, notes).
 * Everything they make stays editable afterwards, item by item, and is one undo step when placed.
 * Coordinates are local; BoardApi.place centres the result in view.
 */
import { inkHex, measureLine, SURFACES, type Surface } from '../canvas-engine/surfaces';
import { uid, type El, type LineEl, type NoteEl, type ShapeEl, type TextEl } from '../canvas-engine/model';

export interface Look { ink: string; bg: string; palette: string[]; tint: (hex: string) => string }

export const T = (text: string, x: number, y: number, size: number, color: string, extra: Partial<TextEl> = {}): TextEl =>
  ({ id: uid('t'), type: 'text', x, y, text, size, color, font: 'regular', ...extra });
export const R = (x: number, y: number, w: number, h: number, stroke: string, extra: Partial<ShapeEl> = {}): ShapeEl =>
  ({ id: uid('s'), type: 'shape', shape: 'rectangle', x, y, w, h, stroke, strokeWidth: 3, ...extra });
export const L = (x1: number, y1: number, x2: number, y2: number, stroke: string, extra: Partial<LineEl> = {}): LineEl =>
  ({ id: uid('l'), type: 'line', x1, y1, x2, y2, stroke, strokeWidth: 3, ...extra });
export const N = (x: number, y: number, w: number, h: number, text: string, paper: string): NoteEl =>
  ({ id: uid('n'), type: 'note', x, y, w, h, text, paper, ink: '#1f2937' });

const tw = (s: string, size: number, bold = false) => measureLine(s, 'regular', size, bold);
/** Word-wrap to a pixel width at a font size. */
export function wrapText(s: string, width: number, size: number): string {
  const out: string[] = [];
  for (const para of s.split(/\r?\n/)) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${w}` : w;
      if (tw(next, size) > width && line) { out.push(line); line = w; } else line = next;
    }
    out.push(line);
  }
  return out.join('\n');
}
const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Box with centred text (a label inside a shape). */
function labelled(cx: number, cy: number, text: string, look: Look, color: string, opts: { shape?: ShapeEl['shape']; size?: number; minW?: number; bold?: boolean; fill?: boolean } = {}): El[] {
  const size = opts.size ?? 24;
  const wrapped = wrapText(text, 240, size);
  const ls = wrapped.split('\n');
  const w = Math.max(opts.minW ?? 140, Math.max(...ls.map((l) => tw(l, size, opts.bold))) + 40);
  const h = size * 1.25 * ls.length + 28;
  return [
    R(cx - w / 2, cy - h / 2, w, h, color, { shape: opts.shape ?? 'rounded', fill: opts.fill === false ? undefined : look.tint(color) }),
    T(wrapped, cx, cy - h / 2 + 14 + size * 0.95, size, look.ink, { align: 'center', bold: opts.bold }),
  ];
}
function boxSize(text: string, size = 24, minW = 140) {
  const ls = wrapText(text, 240, size).split('\n');
  return { w: Math.max(minW, Math.max(...ls.map((l) => tw(l, size))) + 40), h: size * 1.25 * ls.length + 28 };
}

/* ---------------- Outline parsing (indent or "-" bullets give levels) ---------------- */
export interface OutlineNode { text: string; children: OutlineNode[] }
export function parseOutline(src: string): OutlineNode[] {
  const root: OutlineNode = { text: '', children: [] };
  const stack: { level: number; node: OutlineNode }[] = [{ level: -1, node: root }];
  for (const raw of src.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = /^([\t ]*)([-*•]\s*)?(.*)$/.exec(raw)!;
    const indent = m[1]!.replace(/\t/g, '  ').length;
    const level = Math.floor(indent / 2) + (m[2] && indent === 0 && stack.length > 1 ? 1 : 0);
    const node: OutlineNode = { text: m[3]!.trim(), children: [] };
    while (stack.length > 1 && stack[stack.length - 1]!.level >= level) stack.pop();
    stack[stack.length - 1]!.node.children.push(node);
    stack.push({ level, node });
  }
  return root.children;
}

/** The first line is the root: either it has indented children, or the unindented lines after it are its children. */
function rootOf(nodes: OutlineNode[], fallback: string): OutlineNode {
  if (nodes.length === 1) return nodes[0]!;
  if (!nodes[0]!.children.length) return { text: nodes[0]!.text, children: nodes.slice(1) };
  return { text: fallback, children: nodes };
}

/* ---------------- Table ---------------- */
export function buildTable(cells: string[][], look: Look, opts: { header?: boolean; size?: number; rowH?: number } = {}): El[] {
  const size = opts.size ?? 24;
  const rows = cells.length, cols = Math.max(1, ...cells.map((r) => r.length));
  const colW = Array.from({ length: cols }, (_, c) => Math.max(120, ...cells.map((r) => tw(r[c] ?? '', size, opts.header && r === cells[0]) + 32)));
  const rowH = opts.rowH ?? Math.round(size * 2.1);
  const W = colW.reduce((a, b) => a + b, 0), H = rowH * rows;
  const els: El[] = [];
  if (opts.header && rows) els.push(R(0, 0, W, rowH, look.palette[2] ?? look.ink, { fill: look.tint(look.palette[2] ?? look.ink), strokeWidth: 0.01 }));
  els.push(R(0, 0, W, H, look.ink, { strokeWidth: 3 }));
  for (let r = 1; r < rows; r++) els.push(L(0, r * rowH, W, r * rowH, look.ink, { strokeWidth: 2 }));
  let x = 0;
  for (let c = 0; c < cols; c++) { if (c) els.push(L(x, 0, x, H, look.ink, { strokeWidth: 2 })); x += colW[c]!; }
  cells.forEach((row, r) => {
    let cx = 0;
    row.forEach((cell, c) => { if (cell) els.push(T(cell, cx + 16, r * rowH + rowH / 2 + size * 0.35, size, look.ink, { bold: !!opts.header && r === 0 })); cx += colW[c]!; });
  });
  return els;
}
export function parseCsv(src: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  const sep = (src.split('\n')[0]!.match(/;/g)?.length ?? 0) > (src.split('\n')[0]!.match(/,/g)?.length ?? 0) ? ';' : src.includes('\t') ? '\t' : ',';
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (q) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some((c) => c)) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some((c) => c)) rows.push(row);
  return rows;
}

/* ---------------- Mind map ---------------- */
export function buildMindMap(src: string, look: Look): El[] {
  const nodes = parseOutline(src);
  if (!nodes.length) return [];
  const centre = rootOf(nodes, 'Topic');
  const els: El[] = [...labelled(0, 0, centre.text, look, look.ink, { shape: 'ellipse', size: 32, minW: 220, bold: true })];
  const n = centre.children.length;
  centre.children.forEach((b, i) => {
    const a = -Math.PI / 2 + (i / Math.max(1, n)) * Math.PI * 2;
    const color = look.palette[i % look.palette.length]!;
    const R1 = 300, bx = Math.cos(a) * R1, by = Math.sin(a) * R1 * 0.72;
    els.push(L(Math.cos(a) * 120, Math.sin(a) * 60, bx, by, color, { strokeWidth: 5 }));
    els.push(...labelled(bx, by, b.text, look, color, { size: 24 }));
    const m = b.children.length;
    b.children.forEach((leaf, j) => {
      const spread = m > 1 ? (j / (m - 1) - 0.5) * 1.1 : 0;
      const la = a + spread;
      const lx = bx + Math.cos(la) * 220, ly = by + Math.sin(la) * 150;
      els.push(L(bx + Math.cos(la) * 70, by + Math.sin(la) * 30, lx - Math.cos(la) * 30, ly - Math.sin(la) * 10, color, { strokeWidth: 3 }));
      els.push(T(leaf.text, lx, ly + 8, 22, look.ink, { align: Math.cos(la) < -0.3 ? 'right' : Math.cos(la) > 0.3 ? 'left' : 'center' }));
    });
  });
  return els;
}

/* ---------------- Hierarchy (tree, top-down) ---------------- */
export function buildHierarchy(src: string, look: Look): El[] {
  const nodes = parseOutline(src);
  if (!nodes.length) return [];
  const root = rootOf(nodes, 'Overview');
  const els: El[] = [];
  const GAP_X = 30, LEVEL_H = 140;
  const width = (n: OutlineNode): number => (n.children.length ? Math.max(boxSize(n.text).w, n.children.reduce((s, c) => s + width(c), 0) + GAP_X * (n.children.length - 1)) : boxSize(n.text).w);
  const draw = (n: OutlineNode, x: number, depth: number, color: string): number => {
    const w = width(n); const cx = x + w / 2; const cy = depth * LEVEL_H;
    els.push(...labelled(cx, cy, n.text, look, color, { bold: depth === 0 }));
    let cxk = x;
    const childW = n.children.reduce((s, c) => s + width(c), 0) + GAP_X * Math.max(0, n.children.length - 1);
    cxk = x + (w - childW) / 2;
    n.children.forEach((c, i) => {
      const ccol = depth === 0 ? look.palette[i % look.palette.length]! : color;
      const ccx = draw(c, cxk, depth + 1, ccol);
      const midY = cy + LEVEL_H / 2;
      els.push(L(cx, cy + boxSize(n.text).h / 2, cx, midY, color, { strokeWidth: 2 }), L(cx, midY, ccx, midY, color, { strokeWidth: 2 }), L(ccx, midY, ccx, (depth + 1) * LEVEL_H - boxSize(c.text).h / 2, ccol, { strokeWidth: 2, arrow: true }));
      cxk += width(c) + GAP_X;
    });
    return cx;
  };
  draw(root, 0, 0, look.ink);
  return els;
}

/* ---------------- Process flow and cycle ---------------- */
export function buildProcess(src: string, look: Look, vertical = false): El[] {
  const steps = lines(src); const els: El[] = [];
  let pos = 0;
  steps.forEach((s, i) => {
    const b = boxSize(s, 24, 160);
    const cx = vertical ? 0 : pos + b.w / 2, cy = vertical ? pos + b.h / 2 : 0;
    els.push(...labelled(cx, cy, `${i + 1}. ${s}`, look, look.palette[i % look.palette.length]!));
    const end = pos + (vertical ? b.h : b.w);
    if (i < steps.length - 1) els.push(vertical ? L(0, end + 8, 0, end + 62, look.ink, { arrow: true }) : L(end + 8, 0, end + 62, 0, look.ink, { arrow: true }));
    pos = end + 70;
  });
  return els;
}
export function buildCycle(src: string, look: Look): El[] {
  const steps = lines(src); const n = steps.length; if (!n) return [];
  const Rr = 140 + n * 30; const els: El[] = [];
  const pts = steps.map((_, i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [Math.cos(a) * Rr, Math.sin(a) * Rr * 0.8] as const; });
  steps.forEach((s, i) => els.push(...labelled(pts[i]![0], pts[i]![1], s, look, look.palette[i % look.palette.length]!)));
  for (let i = 0; i < n; i++) {
    const [x1, y1] = pts[i]!, [x2, y2] = pts[(i + 1) % n]!;
    const t0 = 0.3, t1 = 0.7;
    els.push(L(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0, x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1, look.ink, { arrow: true }));
  }
  return els;
}

/* ---------------- Timeline ---------------- */
export function buildTimeline(src: string, look: Look): El[] {
  const items = lines(src).map((l) => { const m = /^(.+?)\s*[:–—|-]\s+(.+)$/.exec(l); return m ? { date: m[1]!, label: m[2]! } : { date: '', label: l }; });
  const gap = 230; const W = Math.max(1, items.length - 1) * gap + 120;
  const els: El[] = [L(-40, 0, W, 0, look.ink, { strokeWidth: 5, arrow: true })];
  items.forEach((it, i) => {
    const x = 20 + i * gap, up = i % 2 === 0, color = look.palette[i % look.palette.length]!;
    els.push(R(x - 9, -9, 18, 18, color, { shape: 'circle', fill: color }));
    els.push(L(x, up ? -14 : 14, x, up ? -60 : 60, color, { strokeWidth: 2 }));
    if (it.date) els.push(T(it.date, x, up ? 44 : -26, 24, color, { align: 'center', bold: true }));
    els.push(T(wrapText(it.label, 200, 22), x, up ? -92 - (wrapText(it.label, 200, 22).split('\n').length - 1) * 27 : 92, 22, look.ink, { align: 'center' }));
  });
  return els;
}

/* ---------------- Kanban ---------------- */
const NOTE_PAPERS = ['#fde68a', '#bfdbfe', '#bbf7d0', '#fbcfe8'];
export function buildKanban(src: string, look: Look): El[] {
  const cols = parseOutline(src); const els: El[] = []; const W = 260;
  cols.forEach((c, i) => {
    const x = i * (W + 24);
    const H = 80 + Math.max(2, c.children.length) * 132;
    els.push(R(x, 0, W, H, look.palette[i % look.palette.length]!, { shape: 'rounded', strokeWidth: 2 }));
    els.push(T(c.text, x + 18, 42, 26, look.ink, { bold: true }));
    c.children.forEach((card, j) => els.push(N(x + 16, 66 + j * 132, W - 32, 116, card.text, NOTE_PAPERS[i % NOTE_PAPERS.length]!)));
  });
  return els;
}

/* ---------------- Venn and T-chart ---------------- */
export function buildVenn(a: string, b: string, onlyA: string, both: string, onlyB: string, look: Look): El[] {
  const ca = look.palette[0]!, cb = look.palette[1]!;
  const els: El[] = [
    R(0, 0, 460, 340, ca, { shape: 'ellipse', fill: look.tint(ca) }),
    R(260, 0, 460, 340, cb, { shape: 'ellipse', fill: look.tint(cb) }),
    T(a, 150, -18, 28, ca, { align: 'center', bold: true }), T(b, 570, -18, 28, cb, { align: 'center', bold: true }),
  ];
  const col = (s: string, x: number) => { const t = lines(s).join('\n'); if (t) els.push(T(wrapText(t, 170, 22), x, 130, 22, look.ink, { align: 'center' })); };
  col(onlyA, 140); col(both, 360); col(onlyB, 580);
  return els;
}
export function buildTChart(left: string, right: string, leftItems: string, rightItems: string, look: Look): El[] {
  const els: El[] = [L(0, 60, 760, 60, look.ink, { strokeWidth: 4 }), L(380, 60, 380, 460, look.ink, { strokeWidth: 4 }),
    T(left, 190, 40, 30, look.palette[0]!, { align: 'center', bold: true }), T(right, 570, 40, 30, look.palette[1]!, { align: 'center', bold: true })];
  const li = lines(leftItems).map((l) => `• ${l}`).join('\n'), ri = lines(rightItems).map((l) => `• ${l}`).join('\n');
  if (li) els.push(T(wrapText(li, 330, 24), 24, 110, 24, look.ink));
  if (ri) els.push(T(wrapText(ri, 330, 24), 404, 110, 24, look.ink));
  return els;
}

/* ---------------- Document block and slide ---------------- */
export function buildDoc(title: string, body: string, look: Look): El[] {
  const wrapped = wrapText(body, 640, 22);
  const h = 120 + wrapped.split('\n').length * 27.5 + 30;
  return [R(0, 0, 700, h, look.ink, { shape: 'rounded', strokeWidth: 2 }), T(title || 'Untitled', 30, 62, 34, look.ink, { bold: true }), L(30, 84, 670, 84, look.palette[2] ?? look.ink, { strokeWidth: 2 }), T(wrapped, 30, 126, 22, look.ink)];
}
export function buildSlide(title: string, bullets: string, look: Look): El[] {
  const b = lines(bullets).map((l) => `•  ${l}`).join('\n');
  return [T(title || 'Slide title', 80, 130, 56, look.ink, { bold: true }), L(80, 160, 520, 160, look.palette[2] ?? look.ink, { strokeWidth: 6 }), ...(b ? [T(wrapText(b, 1040, 34), 80, 240, 34, look.ink)] : [])];
}

/* ---------------- Templates ---------------- */
export interface Template { id: string; name: string; description: string; build: (look: Look) => El[] }
export const TEMPLATES: Template[] = [
  { id: 'kwl', name: 'KWL chart', description: 'What we Know, Want to know and Learned.', build: (k) => buildTable([['Know', 'Want to know', 'Learned'], ['', '', ''], ['', '', '']], k, { header: true, rowH: 150 }) },
  { id: 'tchart', name: 'T-chart', description: 'Compare two sides: pros and cons, before and after.', build: (k) => buildTChart('Pros', 'Cons', '', '', k) },
  { id: 'venn', name: 'Venn diagram', description: 'Two overlapping sets to compare and contrast.', build: (k) => buildVenn('Set A', 'Set B', '', '', '', k) },
  { id: 'frayer', name: 'Frayer model', description: 'Definition, characteristics, examples and non-examples around a word.', build: (k) => [
    ...buildTable([['Definition', 'Characteristics'], ['Examples', 'Non-examples']], k, { rowH: 190 }),
    R(170, 125, 300, 130, k.ink, { shape: 'ellipse', fill: k.bg }), T('Word', 320, 200, 32, k.ink, { align: 'center', bold: true })] },
  { id: 'lesson', name: 'Lesson plan', description: 'Objective, starter, main activity, plenary and homework.', build: (k) => buildTable([['Objective', '                                        '], ['Starter (5 min)', ''], ['Main activity', ''], ['Plenary', ''], ['Homework', '']], k, { rowH: 76 }) },
  { id: 'exit', name: '3-2-1 exit ticket', description: 'Three things learned, two questions, one thing to remember.', build: (k) => buildTable([['3', 'things I learned today'], ['2', 'questions I still have'], ['1', 'thing I will remember']], k, { rowH: 120 }) },
  { id: 'cornell', name: 'Cornell notes', description: 'Cues, notes and a summary.', build: (k) => [R(0, 0, 760, 560, k.ink, { strokeWidth: 3 }), L(220, 70, 220, 430, k.ink, { strokeWidth: 2 }), L(0, 70, 760, 70, k.ink, { strokeWidth: 2 }), L(0, 430, 760, 430, k.ink, { strokeWidth: 2 }), T('Topic:', 20, 46, 26, k.ink, { bold: true }), T('Cues', 20, 106, 22, k.ink, { bold: true }), T('Notes', 240, 106, 22, k.ink, { bold: true }), T('Summary', 20, 466, 22, k.ink, { bold: true })] },
  { id: 'storyboard', name: 'Storyboard', description: 'Six frames with a caption line under each.', build: (k) => Array.from({ length: 6 }, (_, i) => { const x = (i % 3) * 280, y = Math.floor(i / 3) * 260; return [R(x, y, 250, 170, k.ink, { shape: 'rounded', strokeWidth: 2 }), L(x, y + 210, x + 250, y + 210, k.ink, { strokeWidth: 1.5 }), T(String(i + 1), x + 12, y + 30, 20, k.ink, { bold: true })]; }).flat() },
  { id: 'handwriting', name: 'Handwriting lines', description: 'Four-line practice lines for print and cursive.', build: (k) => Array.from({ length: 5 }, (_, i) => { const y = i * 120; return [L(0, y, 900, y, k.palette[1]!, { strokeWidth: 1.5 }), L(0, y + 30, 900, y + 30, k.palette[1]!, { strokeWidth: 1.5, dash: true }), L(0, y + 60, 900, y + 60, k.palette[0]!, { strokeWidth: 2.5 }), L(0, y + 90, 900, y + 90, k.palette[1]!, { strokeWidth: 1.5 })]; }).flat() },
  { id: 'week', name: 'Week planner', description: 'Monday to Friday with morning and afternoon.', build: (k) => buildTable([['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], ['Morning', '', '', '', '', ''], ['Afternoon', '', '', '', '', '']], k, { header: true, rowH: 110 }) },
  { id: 'axes', name: 'Coordinate axes', description: 'x and y axes from −5 to 5 with a 1 cm grid.', build: (k) => {
    const s = 37.8, els: El[] = [];
    for (let i = -5; i <= 5; i++) { els.push(L(i * s, -5 * s, i * s, 5 * s, '#94a3b8', { strokeWidth: 1 }), L(-5 * s, i * s, 5 * s, i * s, '#94a3b8', { strokeWidth: 1 })); if (i) { els.push(T(String(i), i * s, 22, 16, k.ink, { align: 'center' }), T(String(-i), -10, i * s + 6, 16, k.ink, { align: 'right' })); } }
    els.push(L(-5.4 * s, 0, 5.6 * s, 0, k.ink, { arrow: true }), L(0, 5.4 * s, 0, -5.6 * s, k.ink, { arrow: true }), T('x', 5.7 * s, 8, 22, k.ink, { italic: true }), T('y', 10, -5.6 * s, 22, k.ink, { italic: true }));
    return els;
  } },
];

/** Colours for builders on a page surface: the ink-slot shades that stay visible on it. */
export function lookFor(ink: string, surface: Surface): Look {
  const palette = (['blue', 'red', 'green', 'orange', 'purple'] as const).map((slot) => inkHex({ kind: 'slot', slot }, surface));
  return { ink, bg: SURFACES[surface].bg, palette, tint: (hex) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}2e` : hex) };
}

/* ---------------- Bar chart (used by Poll and Statistics) ---------------- */
export function buildBarChart(labels: string[], values: number[], look: Look, title = ''): El[] {
  const max = Math.max(1, ...values); const H = 300, bw = 70, gap = 34;
  const W = labels.length * (bw + gap) + gap;
  const step = max <= 10 ? 1 : max <= 50 ? 5 : Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const els: El[] = [L(0, H, W, H, look.ink, { strokeWidth: 3 }), L(0, H, 0, -10, look.ink, { strokeWidth: 3 })];
  for (let v = step; v <= top; v += step) { const y = H - (v / top) * H; els.push(L(-6, y, W, y, '#94a3b8', { strokeWidth: 1, dash: true }), T(String(v), -12, y + 6, 18, look.ink, { align: 'right' })); }
  labels.forEach((lab, i) => {
    const h = (values[i]! / top) * H, x = gap + i * (bw + gap), color = look.palette[i % look.palette.length]!;
    if (h > 0) els.push(R(x, H - h, bw, h, color, { fill: color, strokeWidth: 2 }));
    els.push(T(String(values[i]), x + bw / 2, H - h - 10, 20, look.ink, { align: 'center', bold: true }), T(lab, x + bw / 2, H + 30, 18, look.ink, { align: 'center' }));
  });
  if (title) els.push(T(title, W / 2, -36, 26, look.ink, { align: 'center', bold: true }));
  return els;
}
