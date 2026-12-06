/**
 * Prototype <CanvasView>. It demonstrates the interaction model (tools, pen/touch split, pan, pinch, zoom,
 * transform handles, laser, measuring) that A2-T2/A2-T3 implement for real in the engine. It is not the engine.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { bounds, centre, hitTest, LINE_HEIGHT, rotatePt, scaleEl, translate, uid, type Box, type El, type NoteEl, type Page, type StrokeEl, type TextEl } from './model';
import { ElementView, PatternDefs, pageFill, pageStyle, strokePath } from './render';
import type { LibItem } from './shapes';
import { fontDef, type TextFont } from './surfaces';

export type ToolId = 'select' | 'hand' | 'pen' | 'marker' | 'highlighter' | 'fading' | 'laser' | 'eraser' | 'fill' | 'shape' | 'text' | 'note' | 'measure';
export type TextAlign = 'left' | 'center' | 'right';
export type FillMode = 'none' | 'tint' | 'solid';
/** color is always a concrete '#rrggbb' resolved for the current page surface (see surfaces.ts). */
export interface ToolOptions {
  color: string; size: number;
  shapeItem: LibItem; fill: FillMode; dash: boolean;
  text: { font: TextFont; size: number; align: TextAlign; bold: boolean; italic: boolean; underline: boolean };
  notePaper: string;
  /** Two-colour pen: the stylus's other end (or barrel eraser button) writes this colour. null: that end rubs out. */
  color2?: string | null;
  /** Eraser radius in screen px. */
  eraserSize?: number;
  /** A large touch contact (the side of a hand) rubs out, whatever the tool. */
  palmErase?: boolean;
  /** Moved and new items line up with the 32 px page grid. */
  snap?: boolean;
}
export const GRID = 32;
export interface Viewport { x: number; y: number; z: number }
export type Constrain = (p: [number, number]) => [number, number];

export interface CanvasHandle { zoomBy: (f: number) => void; fit: () => void; reset: () => void; centreOn: (b: Box) => void; size: () => { w: number; h: number } }

interface Props {
  page: Page;
  tool: ToolId;
  options: ToolOptions;
  penOnly: boolean;
  viewport: Viewport;
  onViewport: (v: Viewport) => void;
  onCommit: (elements: El[]) => void;
  /** Teaching-tool plugins can constrain ink (e.g. ruler edge). Returns null when the stroke starts away from it. */
  constrainStroke?: (start: [number, number]) => Constrain | null;
  worldOverlay?: ReactNode;     // instruments, drawn in world space
  ghost?: El[];                 // AI proposal preview layer
  selection: string[];
  onSelection: (ids: string[]) => void;
  presenting?: boolean;
  /** Called on any pointer down, so a split-screen pane can become the active one. */
  onActivate?: () => void;
  /** Tool to fall back to after placing a note, text or shape (keeps the teacher in flow). */
  onToolDone?: () => void;
  label?: string;
}

type Drag =
  | { kind: 'draw'; el: StrokeEl; constrain: Constrain | null }
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'shape'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'measure'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'erase'; removed: Set<string> }
  | { kind: 'move'; ids: string[]; lx: number; ly: number; dx: number; dy: number }
  | { kind: 'resize'; el0: El; corner: [number, number]; box: Box; rot: number; live: El }
  | { kind: 'rotate'; el0: El; cx: number; cy: number; live: El }
  | { kind: 'laser' }
  | { kind: 'fading'; id: number }
  | null;

