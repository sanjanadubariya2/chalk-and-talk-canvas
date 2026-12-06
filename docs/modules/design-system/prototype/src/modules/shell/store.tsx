/**
 * Prototype shell state. In production:
 *  - prefs (theme, density, tray side, pen-only) -> Zustand UI store in apps/web + @cat/ui theme provider
 *  - boards -> TanStack Query against /boards (server state); the document -> engine store
 * Here everything is in memory. Only per-viewer preferences use localStorage, wrapped in try/catch.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clearBoards, loadBoards, saveBoards } from './device-store';
import { initialBoards } from '../../prototype-data';
import { translate, type Lang, type StrKey } from '../../i18n';
import { uid, type Board, type Page, type Pattern, type Surface } from '../canvas-engine/model';

/** App appearance only. Chalkboard is a page surface (board content), never an app theme. */
export type ThemePref = 'system' | 'light' | 'dark';
export type DensityPref = 'auto' | 'compact' | 'comfortable' | 'panel';
export type TraySide = 'auto' | 'left' | 'right' | 'bottom';
export type AiState = 'ready' | 'not-configured' | 'error';

export interface Prefs {
  theme: ThemePref;
  density: DensityPref;
  traySide: TraySide;
  penOnly: boolean;        // touch pans, only the stylus draws
  aiState: AiState;        // prototype switch for reviewing panel states
  emptyHome: boolean;      // prototype switch for reviewing the first-run state
  lang: Lang;              // interface language
  lowPower: boolean;       // fewer effects for older panels
  snap: boolean;           // items snap to the page grid when moved or drawn
  palmErase: boolean;      // the side of a hand rubs out on touch screens
  easyRead: boolean;       // plainer UI text: more spacing, no italics
  highContrast: boolean;   // stronger borders, darker secondary text, thicker focus rings
  reduceMotion: boolean;   // stops animations and moving effects
}
const DEFAULT_PREFS: Prefs = { theme: 'system', density: 'auto', traySide: 'auto', penOnly: false, aiState: 'ready', emptyHome: false, lang: 'en', lowPower: false, snap: false, palmErase: true, easyRead: false, highContrast: false, reduceMotion: false };
const KEY = 'cat-proto-prefs-v1';

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) };
      // Earlier prototype builds stored 'chalkboard' as an app theme; it is now a page surface.
      if (!['system', 'light', 'dark'].includes(p.theme)) p.theme = 'system';
      return p;
    }
  } catch { /* storage unavailable */ }
  return DEFAULT_PREFS;
}

interface Store {
  prefs: Prefs;
  setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void;
  density: Exclude<DensityPref, 'auto'>;
  boards: Board[];
  createBoard: (o: { title: string; pattern: Pattern; surface: Surface; lessonId?: string; subject?: string }) => Board;
  updateBoard: (id: string, fn: (b: Board) => Board) => void;
  deleteBoard: (id: string) => void;
  /** Adds a board read from a .board.json file (fresh id, so it never overwrites). */
  importBoard: (b: Board) => Board;
  /** Boards are read from this device before the first board opens. */
  ready: boolean;
  save: 'saved' | 'saving' | 'unavailable';
  clearSaved: () => Promise<void>;
}
const Ctx = createContext<Store | null>(null);
export const useStore = () => { const s = useContext(Ctx); if (!s) throw new Error('StoreProvider missing'); return s; };

