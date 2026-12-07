import { create } from 'zustand';

/**
 * Floating tool windows (A1-T6): open, raise, move, minimise and close, always inside the board
 * area. UI state only (CLAUDE.md §4); what a window shows comes from its `kind`. Settings and the
 * external services (A1-T10) are shell kinds; teaching-tool windows join in the A4 tasks.
 */
export type WindowKind =
  | 'settings'
  | 'youtube'
  | 'search'
  | 'translate'
  | 'meeting'
  | 'shapes'
  | 'background'
  | 'insert-format'
  | 'find';

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}

export interface ToolWindowState extends Point {
  id: string;
  kind: WindowKind;
  title: string;
  width: number;
  /** Stacking order; the most recently focused window is on top. */
  z: number;
  minimised: boolean;
  /** Element id that gets focus back when the window closes. */
  returnFocusId?: string;
  /** Text the content opens with (for example a link from a typed command). */
  initial?: string;
  /** Bumped when the window is reopened with new `initial` text, so the content starts again. */
  revision: number;
}

export interface OpenWindowSpec {
  id: string;
  kind: WindowKind;
  title: string;
  /** Preferred width in CSS px; narrowed to fit the board area. */
  width: number;
  returnFocusId?: string;
  initial?: string;
}

/** Space a new window reserves until it has been measured: its title bar. */
export const TITLE_BAR_ESTIMATE = 56;
const CASCADE = 24;
const TOP = 88;
const MARGIN = 12;

/** Keeps a window of `size` fully inside `bounds` (or at its top-left when it is larger). */
export function clampPosition(pos: Point, size: Size, bounds: Size): Point {
  const clamp = (v: number, max: number) => Math.round(Math.min(Math.max(v, 0), Math.max(0, max)));
  return {
    x: clamp(pos.x, bounds.width - size.width),
    y: clamp(pos.y, bounds.height - size.height),
  };
}

interface WindowStore {
  windows: ToolWindowState[];
  topZ: number;
  /** Opens a window, or raises and restores it when it is already open. */
  open: (spec: OpenWindowSpec, bounds: Size) => void;
  focus: (id: string) => void;
  move: (id: string, to: Point, size: Size, bounds: Size) => void;
  setMinimised: (id: string, minimised: boolean) => void;
  close: (id: string) => void;
}

export const useWindows = create<WindowStore>()((set) => ({
  windows: [],
  topZ: 0,

  open: (spec, bounds) =>
    set((s) => {
      const z = s.topZ + 1;
      if (s.windows.some((w) => w.id === spec.id)) {
        return {
          topZ: z,
          windows: s.windows.map((w) => {
            if (w.id !== spec.id) return w;
            const { initial } = spec;
            return initial !== undefined && initial !== w.initial
              ? { ...w, z, minimised: false, initial, revision: w.revision + 1 }
              : { ...w, z, minimised: false };
          }),
        };
      }
      const width = Math.max(0, Math.min(spec.width, bounds.width - 2 * MARGIN));
      const n = s.windows.length;
      const at = clampPosition(
        { x: (bounds.width - width) / 2 + n * CASCADE, y: TOP + n * CASCADE },
        { width, height: TITLE_BAR_ESTIMATE },
        bounds,
      );
      return {
        topZ: z,
        windows: [...s.windows, { ...spec, ...at, width, z, minimised: false, revision: 0 }],
      };
    }),

  focus: (id) =>
    set((s) => {
      const target = s.windows.find((w) => w.id === id);
      if (!target || target.z === s.topZ) return s;
      const z = s.topZ + 1;
      return { topZ: z, windows: s.windows.map((w) => (w.id === id ? { ...w, z } : w)) };
    }),

  move: (id, to, size, bounds) =>
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, ...clampPosition(to, size, bounds) } : w,
      ),
    })),

  setMinimised: (id, minimised) =>
    set((s) => ({ windows: s.windows.map((w) => (w.id === id ? { ...w, minimised } : w)) })),

  close: (id) => set((s) => ({ windows: s.windows.filter((w) => w.id !== id) })),
}));

/** Test seam: closes every window. */
export function resetWindows(): void {
  useWindows.setState({ windows: [], topZ: 0 });
}