const LOCK_RATIO = new Set(['square', 'circle', 'cube', 'sphere', 'polygon', 'star', 'ring', 'triangle', 'octahedron', 'tetrahedron', 'pyramid']);
const tint = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}33` : hex);

export const CanvasView = forwardRef<CanvasHandle, Props>(function CanvasView(p, ref) {
  const { page, tool, options, penOnly, viewport: vp, onViewport, onCommit } = p;
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDragState] = useState<Drag>(null);
  // The ref is the source of truth while a gesture runs: several pointer events (coalesced moves, a fast
  // down-move-up) can arrive before React re-renders, and reading render state then drops ink points.
  const dragRef = useRef<Drag>(null);
  const setDrag = (d: Drag) => { dragRef.current = d; setDragState(d); };
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const pinch = useRef<{ d: number; cx: number; cy: number; vp: Viewport } | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; value: string; editId?: string; note?: NoteEl } | null>(null);
  const [hoverEraser, setHoverEraser] = useState<[number, number] | null>(null);
  const [laser, setLaser] = useState<{ x: number; y: number; t: number }[]>([]);
  // Fading ink: real strokes that stay for a few seconds, then fade away. Never saved.
  const [fading, setFading] = useState<{ id: number; points: number[][]; color: string; size: number; t: number }[]>([]);
  useEffect(() => {
    if (!fading.length) return;
    const tm = window.setTimeout(() => setFading((f) => f.filter((s) => s.t === 0 || performance.now() - s.t < 4000)), 120);
    return () => window.clearTimeout(tm);
  }, [fading]);

  // Fade the laser trail.
  useEffect(() => {
    if (!laser.length) return;
    const raf = requestAnimationFrame(() => setLaser((l) => l.filter((pt) => performance.now() - pt.t < 900)));
    return () => cancelAnimationFrame(raf);
  }, [laser]);

  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    return [(cx - r.left - vp.x) / vp.z, (cy - r.top - vp.y) / vp.z];
  };
  const zoomAt = (f: number, cx?: number, cy?: number) => {
    const r = svgRef.current?.getBoundingClientRect(); if (!r) return;
    const sx = cx ?? r.width / 2, sy = cy ?? r.height / 2;
    const z = Math.min(6, Math.max(0.2, vp.z * f));
    onViewport({ z, x: sx - ((sx - vp.x) / vp.z) * z, y: sy - ((sy - vp.y) / vp.z) * z });
  };
  const fitBox = (b: Box, maxZ = 1.25) => {
    const r = svgRef.current?.getBoundingClientRect(); if (!r) return;
    const padX = Math.min(140, r.width * 0.12), padY = Math.min(130, r.height * 0.14);
    const z = Math.max(0.2, Math.min(maxZ, Math.min(r.width / (b.w + padX * 2), r.height / (b.h + padY * 2))));
    onViewport({ z, x: r.width / 2 - (b.x + b.w / 2) * z, y: r.height / 2 - (b.y + b.h / 2) * z });
  };
  const fit = () => {
    const els = page.elements; if (!els.length) { onViewport({ x: 0, y: 0, z: 1 }); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of els) { const b = bounds(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    fitBox({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  };
  useImperativeHandle(ref, () => ({
    zoomBy: (f) => zoomAt(f), fit, reset: () => onViewport({ x: 0, y: 0, z: 1 }),
    centreOn: (b) => fitBox(b, vp.z),
    size: () => { const r = svgRef.current?.getBoundingClientRect(); return { w: r?.width ?? 1200, h: r?.height ?? 800 }; },
  }));

  // Wheel: ctrl/cmd or pinch-trackpad zooms, otherwise pans. Non-passive so we can preventDefault.
  useEffect(() => {
    const el = svgRef.current; if (!el) return;
    const on = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { const r = el.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top); }
      else onViewport({ ...vp, x: vp.x - e.deltaX, y: vp.y - e.deltaY });
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  });

  const effectiveTool = (e: React.PointerEvent): ToolId => {
    // Palm eraser: a broad touch contact rubs out.
    if (options.palmErase && e.pointerType === 'touch' && e.width * e.height > 40 * 40) return 'eraser';
    // Stylus turned round (eraser end) or barrel eraser button.
    if (e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) === 32)) return options.color2 ? 'pen' : 'eraser';
    if (penOnly && e.pointerType === 'touch' && !['select', 'hand', 'laser', 'fading'].includes(tool)) return 'hand';
    return tool;
  };
  const eraseR = () => ((e: React.PointerEvent | null) => (e && e.pointerType === 'touch' && e.width * e.height > 40 * 40 ? 36 : options.eraserSize ?? 12))(lastPointer.current) / vp.z;
  const lastPointer = useRef<React.PointerEvent | null>(null);
  const snapV = (v: number) => (options.snap ? Math.round(v / GRID) * GRID : v);
  const strokeW = Math.max(2, options.size * 0.8);

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    p.onActivate?.();
    if (draft) return;
    // Capture keeps a stroke going when the pen leaves the element; some drivers report ids the browser rejects.
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* keep drawing without capture */ }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    // Two fingers: pinch-zoom and pan, cancelling any stroke in progress.
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const r = svgRef.current!.getBoundingClientRect();
      pinch.current = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), cx: (a!.x + b!.x) / 2 - r.left, cy: (a!.y + b!.y) / 2 - r.top, vp };
      setDrag(null); return;
    }
    lastPointer.current = e;
    const t = e.button === 1 ? 'hand' : effectiveTool(e);
    const otherEnd = e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) === 32) && !!options.color2;
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    switch (t) {
      case 'hand': setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, vx: vp.x, vy: vp.y }); break;
      case 'pen': case 'marker': case 'highlighter': {
        const constrain = p.constrainStroke?.([wx, wy]) ?? null;
        const [x, y] = constrain ? constrain([wx, wy]) : [wx, wy];
        // Marker: a broad, even felt-tip line (no pressure), stored as an ordinary pen stroke.
        const size = t === 'highlighter' ? options.size * 4 : t === 'marker' ? options.size * 2.2 : options.size;
        setDrag({ kind: 'draw', constrain, el: { id: uid('s'), type: 'stroke', tool: t === 'highlighter' ? 'highlighter' : 'pen', color: otherEnd ? options.color2! : options.color, size, points: [[x, y, t === 'marker' ? 0.5 : pressure]], pressure: t !== 'marker' && e.pointerType === 'pen' } });
        break;
      }
      case 'fading': {
        const id = Date.now() + Math.random();
        setFading((f) => [...f, { id, points: [[wx, wy, pressure]], color: options.color, size: options.size, t: 0 }]);
        setDrag({ kind: 'fading', id }); break;
      }
      case 'fill': {
        const hit = [...page.elements].reverse().find((el) => (el.type === 'shape' || el.type === 'solid' || el.type === 'note') && hitTest(el, wx, wy, 6 / vp.z));
        if (hit) onCommit(page.elements.map((el) => (el.id !== hit.id ? el : el.type === 'note' ? { ...el, paper: options.color } : { ...el, fill: options.fill === 'tint' ? tint(options.color) : options.color } as El)));
        break;
      }
      case 'laser': setDrag({ kind: 'laser' }); setLaser([{ x: wx, y: wy, t: performance.now() }]); break;
      case 'eraser': {
        const removed = new Set(page.elements.filter((el) => hitTest(el, wx, wy, eraseR())).map((el) => el.id));
        setDrag({ kind: 'erase', removed }); break;
      }
      case 'shape': setDrag({ kind: 'shape', x0: snapV(wx), y0: snapV(wy), x1: snapV(wx), y1: snapV(wy) }); break;
      case 'measure': setDrag({ kind: 'measure', x0: wx, y0: wy, x1: wx, y1: wy }); break;
      case 'text':
        // Without this, the browser's default mouse-down moves focus to <body> right after the text box
        // mounts and autofocuses, which blurs (and closes) it before the teacher can type.
        e.preventDefault();
        setDraft({ x: wx, y: wy, value: '' });
        break;
      case 'note': {
        e.preventDefault();
        const note: NoteEl = { id: uid('note'), type: 'note', x: wx - 110, y: wy - 30, w: 220, h: 180, text: '', paper: options.notePaper, ink: '#1f2624' };
        setDraft({ x: note.x, y: note.y, value: '', note });
        break;
      }
      case 'select': {
        const hit = [...page.elements].reverse().find((el) => hitTest(el, wx, wy, 6 / vp.z));
        if (!hit) { p.onSelection([]); setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, vx: vp.x, vy: vp.y }); break; }
        const ids = e.shiftKey ? (p.selection.includes(hit.id) ? p.selection.filter((x) => x !== hit.id) : [...p.selection, hit.id]) : p.selection.includes(hit.id) ? p.selection : [hit.id];
        p.onSelection(ids);
        setDrag({ kind: 'move', ids, lx: wx, ly: wy, dx: 0, dy: 0 });
        break;
      }
    }
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]; const r = svgRef.current!.getBoundingClientRect();
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y); const cx = (a!.x + b!.x) / 2 - r.left, cy = (a!.y + b!.y) / 2 - r.top;
      const s = pinch.current; const z = Math.min(6, Math.max(0.2, s.vp.z * (d / s.d)));
      onViewport({ z, x: cx - ((s.cx - s.vp.x) / s.vp.z) * z, y: cy - ((s.cy - s.vp.y) / s.vp.z) * z });
      return;
    }
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    lastPointer.current = e;
    if (tool === 'eraser') setHoverEraser([wx, wy]);
    const d = dragRef.current; if (!d) return;
    switch (d.kind) {
      case 'pan': onViewport({ ...vp, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }); break;
      case 'draw': {
        // Coalesced events give every sample the pen produced since the last frame (smoother ink).
        // Safari lacks the API and some events return an empty list, so fall back to the event itself.
        const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
        const evs = (coalesced.length ? coalesced : [e.nativeEvent]) as PointerEvent[];
        const pts = evs.map((ev) => { const w = toWorld(ev.clientX, ev.clientY); const c = d.constrain ? d.constrain(w) : w; return [c[0], c[1], ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5]; });
        if (d.constrain) { const first = d.el.points[0]!; setDrag({ ...d, el: { ...d.el, points: [first, pts[pts.length - 1]!] } }); }
        else setDrag({ ...d, el: { ...d.el, points: [...d.el.points, ...pts] } });
        break;
      }
      case 'laser': setLaser((l) => [...l, { x: wx, y: wy, t: performance.now() }]); break;
      case 'fading': { const pr = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5; setFading((f) => f.map((s) => (s.id === d.id ? { ...s, points: [...s.points, [wx, wy, pr]] } : s))); break; }
      case 'erase': {
        const hits = page.elements.filter((el) => !d.removed.has(el.id) && hitTest(el, wx, wy, eraseR()));
        if (hits.length) setDrag({ kind: 'erase', removed: new Set([...d.removed, ...hits.map((h) => h.id)]) });
        break;
      }
      case 'shape': setDrag({ ...d, x1: snapV(wx), y1: snapV(wy) }); break;
      case 'measure': setDrag({ ...d, x1: wx, y1: wy }); break;
      case 'move': {
        let dx = wx - d.lx, dy = wy - d.ly;
        if (options.snap) { const first = page.elements.find((el) => el.id === d.ids[0]); if (first) { const b = bounds(first); dx = snapV(b.x + dx) - b.x; dy = snapV(b.y + dy) - b.y; } }
        setDrag({ ...d, dx, dy }); break;
      }
      case 'resize': {
        // Work in the element's unrotated frame: the opposite corner stays put.
        const [cx, cy] = centre(d.box);
        const [lx, ly] = rotatePt(wx, wy, cx, cy, -d.rot);
        const ox = d.corner[0] ? d.box.x : d.box.x + d.box.w, oy = d.corner[1] ? d.box.y : d.box.y + d.box.h;
        let sx = (lx - ox) / ((d.corner[0] ? d.box.x + d.box.w : d.box.x) - ox), sy = (ly - oy) / ((d.corner[1] ? d.box.y + d.box.h : d.box.y) - oy);
        sx = Math.max(0.05, sx); sy = Math.max(0.05, sy);
        const lock = e.shiftKey || d.el0.type === 'text' || d.el0.type === 'image' || ('shape' in d.el0 && LOCK_RATIO.has(d.el0.shape as string)) || ('solid' in d.el0 && LOCK_RATIO.has(d.el0.solid as string));
        if (lock) { const s = Math.max(sx, sy); sx = s; sy = s; }
        setDrag({ ...d, live: scaleEl(d.el0, sx, sy, ox, oy) });
        break;
      }
      case 'rotate': {
        let deg = (Math.atan2(wy - d.cy, wx - d.cx) * 180) / Math.PI + 90;
        const snap = Math.round(deg / 15) * 15; if (Math.abs(snap - deg) < 4) deg = snap;
        setDrag({ ...d, live: { ...d.el0, rotation: ((deg % 360) + 360) % 360 } });
        break;
      }
    }
  };

  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) { if (pointers.current.size < 2) pinch.current = null; return; }
    const d = dragRef.current; setDrag(null);
    if (!d) return;
    switch (d.kind) {
      case 'draw': {
        const el = d.el.points.length === 1 ? { ...d.el, points: [...d.el.points, [d.el.points[0]![0]! + 0.1, d.el.points[0]![1]!, 0.5]] } : d.el;
        onCommit([...page.elements, el]); break;
      }
      case 'erase': if (d.removed.size) onCommit(page.elements.filter((el) => !d.removed.has(el.id))); break;
      case 'fading': setFading((f) => f.map((s) => (s.id === d.id ? { ...s, t: performance.now() } : s))); break;
      case 'shape': {
        const it = options.shapeItem;
        let x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0);
        if (it.kind === 'line') {
          const tiny = Math.hypot(d.x1 - d.x0, d.y1 - d.y0) < 6;
          const el: El = { id: uid('ln'), type: 'line', x1: d.x0, y1: d.y0, x2: tiny ? d.x0 + 200 : d.x1, y2: d.y1, stroke: options.color, strokeWidth: strokeW, arrow: it.arrow, arrowStart: it.arrowStart, dash: it.dash || options.dash };
          onCommit([...page.elements, el]); p.onSelection([el.id]); p.onToolDone?.(); break;
        }
        // A tap places a default-sized shape centred on the tap.
        const ratio = it.ratio ?? 1;
        if (w < 6 && h < 6) { w = 180; h = 180 * ratio; x = d.x0 - w / 2; y = d.y0 - h / 2; }
        else if (LOCK_RATIO.has(it.kind === 'shape' ? it.shape : it.solid)) { const s = Math.max(w, h / ratio); w = s; h = s * ratio; }
        const fill = options.fill === 'none' ? undefined : options.fill === 'tint' ? tint(options.color) : options.color;
        const el: El = it.kind === 'shape'
          ? { id: uid('sh'), type: 'shape', shape: it.shape, sides: it.sides, x, y, w, h, stroke: options.color, strokeWidth: strokeW, ...(fill ? { fill } : {}), dash: options.dash }
          : { id: uid('so'), type: 'solid', solid: it.solid, x, y, w, h, stroke: options.color, strokeWidth: strokeW, ...(fill ? { fill: options.fill === 'tint' ? tint(options.color) : options.color } : {}) };
        onCommit([...page.elements, el]); p.onSelection([el.id]);
        // Back to Select, so the new shape can be resized or rotated straight away.
        p.onToolDone?.();
        break;
      }
      case 'measure':
        if (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 8) onCommit([...page.elements, { id: uid('dim'), type: 'line', x1: d.x0, y1: d.y0, x2: d.x1, y2: d.y1, stroke: options.color, strokeWidth: 2.5, dimension: true }]);
        break;
      case 'move':
        if (d.dx || d.dy) onCommit(page.elements.map((el) => (d.ids.includes(el.id) ? translate(el, d.dx, d.dy) : el)));
        break;
      case 'resize': case 'rotate':
        onCommit(page.elements.map((el) => (el.id === d.el0.id ? d.live : el)));
        break;
    }
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool !== 'select' && tool !== 'text') return;
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    const hit = [...page.elements].reverse().find((el) => (el.type === 'text' || el.type === 'note') && hitTest(el, wx, wy, 6 / vp.z));
    if (!hit) return;
    e.preventDefault();
    if (hit.type === 'text') setDraft({ x: hit.x, y: hit.y, value: hit.text, editId: hit.id });
    if (hit.type === 'note') setDraft({ x: hit.x, y: hit.y, value: hit.text, editId: hit.id, note: hit });
  };

  const commitDraft = () => {
    const d = draft; setDraft(null);
    if (!d) return;
    const value = d.value.replace(/\s+$/, '');
    if (d.note) {
      if (d.editId) onCommit(page.elements.map((el) => (el.id === d.editId ? { ...(el as NoteEl), text: value } : el)));
      else onCommit([...page.elements, { ...d.note, text: value || 'Note' }]);
      p.onToolDone?.();
      return;
    }
    if (d.editId) {
      onCommit(value ? page.elements.map((el) => (el.id === d.editId ? { ...(el as TextEl), text: value } : el)) : page.elements.filter((el) => el.id !== d.editId));
      return;
    }
    if (value) onCommit([...page.elements, { id: uid('tx'), type: 'text', x: d.x, y: d.y, text: value, size: options.text.size, color: options.color, font: options.text.font, align: options.text.align, bold: options.text.bold, italic: options.text.italic, underline: options.text.underline }]);
  };

  const live = drag;
  const editing = draft?.editId;
  const visible = page.elements
    .filter((el) => el.id !== editing)
    .filter((el) => !(live?.kind === 'erase' && live.removed.has(el.id)))
    .map((el) => (live?.kind === 'move' && live.ids.includes(el.id) ? translate(el, live.dx, live.dy) : (live?.kind === 'resize' || live?.kind === 'rotate') && live.el0.id === el.id ? live.live : el));
  const patId = `pat-${page.id}`;
  const cursor = tool === 'hand' ? (drag?.kind === 'pan' ? 'grabbing' : 'grab') : tool === 'select' ? 'default' : tool === 'text' ? 'text' : tool === 'eraser' ? 'none' : tool === 'laser' ? 'none' : tool === 'fill' ? 'cell' : 'crosshair';
  const sel = visible.filter((el) => p.selection.includes(el.id));
  const one = sel.length === 1 && tool === 'select' && !p.presenting ? sel[0]! : null;

  // Preview of the shape being dragged.
  let preview: El | null = null;
  if (live?.kind === 'shape') {
    const it = options.shapeItem;
    const x = Math.min(live.x0, live.x1), y = Math.min(live.y0, live.y1), w = Math.abs(live.x1 - live.x0), h = Math.abs(live.y1 - live.y0);
    preview = it.kind === 'line'
      ? { id: 'tmp', type: 'line', x1: live.x0, y1: live.y0, x2: live.x1, y2: live.y1, stroke: options.color, strokeWidth: strokeW, arrow: it.arrow, arrowStart: it.arrowStart, dash: it.dash || options.dash }
      : it.kind === 'shape' ? { id: 'tmp', type: 'shape', shape: it.shape, sides: it.sides, x, y, w, h, stroke: options.color, strokeWidth: strokeW, dash: options.dash }
        : { id: 'tmp', type: 'solid', solid: it.solid, x, y, w, h, stroke: options.color, strokeWidth: strokeW };
  }
  if (live?.kind === 'measure') preview = { id: 'tmp', type: 'line', x1: live.x0, y1: live.y0, x2: live.x1, y2: live.y1, stroke: options.color, strokeWidth: 2.5, dimension: true };

  const startHandle = (e: React.PointerEvent, kind: 'resize' | 'rotate', corner?: [number, number]) => {
    if (!one) return;
    e.stopPropagation(); e.preventDefault();
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    const box = bounds(one), [cx, cy] = centre(box);
    if (kind === 'resize') setDrag({ kind: 'resize', el0: one, corner: corner!, box, rot: one.rotation ?? 0, live: one });
    else setDrag({ kind: 'rotate', el0: one, cx, cy, live: one });
  };

  const noteDraft = draft?.note;
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: pageFill(page) }}>
      <svg
        ref={svgRef}
        className="absolute inset-0 w-full h-full touch-none select-none"
        style={{ cursor, ...pageStyle(page) }}
        role="application"
        aria-label={`${p.label ?? 'Board page'}: ${page.title || 'Untitled'}. ${page.elements.length} items. Active tool: ${tool}.`}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDoubleClick}
        onPointerLeave={() => setHoverEraser(null)}
      >
        <defs><PatternDefs id={patId} pattern={page.pattern} transform={`translate(${vp.x} ${vp.y}) scale(${vp.z})`} /></defs>
        {page.pattern !== 'none' && <rect width="100%" height="100%" fill={`url(#${patId})`} />}
        <g transform={`translate(${vp.x} ${vp.y}) scale(${vp.z})`}>
          {visible.map((el) => <ElementView key={el.id} el={el} />)}
          {live?.kind === 'draw' && <path d={strokePath(live.el.points, live.el.size, live.el.tool === 'highlighter', live.el.pressure)} fill={live.el.color} opacity={live.el.tool === 'highlighter' ? 0.32 : 1} />}
          {preview && <g opacity={0.85}><ElementView el={preview} /></g>}
          {p.ghost?.map((el) => <ElementView key={el.id} el={el} ghost />)}
          {p.ghost && p.ghost.length > 0 && <GhostFrame els={p.ghost} z={vp.z} />}
          {sel.map((el) => {
            const b = bounds(el), [cx, cy] = centre(b);
            return <rect key={el.id} x={b.x - 6} y={b.y - 6} width={b.w + 12} height={b.h + 12} fill="none" stroke="var(--cv-accent)" strokeWidth={1.5 / vp.z} strokeDasharray={`${6 / vp.z} ${4 / vp.z}`} rx={4 / vp.z} transform={el.rotation ? `rotate(${el.rotation} ${cx} ${cy})` : undefined} />;
          })}
          {one && <Handles el={one} z={vp.z} onStart={startHandle} />}
          {p.worldOverlay}
          {laser.length > 1 && (
            <g pointerEvents="none">
              <polyline points={laser.map((pt) => `${pt.x},${pt.y}`).join(' ')} fill="none" stroke="#ff3b30" strokeOpacity={0.35} strokeWidth={14 / vp.z} strokeLinecap="round" strokeLinejoin="round" />
              <polyline points={laser.map((pt) => `${pt.x},${pt.y}`).join(' ')} fill="none" stroke="#ff6b5e" strokeWidth={4 / vp.z} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          )}
          {fading.map((f) => <path key={f.id} d={strokePath(f.points, f.size, false, true)} fill={f.color} pointerEvents="none"
            opacity={f.t ? Math.max(0, 1 - Math.max(0, performance.now() - f.t - 2500) / 1500) : 1} style={{ transition: 'opacity 0.12s linear' }} />)}
          {laser.length > 0 && <circle cx={laser[laser.length - 1]!.x} cy={laser[laser.length - 1]!.y} r={7 / vp.z} fill="#ff3b30" pointerEvents="none" />}
          {tool === 'eraser' && hoverEraser && <circle cx={hoverEraser[0]} cy={hoverEraser[1]} r={(options.eraserSize ?? 12) / vp.z} fill="var(--c-surface)" fillOpacity={0.5} stroke="var(--c-ink-2)" strokeWidth={1.5 / vp.z} pointerEvents="none" />}
        </g>
      </svg>
      {draft && noteDraft && (
        <textarea autoFocus aria-label="Sticky note text. Escape or click away to finish." placeholder="Write a note"
          className="absolute outline-none resize-none p-4 m-0 rounded-md shadow-lg"
          style={{ left: noteDraft.x * vp.z + vp.x, top: noteDraft.y * vp.z + vp.y, width: noteDraft.w * vp.z, height: noteDraft.h * vp.z, background: noteDraft.paper, color: noteDraft.ink, fontSize: 22 * vp.z, lineHeight: 1.27, fontFamily: "'Playpen Sans', var(--font-ui)" }}
          value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Escape') commitDraft(); }} onBlur={commitDraft} />
      )}
      {draft && !noteDraft && (() => {
        const editEl = draft.editId ? (page.elements.find((x) => x.id === draft.editId) as TextEl | undefined) : undefined;
        const f = fontDef(editEl?.font ?? options.text.font);
        const size = editEl?.size ?? options.text.size, align = editEl?.align ?? options.text.align;
        return (
          <textarea
            autoFocus aria-label="Text on board. Enter finishes, Shift+Enter adds a line, Escape cancels." placeholder="Type here"
            rows={Math.max(1, draft.value.split(/\r?\n/).length)}
            className="absolute bg-transparent outline-none resize-none overflow-hidden border-b-2 border-dashed p-0 m-0"
            style={{
              left: draft.x * vp.z + vp.x, top: draft.y * vp.z + vp.y - size * vp.z,
              fontSize: size * vp.z, lineHeight: LINE_HEIGHT, fontFamily: f.family,
              fontWeight: (editEl?.bold ?? options.text.bold) ? 700 : f.weight, fontStyle: (editEl?.italic ?? options.text.italic) ? 'italic' : undefined,
              textDecoration: (editEl?.underline ?? options.text.underline) ? 'underline' : undefined,
              color: editEl?.color ?? options.color, borderColor: 'var(--cv-accent)', textAlign: align, minWidth: 240,
              width: `${Math.max(12, ...draft.value.split(/\r?\n/).map((l) => l.length + 2))}ch`,
              transform: align === 'center' ? 'translateX(-50%)' : align === 'right' ? 'translateX(-100%)' : undefined,
            }}
            value={draft.value}
            onChange={(e) => setDraft({ ...draft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitDraft(); }
              if (e.key === 'Escape') setDraft(null);
            }}
            onBlur={commitDraft}
          />
        );
      })()}
    </div>
  );
});

