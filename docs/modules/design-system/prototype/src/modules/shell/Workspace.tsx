/**
 * Board page (apps/web composition). Owns layout only: dock, trays, sidebar slot, tool windows, dialogs.
 * Production mapping:
 *   dock + category trays -> board.toolbar slot (core tools from canvas-engine, plugin tools from teaching-tools)
 *   right sidebar         -> board.sidebar.right slot (Properties shell · Toolbox · Library curriculum · Copilot ai-assistant)
 *   tool windows          -> board.panel.* widget host (teaching-tools widgets, media adapters)
 *   pages, zoom, split    -> shell, driven by the engine's public API
 */
import {
  ArrowLeft, ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Columns2, Copy, Maximize, Minus, MonitorPlay, MoreHorizontal,
  PanelRightOpen, PenLine, Plus, Redo2, Search, Share2, Trash2, Undo2, WifiOff, X, Mic, Square, History, Printer, ScreenShare,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CanvasView, type CanvasHandle, type ToolId, type ToolOptions, type Viewport } from '../canvas-engine/CanvasView';
import { bounds, cloneEls, PX_PER_CM, scaleEl, translate, uid, withResolvedInk, type Board, type El, type GraphEl, type Page, type TextEl } from '../canvas-engine/model';
import { builderSeed } from '../teaching-tools/builder-ui';
import { parseCsv, wrapText } from '../teaching-tools/builders';
import { evaluate, formatNumber } from '../teaching-tools/math-engine';
import { parseCommand, stripWake, type Intent } from './commands';
import { mediaFiles } from './media-plus';
import { lastBoard } from './device-store';
import { printBoard } from './print';
import { recorderBus } from './recorder-bus';
import { SPEECH_LANG } from './speech';
import { CaptionsBar, useSpeech, VoicePanel, type LogEntry } from './voice';
import type { BoardApi } from '../canvas-engine/plugin';
import { PageThumb } from '../canvas-engine/render';
import { findShape } from '../canvas-engine/shapes';
import { inkHex, type InkChoice } from '../canvas-engine/surfaces';
import { ProtractorOverlay, RulerOverlay, rulerConstraint, type ProtractorState, type RulerState } from '../teaching-tools';
import { CompassOverlay, SetSquareOverlay, setSquareConstraint, type CompassState, type SetSquareState } from '../teaching-tools/instruments';
import { LessonPanelBody } from '../curriculum';
import { CopilotPanelBody } from '../ai-assistant';
import { Button, cx, Dialog, IconButton, Menu, Popover, ProtoTag, useMediaQuery, useToast } from '../ui';
import { FEATURES, type CategoryId } from '../../features';
import { LANGS, type Lang } from '../../i18n';
import { findLesson } from '../../prototype-data';
import { CategoryTray, Dock, type ToolsTab } from './dock';
import { FindDialog, MeetingDialog, ShareDialog, Shade, Spotlight } from './dialogs';
import { LibraryTab, PropertiesPanel, Sidebar, ToolboxTab, type SidebarTab } from './sidebar';
import { pendingLaunch, useNav, useStore, useT, type DensityPref, type ThemePref, type TraySide } from './store';
import { WidgetLayer, WIDGETS, type OpenWidget, type WidgetId } from './widgets';