function autoDensity(): Exclude<DensityPref, 'auto'> {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const w = window.innerWidth;
  if (coarse && w >= 1600) return 'panel';   // interactive flat panel
  if (coarse) return 'comfortable';          // tablet / touch laptop
  return 'compact';
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [boards, setBoards] = useState<Board[]>(initialBoards);
  const [ready, setReady] = useState(false);
  const [save, setSave] = useState<Store['save']>('saved');
  const loaded = useRef(false);
  // Read saved boards once; fall back to the sample boards on a first visit or when storage is blocked.
  useEffect(() => {
    loadBoards().then((b) => { if (b && b.length) setBoards(b); }).catch(() => setSave('unavailable')).finally(() => { loaded.current = true; setReady(true); });
  }, []);
  useEffect(() => {
    if (!loaded.current || save === 'unavailable') return;
    setSave('saving');
    const t = window.setTimeout(() => { saveBoards(boards).then(() => setSave('saved')).catch(() => setSave('unavailable')); }, 500);
    return () => window.clearTimeout(t);
  }, [boards]); // eslint-disable-line react-hooks/exhaustive-deps
  const clearSaved = useCallback(async () => { try { await clearBoards(); } catch { /* ignore */ } setBoards(initialBoards()); }, []);
  const [auto, setAuto] = useState(autoDensity);

  useEffect(() => { const on = () => setAuto(autoDensity()); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  const density = prefs.density === 'auto' ? auto : prefs.density;

  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'system') root.removeAttribute('data-cat-theme'); else root.setAttribute('data-cat-theme', prefs.theme);
    root.setAttribute('data-density', density);
    root.setAttribute('lang', prefs.lang);
    if (prefs.lowPower) root.setAttribute('data-low-power', ''); else root.removeAttribute('data-low-power');
    for (const [k, on] of [['data-easy-read', prefs.easyRead], ['data-high-contrast', prefs.highContrast], ['data-reduce-motion', prefs.reduceMotion]] as const) {
      if (on) root.setAttribute(k, ''); else root.removeAttribute(k);
    }
  }, [prefs.theme, density, prefs.lang, prefs.lowPower, prefs.easyRead, prefs.highContrast, prefs.reduceMotion]);

  const setPref = useCallback(<K extends keyof Prefs>(k: K, v: Prefs[K]) => {
    setPrefs((p) => { const n = { ...p, [k]: v }; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; });
  }, []);

  const createBoard: Store['createBoard'] = useCallback((o) => {
    const page: Page = { id: uid('p'), title: 'Page 1', pattern: o.pattern, surface: o.surface, elements: [] };
    const b: Board = { id: uid('b'), title: o.title || 'Untitled board', subject: o.subject ?? 'General', updatedAt: new Date().toISOString(), lessonId: o.lessonId, pages: [page] };
    setBoards((s) => [b, ...s]);
    return b;
  }, []);
  const updateBoard = useCallback((id: string, fn: (b: Board) => Board) => {
    setBoards((s) => s.map((b) => (b.id === id ? { ...fn(b), updatedAt: new Date().toISOString() } : b)));
  }, []);
  const deleteBoard = useCallback((id: string) => setBoards((s) => s.filter((b) => b.id !== id)), []);
  const importBoard = useCallback((b: Board) => { const nb = { ...b, id: uid('b'), updatedAt: new Date().toISOString() }; setBoards((s) => [nb, ...s]); return nb; }, []);

  const value = useMemo(() => ({ prefs, setPref, density, boards, createBoard, updateBoard, deleteBoard, importBoard, ready, save, clearSaved }), [prefs, setPref, density, boards, createBoard, updateBoard, deleteBoard, importBoard, ready, save, clearSaved]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* ---------- Hash routing ----------
 * Production uses React Router (ADR-010) with /boards, /boards/:id, /courses, /lessons/:id.
 * The prototype routes on plain hash names so it also works when shared as a single file.
 */
export type Route =
  | { name: 'start' }
  | { name: 'home' }
  | { name: 'board'; id: string }
  | { name: 'library'; lessonId?: string; tab?: 'courses' | 'catalogue' }
  | { name: 'reader'; resourceId: string; boardId?: string }
  | { name: 'review'; section?: string }
  | { name: 'toolbox'; category?: string }
  | { name: 'settings' };

export function parseHash(h: string): Route {
  const s = h.replace(/^#/, '');
  if (s.startsWith('board-')) return { name: 'board', id: s.slice(6) };
  if (s.startsWith('lesson-')) return { name: 'library', lessonId: s.slice(7) };
  if (s === 'catalogue') return { name: 'library', tab: 'catalogue' };
  if (s === 'library') return { name: 'library' };
  if (s.startsWith('reader-')) { const [rid, bid] = s.slice(7).split('--on--'); return { name: 'reader', resourceId: rid ?? '', boardId: bid }; }
  if (s.startsWith('review')) return { name: 'review', section: s.slice(7) || undefined };
  if (s.startsWith('toolbox')) return { name: 'toolbox', category: s.slice(8) || undefined };
  if (s === 'settings') return { name: 'settings' };
  if (s === 'home') return { name: 'home' };
  // First access (no address): straight to a canvas, not the boards dashboard.
  return { name: 'start' };
}
export function routeHash(r: Route): string {
  switch (r.name) {
    case 'start': return '';
    case 'home': return '#home';
    case 'board': return `#board-${r.id}`;
    case 'library': return r.lessonId ? `#lesson-${r.lessonId}` : r.tab === 'catalogue' ? '#catalogue' : '#library';
    case 'reader': return `#reader-${r.resourceId}${r.boardId ? `--on--${r.boardId}` : ''}`;
    case 'review': return r.section ? `#review-${r.section}` : '#review';
    case 'toolbox': return r.category ? `#toolbox-${r.category}` : '#toolbox';
    case 'settings': return '#settings';
  }
}
export function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => { const on = () => setRoute(parseHash(location.hash)); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const go = useCallback((r: Route) => { location.hash = routeHash(r); }, []);
  return [route, go];
}
const NavCtx = createContext<(r: Route) => void>(() => {});
export const NavProvider = NavCtx.Provider;
export const useNav = () => useContext(NavCtx);

export function relTime(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); if (d < 14) return `${d} days ago`;
  return new Date(iso).toLocaleDateString();
}

/** Interface string in the current language (prototype coverage: navigation, dock, sidebar). */
export function useT() {
  const { prefs } = useStore();
  return (key: StrKey) => translate(prefs.lang, key);
}

/** Pending launch request: lets the Toolbox page open a board with a tool already running. */
export const pendingLaunch: { featureId: string | null } = { featureId: null };