/** Corner handles resize, the round handle above rotates. Sized in screen pixels whatever the zoom. */
function Handles({ el, z, onStart }: { el: El; z: number; onStart: (e: React.PointerEvent, kind: 'resize' | 'rotate', corner?: [number, number]) => void }) {
  const b = bounds(el), [cx, cy] = centre(b), r = el.rotation ?? 0;
  const s = 12 / z, pad = 6 / z;
  const corners: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const rx = cx, ry = b.y - pad - 34 / z;
  return (
    <g transform={r ? `rotate(${r} ${cx} ${cy})` : undefined}>
      <line x1={cx} y1={b.y - pad} x2={rx} y2={ry} stroke="var(--cv-accent)" strokeWidth={1.5 / z} pointerEvents="none" />
      <circle cx={rx} cy={ry} r={9 / z} fill="var(--cv-bg)" stroke="var(--cv-accent)" strokeWidth={2 / z} style={{ cursor: 'grab' }}
        onPointerDown={(e) => onStart(e, 'rotate')} role="button" aria-label="Rotate (snaps every 15°)" />
      {corners.map(([qx, qy]) => {
        const x = qx ? b.x + b.w + pad : b.x - pad, y = qy ? b.y + b.h + pad : b.y - pad;
        return <rect key={`${qx}${qy}`} x={x - s / 2} y={y - s / 2} width={s} height={s} rx={2 / z} fill="var(--cv-bg)" stroke="var(--cv-accent)" strokeWidth={2 / z}
          style={{ cursor: qx === qy ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={(e) => onStart(e, 'resize', [qx, qy])} role="button" aria-label="Resize" />;
      })}
    </g>
  );
}

function GhostFrame({ els, z }: { els: El[]; z: number }) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of els) { const b = bounds(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  const pad = 20;
  return (
    <g pointerEvents="none">
      <rect x={x0 - pad} y={y0 - pad} width={x1 - x0 + pad * 2} height={y1 - y0 + pad * 2} rx={12} fill="var(--c-chalk)" fillOpacity={0.07} stroke="var(--c-chalk)" strokeWidth={2 / z} strokeDasharray={`${10 / z} ${7 / z}`} />
      <g transform={`translate(${x0 - pad} ${y0 - pad - 30 / z}) scale(${1 / z})`}>
        <rect width={186} height={24} rx={12} fill="var(--c-chalk)" />
        <text x={12} y={16.5} fontSize={12.5} fontWeight={700} fill="#1d2416" style={{ fontFamily: 'var(--font-ui)' }}>Copilot proposal · preview</text>
      </g>
    </g>
  );
}