export const lastPageByBoard = new Map<string, number>();
type Instrument = 'ruler' | 'protractor' | 'setsquare' | 'compass';
type Overlay = 'spotlight' | 'shade';
const KEYS: Record<string, ToolId> = { v: 'select', h: 'hand', p: 'pen', m: 'highlighter', l: 'laser', e: 'eraser', t: 'text', n: 'note', r: 'shape', d: 'measure' };
const TOOL_CATEGORY: Partial<Record<ToolId, CategoryId>> = { pen: 'draw', marker: 'draw', highlighter: 'draw', fading: 'draw', laser: 'draw', eraser: 'draw', fill: 'draw', text: 'text', note: 'text', shape: 'shapes', measure: 'tools' };
const TOOL_NAMES: Partial<Record<ToolId, string>> = { pen: 'Pen', highlighter: 'Highlighter', eraser: 'Eraser', laser: 'Laser pointer', select: 'Select', text: 'Text', note: 'Sticky note', hand: 'Pan' };
const fmtDur = (s: number) => (s % 60 === 0 ? `${s / 60} minute${s === 60 ? '' : 's'}` : s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`);

function useOnline() {
  const [on, setOn] = useState(() => navigator.onLine);
  useEffect(() => { const a = () => setOn(true), b = () => setOn(false); window.addEventListener('online', a); window.addEventListener('offline', b); return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); }; }, []);
  return on;
}

export function Workspace({ boardId }: { boardId: string }) {
  const { boards, updateBoard, importBoard, prefs, density, save } = useStore();
  const go = useNav();
  const toast = useToast();
  const t = useT();
  const online = useOnline();
  const board = boards.find((b) => b.id === boardId);

  const [pageIdx, setPageIdx] = useState(() => Math.min(lastPageByBoard.get(boardId) ?? 0, (board?.pages.length ?? 1) - 1));
  const [tool, setToolState] = useState<ToolId>('pen');
  const [cat, setCat] = useState<CategoryId | null>(null);
  const [ink, setInk] = useState<InkChoice>({ kind: 'slot', slot: 'default' });
  const [base, setBase] = useState<Omit<ToolOptions, 'color'>>({
    size: 5, shapeItem: findShape('square')!, fill: 'none', dash: false, notePaper: '#fde68a', color2: null, eraserSize: 14,
    text: { font: 'regular', size: 36, align: 'left', bold: false, italic: false, underline: false },
  });
  const [vp, setVp] = useState<Viewport>({ x: 0, y: 0, z: 1 });
  const [sidebar, setSidebar] = useState<SidebarTab | null>(() => (window.innerWidth >= 1280 ? 'properties' : null));
  const [presenting, setPresenting] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [ghost, setGhost] = useState<El[] | null>(null);
  const [ruler, setRuler] = useState<RulerState | null>(null);
  const [protractor, setProtractor] = useState<ProtractorState | null>(null);
  const [setSquare, setSetSquare] = useState<SetSquareState | null>(null);
  const [compass, setCompass] = useState<CompassState | null>(null);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [widgets, setWidgets] = useState<OpenWidget[]>([]);
  const [dialog, setDialog] = useState<null | 'share' | 'export' | 'meeting' | 'find' | 'clear' | 'delete-page'>(null);
  const [past, setPast] = useState<{ boardId: string; pages: Page[] }[]>([]);
  const [future, setFuture] = useState<{ boardId: string; pages: Page[] }[]>([]);
  const [bgAll, setBgAll] = useState(false);
  const [split, setSplit] = useState<{ boardId: string; pageIdx: number } | null>(null);
  const [activePane, setActivePane] = useState<'main' | 'split'>('main');
  const [pagesOpen, setPagesOpen] = useState(false);
  const [libQuery, setLibQuery] = useState('');
  const [toolsTab, setToolsTab] = useState<ToolsTab>('maths');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceLog, setVoiceLog] = useState<LogEntry[]>([]);
  const [captionLines, setCaptionLines] = useState<string[]>([]);
  const [captionsWanted, setCaptionsWanted] = useState(false);
  const dictId = useRef<string | null>(null);
  const speech = useSpeech(SPEECH_LANG[prefs.lang]);
  const fnRef = useRef({ startDictation: () => {}, startCaptions: () => {}, onHeard: (_t: string, _hf: boolean) => {}, onDictate: (_t: string) => {}, onCaption: (_t: string) => {} });
  // Speech errors during dictation or hands-free listening, when no panel is showing them.
  useEffect(() => { if (speech.error && !voiceOpen && !captionsWanted) toast(speech.error, 'danger'); }, [speech.error]); // eslint-disable-line react-hooks/exhaustive-deps
  const pdfRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const [aiState, setAiState] = useState(prefs.aiState);
  useEffect(() => setAiState(prefs.aiState), [prefs.aiState]);
  const canvasRef = useRef<CanvasHandle>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const wide = useMediaQuery('(min-width: 1280px)');
  const tabletUp = useMediaQuery('(min-width: 1024px)');
  const phone = !useMediaQuery('(min-width: 640px)');
  const side: Exclude<TraySide, 'auto'> = prefs.traySide === 'auto' ? (tabletUp ? 'left' : 'bottom') : prefs.traySide;
  const reachMode = density === 'panel';
  const vertical = side !== 'bottom';
  const tooltipSide = side === 'left' ? 'right' : side === 'right' ? 'left' : 'top';

  useEffect(() => { lastPageByBoard.set(boardId, pageIdx); }, [boardId, pageIdx]);
  useEffect(() => { if (board) lastBoard.set(boardId); }, [boardId, !!board]); // eslint-disable-line react-hooks/exhaustive-deps
  // Replay drawing: shows the page's items appearing in the order they were added.
  const [replay, setReplay] = useState<{ n: number; total: number } | null>(null);
  useEffect(() => {
    if (!replay) return;
    if (replay.n >= replay.total) { const t = window.setTimeout(() => setReplay(null), 1200); return () => window.clearTimeout(t); }
    const t = window.setTimeout(() => setReplay((r) => r && { ...r, n: r.n + 1 }), Math.max(120, Math.min(600, 6000 / replay.total)));
    return () => window.clearTimeout(t);
  }, [replay]);
  useEffect(() => { const tm = window.setTimeout(() => canvasRef.current?.fit(), 40); return () => window.clearTimeout(tm); }, [pageIdx, boardId, !!split]); // eslint-disable-line react-hooks/exhaustive-deps

  const page = board?.pages[pageIdx];
  const setTool = (tl: ToolId) => { setToolState(tl); if (tl !== 'select') setSelection([]); };

  /* ---------- Document edits (one undo stack across both panes) ---------- */
  const commitPagesFor = useCallback((bid: string, pages: Page[]) => {
    const b = boards.find((x) => x.id === bid); if (!b) return;
    setPast((p) => [...p.slice(-79), { boardId: bid, pages: b.pages }]); setFuture([]);
    updateBoard(bid, (x) => ({ ...x, pages }));
  }, [boards, updateBoard]);
  const commitPages = useCallback((pages: Page[]) => { if (board) commitPagesFor(board.id, pages); }, [board, commitPagesFor]);
  const commitElements = useCallback((els: El[]) => {
    if (!board) return;
    commitPages(board.pages.map((pg, i) => (i === pageIdx ? { ...pg, elements: els } : pg)));
  }, [board, pageIdx, commitPages]);
  const undo = () => {
    const last = past[past.length - 1]; if (!last) return; const b = boards.find((x) => x.id === last.boardId); if (!b) return;
    setPast(past.slice(0, -1)); setFuture((f) => [{ boardId: b.id, pages: b.pages }, ...f]); updateBoard(b.id, (x) => ({ ...x, pages: last.pages }));
    if (b.id === boardId) setPageIdx((i) => Math.min(i, last.pages.length - 1));
  };
  const redo = () => {
    const next = future[0]; if (!next) return; const b = boards.find((x) => x.id === next.boardId); if (!b) return;
    setFuture(future.slice(1)); setPast((p) => [...p, { boardId: b.id, pages: b.pages }]); updateBoard(b.id, (x) => ({ ...x, pages: next.pages }));
  };

  /* ---------- Pages ---------- */
  const addPage = () => { if (!board || !page) return; commitPages([...board.pages, { id: uid('p'), title: `Page ${board.pages.length + 1}`, pattern: page.pattern, surface: page.surface, elements: [] }]); setPageIdx(board.pages.length); };
  const duplicatePage = (i: number) => { if (!board) return; const src = board.pages[i]!; const copy: Page = { ...src, id: uid('p'), title: `${src.title || `Page ${i + 1}`} (copy)`, elements: cloneEls(src.elements) }; const pages = [...board.pages]; pages.splice(i + 1, 0, copy); commitPages(pages); setPageIdx(i + 1); toast('Page duplicated'); };
  const deletePage = (i: number) => { if (!board || board.pages.length < 2) return; commitPages(board.pages.filter((_, k) => k !== i)); setPageIdx((x) => Math.max(0, Math.min(x, board.pages.length - 2))); toast('Page deleted. Press Ctrl Z to undo.'); };
  const movePage = (i: number, d: -1 | 1) => { if (!board) return; const j = i + d; if (j < 0 || j >= board.pages.length) return; const pages = [...board.pages]; [pages[i], pages[j]] = [pages[j]!, pages[i]!]; commitPages(pages); setPageIdx(j); };
  const renamePage = (i: number, title: string) => { if (!board) return; updateBoard(board.id, (b) => ({ ...b, pages: b.pages.map((p, k) => (k === i ? { ...p, title } : p)) })); };

  /* ---------- Placing content from tool windows ---------- */
  const viewCentre = (): [number, number] => {
    const r = stageRef.current?.getBoundingClientRect(); if (!r) return [400, 300];
    return [(r.width / 2 - vp.x) / vp.z, (r.height / 2 - vp.y) / vp.z];
  };
  const place = (els: El[], label: string) => {
    if (!page || !els.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of els) { const b = bounds(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    const [cx, cy] = viewCentre();
    const moved = els.map((e) => withResolvedInk(translate(e, cx - (x0 + x1) / 2, cy - (y0 + y1) / 2), page.surface));
    commitElements([...page.elements, ...moved]);
    setSelection(moved.map((e) => e.id)); setToolState('select');
    toast(`${label} added to the page. Press Ctrl Z to undo.`, 'success');
  };
  const placeImage = (href: string, w: number, h: number, alt: string) => {
    const s = Math.min(1, 640 / Math.max(w, h));
    place([{ id: uid('img'), type: 'image', href, x: 0, y: 0, w: w * s, h: h * s, alt }], 'Picture');
  };
  const selectedText = page && selection.length === 1 ? (page.elements.find((e) => e.id === selection[0] && e.type === 'text') as TextEl | undefined)?.text ?? null : null;
  const color = page ? inkHex(ink, page.surface) : '#111827';
  const addPages = (pgs: { title: string; elements: El[] }[], label: string) => {
    if (!board || !page || !pgs.length) return;
    const at = pageIdx + 1;
    const made: Page[] = pgs.map((x) => ({ id: uid('p'), title: x.title, pattern: 'none', surface: page.surface, elements: x.elements.map((e) => withResolvedInk(e, page.surface)) }));
    const pages = [...board.pages]; pages.splice(at, 0, ...made); commitPages(pages); setPageIdx(at); setSelection([]);
    toast(`${label}: ${made.length === 1 ? 'a new page was' : `${made.length} pages were`} added. Press Ctrl Z to undo.`, 'success');
  };
  const api: BoardApi = { place, placeImage, addPages, ink: color, surface: page?.surface ?? 'paper', selectedText, online };

  /* ---------- Files from Insert ---------- */
  const importPdf = async (f: File) => {
    if (f.size > 40 * 1024 * 1024) { toast('That PDF is larger than 40 MB. Choose a smaller one.', 'danger'); return; }
    toast(`Reading “${f.name}”…`);
    try {
      const pdfjs = await import('pdfjs-dist');
      // Run pdf.js on the main thread (no separate worker file), which keeps the prototype a single file.
      (globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.min.mjs');
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
      const n = Math.min(doc.numPages, 30); const out: { title: string; elements: El[] }[] = [];
      for (let i = 1; i <= n; i++) {
        const pg = await doc.getPage(i); const vp1 = pg.getViewport({ scale: 1 }); const vp = pg.getViewport({ scale: 1400 / vp1.width });
        const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const ctx = c.getContext('2d')!; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        const w = 1000, h = (vp.height * 1000) / vp.width;
        out.push({ title: `${f.name.replace(/\.pdf$/i, '')} p.${i}`, elements: [{ id: uid('pdf'), type: 'image', href: c.toDataURL('image/jpeg', 0.85), x: 0, y: 0, w, h, alt: `${f.name}, page ${i}` }] });
      }
      addPages(out, `PDF “${f.name}”`);
      if (doc.numPages > 30) toast(`Only the first 30 of ${doc.numPages} pages were added.`);
    } catch (e) {
      toast((e as { name?: string }).name === 'PasswordException' ? 'That PDF is password-protected.' : 'That PDF could not be opened. It may be damaged.', 'danger');
    }
  };
  const openMedia = (f: File) => {
    const kind = f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : null;
    if (!kind) { toast('Choose a video or sound file (for example MP4, WebM, MP3 or WAV).', 'danger'); return; }
    const key = uid('media'); mediaFiles.set(key, { url: URL.createObjectURL(f), name: f.name, kind }); openWidget('player', key);
  };
  /* Draw on your screen: capture the screen, a window or a tab as a picture on a new page, to annotate. */
  const captureScreen = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) { toast('This browser cannot capture the screen. Use a current Chrome or Edge.', 'danger'); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const v = document.createElement('video'); v.srcObject = stream; v.muted = true; await v.play();
      await new Promise((r) => window.setTimeout(r, 300));
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0);
      stream.getTracks().forEach((t) => t.stop());
      const w = 1200, h = (c.height * 1200) / Math.max(1, c.width);
      addPages([{ title: 'Screen capture', elements: [{ id: uid('cap'), type: 'image', href: c.toDataURL('image/jpeg', 0.88), x: 0, y: 0, w, h, alt: 'Screen capture' }] }], 'Screen capture');
    } catch (e) {
      const n = (e as DOMException).name;
      toast(n === 'NotAllowedError' ? 'Screen capture was cancelled or is blocked here.' : 'This browser or environment cannot capture the screen. It works in the app in Chrome and Edge.', 'danger');
    }
  };
  const importCsv = async (f: File) => {
    const rows = parseCsv(await f.text()).slice(0, 20).map((r) => r.slice(0, 10));
    if (!rows.length) { toast('That file has no rows.', 'danger'); return; }
    builderSeed.cells = rows; openWidget('builder', `table:csv${Date.now()}`);
  };

  const openWidget = (id: WidgetId, param?: string) => {
    setWidgets((ws) => {
      const existing = ws.find((w) => w.id === id);
      const z = Math.max(0, ...ws.map((w) => w.z)) + 1;
      if (existing) return ws.map((w) => (w.id === id ? { ...w, param: param ?? w.param, min: false, z } : w));
      // Open fully inside the canvas area: right-aligned, clear of a docked sidebar, cascading.
      const scale = density === 'panel' ? 1.25 : density === 'comfortable' ? 1.06 : 1;
      const w = Math.min(WIDGETS[id].width * scale, window.innerWidth - 16);
      const rightEdge = window.innerWidth - (sidebar && wide ? (reachMode ? 440 : 380) + 36 : 24);
      const n = ws.length, x = Math.max(12, rightEdge - w - n * 28), y = 72 + n * 28;
      return [...ws, { key: uid('w'), id, param, x: phone ? 0 : x, y, min: false, z }];
    });
    if (!tabletUp) setCat(null);
  };
  const toggleInstrument = (i: Instrument) => {
    const [cx, cy] = viewCentre();
    if (i === 'ruler') setRuler((r) => (r ? null : { x: cx - 300, y: cy + 40, angle: 0, length: 600 }));
    if (i === 'protractor') setProtractor((p) => (p ? null : { x: cx, y: cy + 140, arm: Math.PI / 3 }));
    if (i === 'setsquare') setSetSquare((s) => (s ? null : { x: cx - 160, y: cy + 160, angle: 0, size: 320, kind: '45' }));
    if (i === 'compass') setCompass((c) => (c ? null : { cx, cy, r: 3 * PX_PER_CM, a: 0, mode: 'draw' }));
  };

  const toggleSplit = () => {
    if (split) { setSplit(null); setActivePane('main'); return; }
    if (!board) return;
    const other = board.pages.length > 1 ? { boardId: board.id, pageIdx: pageIdx === 0 ? 1 : 0 } : { boardId: boards.find((b) => b.id !== board.id)?.id ?? board.id, pageIdx: 0 };
    setSplit(other); setActivePane('split');
  };

  /* ---------- One dispatcher for the dock, the Toolbox and the inventory ---------- */
  const launch = (spec: string) => {
    const [kind, arg = '', ...rest] = spec.split(':') as [string, string, ...string[]];
    const param = rest.length ? rest.join(':') : undefined;
    switch (kind) {
      case 'tool': setTool(arg as ToolId); if (arg === 'measure') setToolsTab('geometry'); setCat(arg === 'select' ? null : TOOL_CATEGORY[arg as ToolId] ?? null); break;
      case 'tray': setCat(arg as CategoryId); break;
      case 'voice':
        if (arg === 'commands') setVoiceOpen(true);
        if (arg === 'dictate') fnRef.current.startDictation();
        if (arg === 'captions') fnRef.current.startCaptions();
        if (!tabletUp) setCat(null);
        break;
      case 'shapes': setTool('shape'); setCat('shapes'); break;
      case 'instrument': toggleInstrument(arg as Instrument); break;
      case 'widget': openWidget(arg as WidgetId, param); break;
      case 'overlay': setOverlays((o) => (o.includes(arg as Overlay) ? o.filter((x) => x !== arg) : [...o, arg as Overlay])); if (!tabletUp) setCat(null); break;
      case 'dialog': setDialog(arg as 'share' | 'meeting' | 'find'); break;
      case 'sidebar': setSidebar(arg as SidebarTab); setCat(null); break;
      case 'route': go(arg === 'settings' ? { name: 'settings' } : arg === 'library' ? { name: 'library' } : { name: 'home' }); break;
      case 'action':
        if (arg === 'clear') setDialog('clear');
        if (arg === 'image') fileRef.current?.click();
        if (arg === 'pdf') pdfRef.current?.click();
        if (arg === 'media') mediaRef.current?.click();
        if (arg === 'csv') csvRef.current?.click();
        if (arg.startsWith('remove-') && page) {
          const kinds: Record<string, El['type'][]> = { 'remove-drawing': ['stroke'], 'remove-text': ['text', 'note'], 'remove-shapes': ['shape', 'solid', 'line'] };
          const k = kinds[arg] ?? []; const n = page.elements.filter((e) => k.includes(e.type)).length;
          if (!n) toast('There is nothing of that kind on this page.');
          else { commitElements(page.elements.filter((e) => !k.includes(e.type))); setSelection([]); toast(`Removed ${n} item${n === 1 ? '' : 's'}. Press Ctrl Z to undo.`); }
        }
        if (arg === 'replay' && page) { if (!page.elements.length) toast('This page is empty: there is nothing to replay.'); else { setReplay({ n: 0, total: page.elements.length }); setSelection([]); setCat(null); } }
        if (arg === 'print' && board) { if (!printBoard(board)) toast('This browser blocked printing here. Open the prototype in its own tab and try again.', 'danger'); }
        if (arg === 'screen') void captureScreen();
        if (arg === 'present') { setPresenting(true); setSidebar(null); setCat(null); setTool('pen'); }
        if (arg === 'split') toggleSplit();
        if (arg === 'pages') setPagesOpen(true);
        break;
    }
  };
  useEffect(() => {
    if (!pendingLaunch.featureId) return;
    const f = FEATURES.find((x) => x.id === pendingLaunch.featureId); pendingLaunch.featureId = null;
    if (f?.launch) { const spec = f.launch; window.setTimeout(() => launch(spec), 120); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcuts (ignored while typing)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement;
      if (tg.closest('input, textarea, select, [contenteditable="true"], [role="dialog"][aria-modal="true"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); setDialog('find'); return; }
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setVoiceOpen((o) => !o); return; }
      if (mod && e.key.toLowerCase() === 'd' && selection.length && page) { e.preventDefault(); const copies = cloneEls(page.elements.filter((x) => selection.includes(x.id)), 24, 24); commitElements([...page.elements, ...copies]); setSelection(copies.map((c) => c.id)); return; }
      if (mod) return;
      if (e.key === 'Escape') { if (presenting) setPresenting(false); else if (cat) setCat(null); else setSelection([]); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length && page) { commitElements(page.elements.filter((el) => !selection.includes(el.id))); setSelection([]); return; }
      if (e.key === ']' || e.key === 'PageDown') { setPageIdx((i) => Math.min((board?.pages.length ?? 1) - 1, i + 1)); return; }
      if (e.key === '[' || e.key === 'PageUp') { setPageIdx((i) => Math.max(0, i - 1)); return; }
      const tl = KEYS[e.key.toLowerCase()]; if (tl) { setTool(tl); if (tl === 'shape') setCat('shapes'); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const svgToWorld = useCallback((cx: number, cy: number): [number, number] => {
    const r = stageRef.current!.getBoundingClientRect();
    return [(cx - r.left - vp.x) / vp.z, (cy - r.top - vp.y) / vp.z];
  }, [vp]);

  const lesson = findLesson(board?.lessonId);
  const suggestion = useMemo(() => {
    if (!page) return undefined;
    const words = page.elements.map((e) => ('text' in e ? e.text : '')).join(' ').toLowerCase();
    if (/fraction|\d\/\d/.test(words)) return { text: 'This page is about equivalent fractions. Four practice questions, easiest first, would check understanding before the exit ticket.', action: 'practice' as const };
    if (page.elements.some((e) => e.type === 'custom' && e.customType === 'teaching-tools/function-graph')) return { text: 'There is a graph on this page. An explanation of where it crosses the x-axis could support the next step.', action: 'explain' as const };
    if (page.elements.length > 6) return { text: 'This page has a lot on it. A short summary could become the lesson notes.', action: 'summary' as const };
    return { text: 'A worked example beside your drawing can model the method before students try.', action: 'example' as const };
  }, [page]);

  if (!board || !page) {
    return (
      <div className="h-full grid place-items-center p-6 text-center">
        <div className="grid gap-3 justify-items-center"><h1 className="text-2xl">Board not found</h1><p className="text-ink-2">It may have been deleted.</p><Button variant="primary" onClick={() => go({ name: 'home' })}>Go to boards</Button></div>
      </div>
    );
  }

  const opts: ToolOptions = { ...base, color, snap: prefs.snap, palmErase: prefs.palmErase };
  const selectedEls = page.elements.filter((e) => selection.includes(e.id));
  const patchEl = (id: string, patch: Partial<El>) => commitElements(page.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as El) : e)));
  const setOpts = (o: Partial<Omit<ToolOptions, 'color' | 'text'>> & { text?: Partial<ToolOptions['text']> }) => {
    setBase((b) => ({ ...b, ...o, text: { ...b.text, ...(o.text ?? {}) } }));
    if (o.text && selectedEls.length === 1 && selectedEls[0]!.type === 'text') patchEl(selectedEls[0]!.id, o.text as Partial<El>);
  };
  const onInk = (c: InkChoice) => {
    setInk(c);
    const hex = inkHex(c, page.surface);
    if (selectedEls.length) commitElements(page.elements.map((e) => (!selection.includes(e.id) ? e : e.type === 'stroke' || e.type === 'text' ? { ...e, color: hex } : e.type === 'shape' || e.type === 'solid' || e.type === 'line' ? { ...e, stroke: hex } : e)));
  };
  const resizeEl = (id: string, wCm: number, hCm: number) => {
    const el = page.elements.find((e) => e.id === id); if (!el) return; const b = bounds(el);
    const sx = (Math.max(0.2, wCm) * PX_PER_CM) / Math.max(1, b.w), sy = (Math.max(0.2, hCm) * PX_PER_CM) / Math.max(1, b.h);
    commitElements(page.elements.map((e) => (e.id === id ? scaleEl(el, sx, sy, b.x, b.y) : e)));
  };
  const arrange = (dir: 'front' | 'back') => { const sel = page.elements.filter((e) => selection.includes(e.id)), rest = page.elements.filter((e) => !selection.includes(e.id)); commitElements(dir === 'front' ? [...rest, ...sel] : [...sel, ...rest]); };
  const duplicateSel = () => { const copies = cloneEls(selectedEls, 24, 24); commitElements([...page.elements, ...copies]); setSelection(copies.map((c) => c.id)); };
  const removeSel = () => { commitElements(page.elements.filter((e) => !selection.includes(e.id))); setSelection([]); };
  const setBackground = (patch: Partial<Pick<Page, 'surface' | 'pattern'>>) => commitPages(board.pages.map((pg, i) => (bgAll || i === pageIdx ? { ...pg, ...patch } : pg)));
  const constrain = (start: [number, number]) => (ruler ? rulerConstraint(ruler)(start) : null) ?? (setSquare ? setSquareConstraint(setSquare)(start) : null);
  const activeInstruments = [ruler && 'ruler', protractor && 'protractor', setSquare && 'setsquare', compass && 'compass'].filter(Boolean) as string[];

  /* ---------- Voice and typed commands ---------- */
  const exec = (it: Intent): [boolean, string] => {
    switch (it.kind) {
      case 'help': setVoiceOpen(true); return [true, 'Try “start screen recording”, “set a timer for 5 minutes”, “open fractions”, “next page”, “red pen”, “what is 15 percent of 80”.'];
      case 'record': openWidget('record'); recorderBus.send(it.op);
        return [true, { start: 'Starting screen recording. If the browser asks, choose what to share.', stop: 'Stopping the recording.', pause: 'Pausing the recording.', resume: 'Resuming the recording.' }[it.op]];
      case 'timer': openWidget('timer', `start:${it.seconds}`); return [true, `Timer started for ${fmtDur(it.seconds)}.`];
      case 'page':
        if (it.op === 'next') { if (pageIdx >= board.pages.length - 1) return [false, 'This is the last page.']; setPageIdx(pageIdx + 1); return [true, `Page ${pageIdx + 2}.`]; }
        if (it.op === 'prev') { if (pageIdx === 0) return [false, 'This is the first page.']; setPageIdx(pageIdx - 1); return [true, `Page ${pageIdx}.`]; }
        if (it.op === 'new') { addPage(); return [true, `Added page ${board.pages.length + 1}.`]; }
        if (it.op === 'duplicate') { duplicatePage(pageIdx); return [true, 'Page duplicated.']; }
        if (!it.n || it.n < 1 || it.n > board.pages.length) return [false, `There is no page ${it.n}. This board has ${board.pages.length}.`];
        setPageIdx(it.n - 1); return [true, `Page ${it.n}.`];
      case 'undo': if (!past.length) return [false, 'Nothing to undo.']; undo(); return [true, 'Undone.'];
      case 'redo': if (!future.length) return [false, 'Nothing to redo.']; redo(); return [true, 'Redone.'];
      case 'clear': setDialog('clear'); return [true, 'Asking before clearing the page.'];
      case 'tool': setTool(it.tool); if (it.color) setInk({ kind: 'slot', slot: it.color }); return [true, `${it.color && it.color !== 'default' ? `${it.color[0]!.toUpperCase()}${it.color.slice(1)} ` : ''}${(TOOL_NAMES[it.tool] ?? it.tool).toLowerCase()} selected.`.replace(/^./, (c) => c.toUpperCase())];
      case 'zoom': if (it.op === 'in') canvasRef.current?.zoomBy(1.2); else if (it.op === 'out') canvasRef.current?.zoomBy(1 / 1.2); else canvasRef.current?.fit(); return [true, it.op === 'fit' ? 'Fitted the page.' : `Zoomed ${it.op}.`];
      case 'background': setBackground({ ...(it.surface ? { surface: it.surface } : {}), ...(it.pattern ? { pattern: it.pattern } : {}) }); return [true, `Background: ${it.surface ?? (it.pattern === 'none' ? 'plain' : it.pattern === 'music-staff' ? 'music staff' : it.pattern)}.`];
      case 'write': place([{ id: uid('t'), type: 'text', x: 0, y: base.text.size, text: wrapText(it.text, 900, base.text.size), size: base.text.size, color, font: base.text.font }], 'Text'); return [true, `Wrote “${it.text}”.`];
      case 'note': place([{ id: uid('n'), type: 'note', x: 0, y: 0, w: 220, h: 180, text: it.text, paper: base.notePaper, ink: '#1f2937' }], 'Sticky note'); return [true, `Added a note: “${it.text}”.`];
      case 'calc': { const r = evaluate(it.expr); if (!r.ok) return [false, `I could not work out “${it.spoken}”.`]; const res = formatNumber(r.value); const shown = it.expr.replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\s+/g, ' ');
        place([{ id: uid('t'), type: 'text', x: 0, y: 40, text: `${shown} = ${res}`, size: 40, color, font: 'regular' }], 'Answer'); return [true, `${it.spoken} = ${res}`]; }
      case 'graph': { if (!evaluate(it.expr, { x: 1.3 }).ok) return [false, 'I could not read that function.'];
        const g: GraphEl = { id: uid('g'), type: 'custom', customType: 'teaching-tools/function-graph', x: 0, y: 0, w: 480, h: 480, expr: it.expr, xRange: [-10, 10], yRange: [-10, 10] };
        place([g], 'Graph'); return [true, `Graph of y = ${it.expr}.`]; }
      case 'split': toggleSplit(); return [true, split ? 'Split screen closed.' : 'Split screen opened.'];
      case 'present': if (it.on) { launch('action:present'); return [true, 'Teach mode on.']; } setPresenting(false); return [true, 'Teach mode off.'];
      case 'close-windows': if (!widgets.length) return [false, 'No tool windows are open.']; setWidgets([]); return [true, 'Closed all tool windows.'];
      case 'search': openWidget('search', it.q); return [true, `Search ready for “${it.q}”. Press Search to open Google.`];
      case 'dictate': if (it.on) { fnRef.current.startDictation(); return [true, 'Dictation on.']; } speech.stop(); return [true, 'Dictation off.'];
      case 'captions': if (it.on) { fnRef.current.startCaptions(); return [true, 'Captions on.']; } speech.stop(); setCaptionsWanted(false); return [true, 'Captions off.'];
      case 'launch': launch(it.spec); return [true, `Opening ${it.label}.`];
    }
  };
  const runCommand = (text: string, voice: boolean) => {
    const it = parseCommand(text);
    const [ok, reply] = it ? exec(it) : [false, `I did not recognise “${text}”. Say or type “help” for examples.`];
    setVoiceLog((l) => [...l.slice(-19), { heard: text, reply, ok, voice }]);
    if (!voiceOpen) toast(reply, ok ? 'neutral' : 'danger');
  };
  const listenFor = (mode: 'command' | 'handsfree') => speech.start(mode, (t) => fnRef.current.onHeard(t, mode === 'handsfree'), SPEECH_LANG.en);
  fnRef.current = {
    startDictation: () => { dictId.current = null; setCaptionsWanted(false); speech.start('dictation', (t) => fnRef.current.onDictate(t)); toast('Dictation is on: speak, and your words appear on the page.'); },
    startCaptions: () => { setCaptionLines([]); setCaptionsWanted(true); speech.start('captions', (t) => fnRef.current.onCaption(t)); },
    onHeard: (t, handsFree) => { const cmd = stripWake(t, handsFree); if (cmd) runCommand(cmd, true); },
    onDictate: (t) => {
      if (/^(stop|end) dictation$/i.test(t.trim())) { speech.stop(); return; }
      const cur = dictId.current ? (page.elements.find((e) => e.id === dictId.current && e.type === 'text') as TextEl | undefined) : undefined;
      const said = t.charAt(0).toUpperCase() + t.slice(1);
      if (cur) { patchEl(cur.id, { text: wrapText(`${cur.text.replace(/\n/g, ' ')} ${said}`, 900, cur.size) } as Partial<El>); return; }
      const id = uid('dict'); dictId.current = id;
      place([{ id, type: 'text', x: 0, y: base.text.size, text: wrapText(said, 900, base.text.size), size: base.text.size, color, font: base.text.font }], 'Dictation');
    },
    onCaption: (t) => setCaptionLines((l) => [...l.slice(-4), t]),
  };

  /* ---------- Layout ---------- */
  const g = { top: 'calc(env(safe-area-inset-top, 0px) + 12px)', left: 'max(12px, env(safe-area-inset-left, 0px))', right: 'max(12px, env(safe-area-inset-right, 0px))', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' };
  const sideW = reachMode ? 440 : 380;
  const docked = !!sidebar && wide && !presenting;
  const rightOffset = docked && side !== 'right' ? `${sideW + 24}px` : g.right;
  const leftOffset = docked && side === 'right' ? `${sideW + 24}px` : g.left;
  // The canvas area: full width, or shortened by a docked sidebar; split screen halves what is left.
  const areaLeft = docked && side === 'right' ? sideW + 12 : 0;
  const areaRight = docked && side !== 'right' ? sideW + 12 : 0;
  const mainStyle: React.CSSProperties = split ? { left: areaLeft, right: `calc(${areaRight}px + (100% - ${areaLeft + areaRight}px) / 2)` } : { left: areaLeft, right: areaRight };
  const splitStyle: React.CSSProperties = { left: `calc(${areaLeft}px + (100% - ${areaLeft + areaRight}px) / 2)`, right: areaRight };

  const pageNav = (
    <div className="tray flex items-center gap-1 p-1.5 pointer-events-auto">
      <IconButton label="Previous page" shortcut="[" disabled={pageIdx === 0} onClick={() => setPageIdx(pageIdx - 1)}><ChevronLeft /></IconButton>
      <Popover.Root open={pagesOpen} onOpenChange={setPagesOpen}>
        <Popover.Trigger asChild>
          <button type="button" className="btn btn-ghost btn-sm tabular" aria-label={`${t('top.pages')}: ${pageIdx + 1} of ${board.pages.length}. Manage pages`}>{pageIdx + 1} / {board.pages.length}<ChevronDown /></button>
        </Popover.Trigger>
        <Popover.Content side="top" className="w-[min(640px,calc(100vw-24px))]">
          <div className="flex items-center justify-between mb-2"><span className="font-semibold text-sm">{t('top.pages')}</span><span className="text-xs text-ink-3">[ and ] move between pages</span></div>
          <ol className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3 max-h-[52vh] overflow-auto scroll-thin p-1">
            {board.pages.map((pg, i) => (
              <li key={pg.id} className="grid gap-1">
                <button type="button" onClick={() => { setPageIdx(i); setPagesOpen(false); }} aria-current={i === pageIdx} aria-label={`Go to page ${i + 1}: ${pg.title}`}
                  className={cx('block rounded-md overflow-hidden border-2 aspect-[16/10]', i === pageIdx ? 'border-primary' : 'border-line')}>
                  <PageThumb page={pg} idPrefix={`nav-${pg.id}`} className="w-full h-full block" />
                </button>
                <input aria-label={`Title of page ${i + 1}`} className="input !min-h-0 h-7 text-xs px-1.5" value={pg.title} onChange={(e) => renamePage(i, e.target.value)} />
                <div className="flex justify-between">
                  <IconButton label="Move earlier" disabled={i === 0} onClick={() => movePage(i, -1)}><ArrowUp /></IconButton>
                  <IconButton label="Move later" disabled={i === board.pages.length - 1} onClick={() => movePage(i, 1)}><ArrowDown /></IconButton>
                  <IconButton label="Duplicate page" onClick={() => duplicatePage(i)}><Copy /></IconButton>
                  <IconButton label="Delete page" disabled={board.pages.length < 2} onClick={() => { setPageIdx(i); setPagesOpen(false); setDialog('delete-page'); }}><Trash2 /></IconButton>
                </div>
              </li>
            ))}
            <li><button type="button" onClick={() => { addPage(); setPagesOpen(false); }} className="grid place-items-center w-full aspect-[16/10] rounded-md border-2 border-dashed border-line-strong text-ink-2 hover:bg-surface-2"><span className="grid justify-items-center text-xs font-semibold"><Plus className="w-5 h-5" />Add page</span></button></li>
          </ol>
        </Popover.Content>
      </Popover.Root>
      <IconButton label="Next page" shortcut="]" disabled={pageIdx === board.pages.length - 1} onClick={() => setPageIdx(pageIdx + 1)}><ChevronRight /></IconButton>
      {!presenting && <IconButton label="Add page" onClick={addPage}><Plus /></IconButton>}
    </div>
  );
  const zoomTray = (
    <div className="tray flex items-center gap-0.5 p-1.5 pointer-events-auto">
      <IconButton label="Zoom out" onClick={() => canvasRef.current?.zoomBy(1 / 1.2)}><Minus /></IconButton>
      <button type="button" className="btn btn-ghost btn-sm tabular w-[62px] px-0" onClick={() => canvasRef.current?.reset()} aria-label="Reset zoom to 100%">{Math.round(vp.z * 100)}%</button>
      <IconButton label="Zoom in" onClick={() => canvasRef.current?.zoomBy(1.2)}><Plus /></IconButton>
      <IconButton label="Fit page content" onClick={() => canvasRef.current?.fit()}><Maximize /></IconButton>
    </div>
  );
  const actionTray = (
    <div className="tray flex items-center gap-1 p-1.5 pointer-events-auto">
      <IconButton label={t('top.undo')} shortcut="Ctrl Z" disabled={!past.length} onClick={undo}><Undo2 /></IconButton>
      <IconButton label={t('top.redo')} shortcut="Ctrl Shift Z" disabled={!future.length} onClick={redo}><Redo2 /></IconButton>
      <span className="w-px h-6 bg-line mx-0.5" aria-hidden="true" />
      {!phone && <IconButton label={t('top.find')} shortcut="Ctrl F" onClick={() => setDialog('find')}><Search /></IconButton>}
      {!phone && <IconButton label={t('top.split')} active={!!split} aria-pressed={!!split} onClick={toggleSplit}><Columns2 /></IconButton>}
      <IconButton label="Voice and commands" shortcut="Ctrl K" active={voiceOpen || !!speech.mode} aria-pressed={voiceOpen} onClick={() => setVoiceOpen(!voiceOpen)}><Mic /></IconButton>
      <IconButton label="Sidebar: properties, toolbox, library, Copilot" active={!!sidebar} aria-pressed={!!sidebar} onClick={() => setSidebar(sidebar ? null : 'properties')}><PanelRightOpen /></IconButton>
      <Button size="sm" variant="secondary" icon={<Share2 />} onClick={() => setDialog('share')} aria-label={t('top.share')}>{phone ? '' : t('top.share')}</Button>
      <Button variant="primary" size="sm" icon={<MonitorPlay />} onClick={() => launch('action:present')} aria-label={t('top.teach')}>{phone ? '' : t('top.teach')}</Button>
      <BoardMenu onFind={() => setDialog('find')} onSplit={toggleSplit} split={!!split} phone={phone} onAction={(x) => launch(`action:${x}`)} />
    </div>
  );

  const sidebarEl = sidebar && !presenting && (
    <SidebarFrame reach={reachMode} side={side === 'right' ? 'left' : 'right'} width={sideW} overlay={!wide} onClose={() => setSidebar(null)}>
      <Sidebar tab={sidebar} setTab={setSidebar} onClose={() => setSidebar(null)}
        properties={<PropertiesPanel page={page} pageIdx={pageIdx} selected={selectedEls} surface={page.surface} patch={patchEl} resize={resizeEl}
          arrange={arrange} duplicate={duplicateSel} remove={removeSel} background={setBackground} bgAll={bgAll} setBgAll={setBgAll} renamePage={(tt) => renamePage(pageIdx, tt)} />}
        toolbox={<ToolboxTab onLaunch={(s) => { launch(s); if (!wide) setSidebar(null); }} onOpenFull={() => go({ name: 'toolbox' })} />}
        library={<LibraryTab query={libQuery} setQuery={setLibQuery} onOpenBoard={(id) => go({ name: 'board', id })} onOpenReader={(rid) => go({ name: 'reader', resourceId: rid, boardId: board.id })}
          lessonPanel={<LessonPanelBody lessonId={board.lessonId} onOpenLibrary={() => go({ name: 'library', lessonId: board.lessonId })} onOpenReader={(rid) => go({ name: 'reader', resourceId: rid, boardId: board.id })} />} />}
        copilot={<CopilotPanelBody state={aiState} onRetry={() => setAiState('ready')} suggestion={suggestion}
          context={{ board: board.title, page: page.title || `Page ${pageIdx + 1}`, selection: selection.length, lesson: lesson?.lesson.title }}
          onPreview={setGhost}
          onApply={(els) => { commitElements([...page.elements, ...els.map((e) => withResolvedInk({ ...e, id: uid('el') }, page.surface))]); toast(`Added ${els.length} items. Press Ctrl Z to undo.`, 'success'); }} />}
      />
    </SidebarFrame>
  );

  return (
    <div className="relative h-full overflow-hidden bg-bg" data-presenting={presenting || undefined}>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" aria-label="Choose an image"
        onChange={(e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
          if (f.size > 15 * 1024 * 1024) { toast('That image is larger than 15 MB. Choose a smaller one.', 'danger'); return; }
          const rd = new FileReader();
          rd.onload = () => { const src = String(rd.result); const im = new Image(); im.onload = () => placeImage(src, im.naturalWidth, im.naturalHeight, f.name); im.onerror = () => toast('That file could not be read as an image.', 'danger'); im.src = src; };
          rd.readAsDataURL(f);
        }} />
      <input ref={pdfRef} type="file" accept="application/pdf,.pdf" className="sr-only" aria-label="Choose a PDF" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importPdf(f); }} />
      <input ref={mediaRef} type="file" accept="video/*,audio/*" className="sr-only" aria-label="Choose a video or sound file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) openMedia(f); }} />
      <input ref={csvRef} type="file" accept=".csv,.tsv,text/csv" className="sr-only" aria-label="Choose a CSV file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importCsv(f); }} />
      <div ref={stageRef} className="absolute inset-y-0" style={mainStyle}>
        <CanvasView ref={canvasRef} page={replay ? { ...page, elements: page.elements.slice(0, replay.n) } : page} tool={replay ? 'hand' : tool} options={opts} penOnly={prefs.penOnly} viewport={vp} onViewport={setVp}
          onCommit={commitElements} selection={selection} onSelection={setSelection} ghost={ghost ?? undefined} presenting={presenting}
          onActivate={() => setActivePane('main')} onToolDone={() => setToolState('select')} label={split ? 'Left canvas' : 'Board page'}
          constrainStroke={ruler || setSquare ? constrain : undefined}
          worldOverlay={<>
            {ruler && <RulerOverlay r={ruler} z={vp.z} onChange={setRuler} svgToWorld={svgToWorld} />}
            {protractor && <ProtractorOverlay p={protractor} z={vp.z} onChange={setProtractor} svgToWorld={svgToWorld} />}
            {setSquare && <SetSquareOverlay s={setSquare} z={vp.z} onChange={setSetSquare} toWorld={svgToWorld} />}
            {compass && <CompassOverlay c={compass} z={vp.z} onChange={setCompass} toWorld={svgToWorld} inkColor={color} inkSize={base.size}
              onArc={(pts) => commitElements([...page.elements, { id: uid('arc'), type: 'stroke', tool: 'pen', color, size: base.size, points: pts }])} />}
          </>} />
        {split && <span className={cx('absolute inset-0 pointer-events-none border-4', activePane === 'main' ? 'border-[var(--c-primary)]' : 'border-transparent')} aria-hidden="true" />}
      </div>
      {split && (
        <div className="absolute inset-y-0 border-l-2 border-line" style={splitStyle}>
          <SplitPane target={split} setTarget={setSplit} boards={boards} tool={tool} base={base} ink={ink} penOnly={prefs.penOnly} active={activePane === 'split'}
            onActivate={() => setActivePane('split')} onCommit={(bid, i, els) => { const b = boards.find((x) => x.id === bid); if (b) commitPagesFor(bid, b.pages.map((p, k) => (k === i ? { ...p, elements: els } : p))); }}
            onClose={() => { setSplit(null); setActivePane('main'); }} />
        </div>
      )}

      {/* Top-left: identity and status */}
      {!presenting && (
        <div className="absolute flex items-center gap-2 pointer-events-none max-w-[calc(50%-24px)]" style={{ top: g.top, left: leftOffset, zIndex: 20 }}>
          <div className="tray flex items-center gap-1 p-1.5 pointer-events-auto min-w-0">
            <IconButton label="Back to boards" onClick={() => go({ name: 'home' })}><ArrowLeft /></IconButton>
            <BoardTitle board={board} onRename={(tt) => updateBoard(board.id, (b) => ({ ...b, title: tt }))} />
            {!online && <span className="badge badge-warning mr-1" role="status"><WifiOff />{t('status.offline')}</span>}
            {!phone && online && (save === 'unavailable'
              ? <span className="badge badge-warning mr-1 hidden lg:inline-flex" title="This browser blocks storage here, so changes last only until the page is closed">Not saved on this device</span>
              : <span className="badge badge-success mr-1 hidden lg:inline-flex" role="status" title="Boards are kept in this browser on this device. Saving to an account needs the backend (A1-T4).">{save === 'saving' ? 'Saving…' : t('status.saved')}</span>)}
          </div>
        </div>
      )}
      {/* Top-right actions (move to the bottom reach zone on flat panels) */}
      {!presenting && !reachMode && (
        <div className="absolute pointer-events-none" style={{ top: phone ? `calc(${g.top} + 60px)` : g.top, right: rightOffset, zIndex: 20 }}>{actionTray}</div>
      )}

      {/* Dock + category tray */}
      <div className={cx('absolute flex gap-2 pointer-events-none', vertical ? 'items-start' : 'left-1/2 -translate-x-1/2 flex-col-reverse items-center max-w-[calc(100%-24px)]')}
        style={{ zIndex: 22, ...(vertical ? { top: `calc(${g.top} + ${phone ? 112 : 64}px)`, bottom: `calc(${g.bottom} + 64px)`, ...(side === 'left' ? { left: g.left, flexDirection: 'row' } : { right: g.right, flexDirection: 'row-reverse' }) } : { bottom: `calc(${g.bottom} + ${phone ? 0 : 64}px)` }) }}>
        <Dock vertical={vertical} tooltipSide={tooltipSide} tool={tool} setTool={(tl) => setTool(tl)} open={cat} setOpen={setCat} presenting={presenting}
          onToolbox={() => { setSidebar('toolbox'); setCat(null); }} />
        {cat && !presenting && (
          <CategoryTray cat={cat} vertical={vertical} tooltipSide={tooltipSide} onClose={() => setCat(null)} tool={tool} setTool={setTool} surface={page.surface}
            ink={ink} onInk={onInk} opts={opts} setOpts={setOpts} launch={launch} activeInstruments={activeInstruments} activeOverlays={overlays}
            editingText={selectedEls.length === 1 && selectedEls[0]!.type === 'text'} api={api} toolsTab={toolsTab} setToolsTab={setToolsTab} />
        )}
      </div>

      {/* Bottom: pages, zoom (flat panel: actions in reach) */}
      <div className="absolute flex items-end gap-2 pointer-events-none flex-wrap"
        style={{ zIndex: 20, bottom: side === 'bottom' && phone ? `calc(${g.bottom} + 84px)` : g.bottom, left: vertical && side === 'left' ? `calc(${g.left} + 88px)` : leftOffset, right: rightOffset, justifyContent: reachMode ? 'space-between' : 'center' }}>
        {presenting ? (
          <div className="w-full flex justify-between items-end">
            <BigNav label="Previous page" disabled={pageIdx === 0} onClick={() => setPageIdx(pageIdx - 1)}><ChevronLeft /></BigNav>
            <div className="flex gap-2 items-center">{pageNav}<Button variant="secondary" icon={<X />} onClick={() => setPresenting(false)} className="pointer-events-auto shadow-md">Exit teach mode</Button></div>
            <BigNav label="Next page" disabled={pageIdx === board.pages.length - 1} onClick={() => setPageIdx(pageIdx + 1)}><ChevronRight /></BigNav>
          </div>
        ) : (<>{!phone && zoomTray}{pageNav}{reachMode && actionTray}</>)}
      </div>

      {replay && (
        <div className="absolute left-1/2 -translate-x-1/2 pointer-events-none" style={{ top: `calc(${g.top} + ${phone ? 120 : 64}px)`, zIndex: 41 }}>
          <div className="tray pointer-events-auto flex items-center gap-3 pl-3 pr-1.5 py-1.5" role="status">
            <span className="text-sm font-semibold">Replaying the page</span><span className="text-sm text-ink-3 tabular">{replay.n} / {replay.total}</span>
            <Button size="sm" onClick={() => setReplay(null)}>Stop</Button>
          </div>
        </div>
      )}
      {voiceOpen && !presenting && (
        <div className="absolute left-1/2 -translate-x-1/2 pointer-events-none flex justify-center" style={{ top: `calc(${g.top} + ${phone ? 120 : 64}px)`, zIndex: 40 }}>
          <VoicePanel speech={speech} log={voiceLog} onCommand={(t) => runCommand(t, false)} onClose={() => { setVoiceOpen(false); if (speech.mode === 'command') speech.stop(); }} onListen={listenFor}
            langNote={prefs.lang === 'en' ? null : 'Commands are understood in English. Dictation and captions use the interface language.'} />
        </div>
      )}
      {(speech.mode === 'dictation' || speech.mode === 'handsfree') && (
        <div className="absolute left-1/2 -translate-x-1/2 pointer-events-none" style={{ bottom: `calc(${g.bottom} + 72px)`, zIndex: 41 }}>
          <div className="tray pointer-events-auto flex items-center gap-2 pl-3 pr-1.5 py-1.5 max-w-[min(640px,calc(100vw-24px))]" role="status">
            <span className="w-2.5 h-2.5 rounded-full bg-danger animate-pulse flex-none" aria-hidden="true" />
            <span className="text-sm font-semibold flex-none">{speech.mode === 'dictation' ? 'Dictating' : 'Listening for “Board, …”'}</span>
            <span className="text-sm text-ink-3 truncate">{speech.interim}</span>
            <Button size="sm" icon={<Square />} onClick={() => speech.stop()}>Stop</Button>
          </div>
        </div>
      )}
      {(speech.mode === 'captions' || (captionsWanted && speech.error)) && (
        <div className="absolute flex justify-center pointer-events-none" style={{ bottom: `calc(${g.bottom} + ${presenting ? 110 : 72}px)`, left: presenting ? g.left : leftOffset, right: presenting ? g.right : rightOffset, zIndex: 41 }}>
          <CaptionsBar lines={captionLines} interim={speech.mode === 'captions' ? speech.interim : ''} error={speech.mode === 'captions' ? '' : speech.error} onStop={() => { speech.stop(); setCaptionsWanted(false); }} />
        </div>
      )}
      <WidgetLayer open={widgets} setOpen={setWidgets} ctx={{ api, open: openWidget, boardTitle: board.title, searchNotebooks: (q) => { setLibQuery(q); setSidebar('library'); } }} />
      {overlays.includes('spotlight') && <Spotlight onClose={() => setOverlays((o) => o.filter((x) => x !== 'spotlight'))} />}
      {overlays.includes('shade') && <Shade onClose={() => setOverlays((o) => o.filter((x) => x !== 'shade'))} />}
      {sidebarEl}

      <ShareDialog open={dialog === 'share' || dialog === 'export'} onOpenChange={(o) => !o && setDialog(null)} board={board} pageIdx={pageIdx} initialTab={dialog === 'export' ? 'export' : 'share'}
        getSvg={() => stageRef.current?.querySelector('svg[role=application]') ?? null}
        onImport={(b) => { const nb = importBoard(b); toast(`Opened “${nb.title}”`, 'success'); }} onPresent={() => launch('action:present')} />
      <MeetingDialog open={dialog === 'meeting'} onOpenChange={(o) => !o && setDialog(null)} online={online} />
      <FindDialog open={dialog === 'find'} onOpenChange={(o) => !o && setDialog(null)} board={board}
        onGo={(i, id) => { setPageIdx(i); setToolState('select'); setSelection([id]); window.setTimeout(() => { const el = board.pages[i]!.elements.find((e) => e.id === id); if (el) canvasRef.current?.centreOn(bounds(el)); }, 80); }} />
      <Dialog open={dialog === 'clear'} onOpenChange={(o) => !o && setDialog(null)} title={`Clear “${page.title || `Page ${pageIdx + 1}`}”?`} description={`Removes all ${page.elements.length} items on this page. You can undo it.`}
        footer={<><Button onClick={() => setDialog(null)}>Keep page</Button><Button variant="danger" icon={<Trash2 />} onClick={() => { commitElements([]); setSelection([]); setDialog(null); toast('Page cleared. Press Ctrl Z to undo.'); }}>Clear page</Button></>} />
      <Dialog open={dialog === 'delete-page'} onOpenChange={(o) => !o && setDialog(null)} title={`Delete page ${pageIdx + 1}?`} description={`“${page.title}” and its ${page.elements.length} items. You can undo it.`}
        footer={<><Button onClick={() => setDialog(null)}>Keep page</Button><Button variant="danger" icon={<Trash2 />} onClick={() => { deletePage(pageIdx); setDialog(null); }}>Delete page</Button></>} />
    </div>
  );
}

/* ---------------- Split screen: a second canvas with its own page and zoom ---------------- */
function SplitPane({ target, setTarget, boards, tool, base, ink, penOnly, active, onActivate, onCommit, onClose }: {
  target: { boardId: string; pageIdx: number }; setTarget: (t: { boardId: string; pageIdx: number }) => void; boards: Board[];
  tool: ToolId; base: Omit<ToolOptions, 'color'>; ink: InkChoice; penOnly: boolean; active: boolean;
  onActivate: () => void; onCommit: (boardId: string, pageIdx: number, els: El[]) => void; onClose: () => void;
}) {
  const board = boards.find((b) => b.id === target.boardId) ?? boards[0]!;
  const idx = Math.min(target.pageIdx, board.pages.length - 1);
  const page = board.pages[idx]!;
  const [vp, setVp] = useState<Viewport>({ x: 0, y: 0, z: 1 });
  const [sel, setSel] = useState<string[]>([]);
  const ref = useRef<CanvasHandle>(null);
  useEffect(() => { const tm = window.setTimeout(() => ref.current?.fit(), 40); return () => window.clearTimeout(tm); }, [board.id, idx]);
  return (
    <div className="absolute inset-0">
      <CanvasView ref={ref} page={page} tool={tool} options={{ ...base, color: inkHex(ink, page.surface) }} penOnly={penOnly} viewport={vp} onViewport={setVp}
        onCommit={(els) => onCommit(board.id, idx, els)} selection={sel} onSelection={setSel} onActivate={onActivate} label="Right canvas" />
      <span className={cx('absolute inset-0 pointer-events-none border-4', active ? 'border-[var(--c-primary)]' : 'border-transparent')} aria-hidden="true" />
      <div className="absolute top-3 left-3 right-3 flex justify-center pointer-events-none" style={{ zIndex: 21 }}>
        <div className="tray flex items-center gap-1 p-1.5 pointer-events-auto max-w-full">
          <label className="sr-only" htmlFor="split-board">Board in the right canvas</label>
          <select id="split-board" className="input !min-h-0 h-9 max-w-[190px] text-sm" value={board.id} onChange={(e) => setTarget({ boardId: e.target.value, pageIdx: 0 })}>
            {boards.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
          </select>
          <IconButton label="Previous page (right canvas)" disabled={idx === 0} onClick={() => setTarget({ boardId: board.id, pageIdx: idx - 1 })}><ChevronLeft /></IconButton>
          <span className="text-xs tabular px-1">{idx + 1} / {board.pages.length}</span>
          <IconButton label="Next page (right canvas)" disabled={idx === board.pages.length - 1} onClick={() => setTarget({ boardId: board.id, pageIdx: idx + 1 })}><ChevronRight /></IconButton>
          <IconButton label="Close split screen" onClick={onClose}><X /></IconButton>
        </div>
      </div>
      {!active && <span className="absolute bottom-4 left-1/2 -translate-x-1/2 badge pointer-events-none">Tap to work here</span>}
    </div>
  );
}

function BigNav({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick}
      className="pointer-events-auto tray grid place-items-center disabled:opacity-30 [&>svg]:w-8 [&>svg]:h-8" style={{ width: 'calc(var(--tool) * 1.6)', height: 'calc(var(--tool) * 1.6)' }}>
      {children}
    </button>
  );
}

function BoardTitle({ board, onRename }: { board: Board; onRename: (t: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(board.title);
  useEffect(() => setV(board.title), [board.title]);
  if (editing) return (
    <input id="board-title" autoFocus aria-label="Board title" className="input !min-h-0 h-9 w-[min(260px,40vw)] font-semibold" value={v}
      onChange={(e) => setV(e.target.value)} onBlur={() => { onRename(v.trim() || board.title); setEditing(false); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setV(board.title); setEditing(false); } }} />
  );
  return <button type="button" onClick={() => setEditing(true)} title="Rename board" className="px-2 h-9 rounded-sm hover:bg-surface-2 font-semibold text-sm truncate max-w-[min(300px,36vw)] text-left">{board.title}</button>;
}

function BoardMenu({ onFind, onSplit, split, phone, onAction }: { onFind: () => void; onSplit: () => void; split: boolean; phone: boolean; onAction: (a: 'replay' | 'print' | 'screen') => void }) {
  const { prefs, setPref } = useStore();
  return (
    <Menu.Root>
      <Menu.Trigger asChild><button type="button" className="icon-btn" aria-label="More options"><MoreHorizontal /></button></Menu.Trigger>
      <Menu.Content className="max-h-[70dvh] overflow-auto">
        {phone && <><Menu.Item onSelect={onFind}><Search />Find on board</Menu.Item><Menu.Item onSelect={onSplit}><Columns2 />{split ? 'Close split screen' : 'Split screen'}</Menu.Item><Menu.Separator /></>}
        <Menu.Item onSelect={() => onAction('replay')}><History />Replay drawing</Menu.Item>
        <Menu.Item onSelect={() => onAction('print')}><Printer />Print or save as PDF</Menu.Item>
        <Menu.Item onSelect={() => onAction('screen')}><ScreenShare />Draw on a screen capture</Menu.Item>
        <Menu.Separator />
        <Menu.Label>App appearance</Menu.Label>
        <Menu.RadioGroup value={prefs.theme} onValueChange={(v) => setPref('theme', v as ThemePref)}>
          <Menu.RadioItem value="light">Light</Menu.RadioItem><Menu.RadioItem value="dark">Dark</Menu.RadioItem><Menu.RadioItem value="system">Auto (match device)</Menu.RadioItem>
        </Menu.RadioGroup>
        <Menu.Separator /><Menu.Label>Device</Menu.Label>
        <Menu.RadioGroup value={prefs.density} onValueChange={(v) => setPref('density', v as DensityPref)}>
          <Menu.RadioItem value="auto">Automatic</Menu.RadioItem><Menu.RadioItem value="compact">Laptop</Menu.RadioItem><Menu.RadioItem value="comfortable">Tablet</Menu.RadioItem><Menu.RadioItem value="panel">Interactive flat panel</Menu.RadioItem>
        </Menu.RadioGroup>
        <Menu.Separator /><Menu.Label>Language</Menu.Label>
        <Menu.RadioGroup value={prefs.lang} onValueChange={(v) => setPref('lang', v as Lang)}>{LANGS.map((l) => <Menu.RadioItem key={l.id} value={l.id}>{l.label}</Menu.RadioItem>)}</Menu.RadioGroup>
        <Menu.Separator /><Menu.Label>Input</Menu.Label>
        <Menu.Item onSelect={(e) => { e.preventDefault(); setPref('penOnly', !prefs.penOnly); }}><PenLine />Draw with stylus only<span className="ml-auto">{prefs.penOnly && <Check className="!text-primary" />}</span></Menu.Item>
        <Menu.Label>Dock position</Menu.Label>
        <Menu.RadioGroup value={prefs.traySide} onValueChange={(v) => setPref('traySide', v as TraySide)}>
          <Menu.RadioItem value="auto">Automatic</Menu.RadioItem><Menu.RadioItem value="left">Left</Menu.RadioItem><Menu.RadioItem value="right">Right</Menu.RadioItem><Menu.RadioItem value="bottom">Bottom</Menu.RadioItem>
        </Menu.RadioGroup>
        <Menu.Separator /><Menu.Item disabled><ProtoTag>Prototype</ProtoTag><span className="text-xs">Changes stay in this browser tab</span></Menu.Item>
      </Menu.Content>
    </Menu.Root>
  );
}

function SidebarFrame({ reach, side, width, overlay, onClose, children }: { reach: boolean; side: 'left' | 'right'; width: number; overlay: boolean; onClose: () => void; children: ReactNode }) {
  const phone = !useMediaQuery('(min-width: 640px)');
  if (phone) {
    return (
      <>
        <div className="absolute inset-0 bg-scrim fade-in" style={{ zIndex: 29 }} onClick={onClose} aria-hidden="true" />
        <div className="absolute inset-x-0 bottom-0 rounded-t-xl overflow-hidden shadow-lg border-t border-line slide-in-up flex flex-col bg-surface"
          style={{ zIndex: 30, height: 'min(80dvh, 720px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          <div className="flex justify-center pt-2 flex-none" aria-hidden="true"><span className="w-10 h-1.5 rounded-full bg-line-strong" /></div>
          <div className="flex-1 min-h-0">{children}</div>
        </div>
      </>
    );
  }
  return (
    <aside aria-label="Sidebar" className={cx('absolute tray overflow-hidden slide-in-right flex flex-col', overlay && 'shadow-lg')}
      style={{ zIndex: 30, width: `min(${width}px, calc(100vw - 96px))`, [side]: 'max(12px, env(safe-area-inset-right, 0px))', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)', top: reach ? '28%' : 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
      {children}
    </aside>
  );
}
