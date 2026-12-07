import type { SidebarTabId } from '@cat/contracts';
import { create } from 'zustand';
import type { DockTrayId, ToolsTabId } from '../catalogue/catalogue';
import type { ReplaySession } from './canvas/replay';

/**
 * Ephemeral UI state of the board screen (CLAUDE.md §4 state placement): which tray, sidebar tab
 * and command bar are open, and where the dock sits. Never server data, never document state.
 * Only the dock position is remembered, per browser, with guarded storage access.
 */
export type DockSidePreference = 'auto' | 'left' | 'right' | 'bottom';
export const DOCK_SIDE_PREFERENCES: readonly DockSidePreference[] = [
  'auto',
  'left',
  'right',
  'bottom',
];

export const DOCK_STORAGE_KEY = 'cat.ui.board';

/** A File menu job that takes a moment, shown while it runs (A1-T14). */
export type FileTask = 'print' | 'export' | 'save-file' | 'open-file';

export interface BoardUiState {
  openTray: DockTrayId | null;
  toolsTab: ToolsTabId;
  /** null follows the screen: open beside the canvas on wide screens, closed otherwise. */
  sidebarOpen: boolean | null;
  sidebarTab: SidebarTabId;
  commandBarOpen: boolean;
  dockSide: DockSidePreference;
  /** False when the browser refused to store the dock position (it still applies for this visit). */
  dockSidePersisted: boolean;
  /**
   * Replay drawing in progress (A1-T14): the canvas shows the page item by item through its
   * view-only display filter. A handle on the canvas, not data: nothing about it is saved.
   */
  replay: ReplaySession | null;
  fileMenuOpen: boolean;
  fileTask: FileTask | null;

  toggleTray: (tray: DockTrayId) => void;
  openTrayAt: (tray: DockTrayId) => void;
  closeTray: () => void;
  setToolsTab: (tab: ToolsTabId) => void;
  setSidebarOpen: (open: boolean) => void;
  showSidebarTab: (tab: SidebarTabId) => void;
  setSidebarTab: (tab: SidebarTabId) => void;
  setCommandBarOpen: (open: boolean) => void;
  setDockSide: (side: DockSidePreference) => void;
  /**
   * Shows `session`'s bar, closing the tray, the command bar and the File menu; null stops the
   * replay. A replay that is replaced or stopped is ended, so the canvas draws everything again.
   */
  setReplay: (session: ReplaySession | null) => void;
  setFileMenuOpen: (open: boolean) => void;
  setFileTask: (task: FileTask | null) => void;
}

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function readDockSide(): DockSidePreference {
  try {
    const raw = storage()?.getItem(DOCK_STORAGE_KEY);
    const value = raw ? (JSON.parse(raw) as { dockSide?: unknown }).dockSide : undefined;
    return DOCK_SIDE_PREFERENCES.includes(value as DockSidePreference)
      ? (value as DockSidePreference)
      : 'auto';
  } catch {
    return 'auto';
  }
}

function writeDockSide(dockSide: DockSidePreference): boolean {
  try {
    const s = storage();
    if (!s) return false;
    s.setItem(DOCK_STORAGE_KEY, JSON.stringify({ dockSide }));
    return true;
  } catch {
    return false;
  }
}

function initialState() {
  return {
    openTray: null,
    toolsTab: 'maths',
    sidebarOpen: null,
    sidebarTab: 'properties',
    commandBarOpen: false,
    dockSide: readDockSide(),
    dockSidePersisted: true,
    replay: null,
    fileMenuOpen: false,
    fileTask: null,
  } satisfies Partial<BoardUiState>;
}

export const useBoardUi = create<BoardUiState>()((set, get) => ({
  ...initialState(),
  toggleTray: (tray) => set((s) => ({ openTray: s.openTray === tray ? null : tray })),
  openTrayAt: (tray) => set({ openTray: tray }),
  closeTray: () => set({ openTray: null }),
  setToolsTab: (toolsTab) => set({ toolsTab }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  showSidebarTab: (sidebarTab) => set({ sidebarTab, sidebarOpen: true }),
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),
  setCommandBarOpen: (commandBarOpen) => set({ commandBarOpen }),
  setDockSide: (dockSide) => set({ dockSide, dockSidePersisted: writeDockSide(dockSide) }),
  setReplay: (replay) => {
    const previous = get().replay;
    if (previous === replay) return;
    previous?.end();
    set(
      replay
        ? { replay, openTray: null, commandBarOpen: false, fileMenuOpen: false }
        : { replay: null },
    );
  },
  setFileMenuOpen: (fileMenuOpen) => set({ fileMenuOpen }),
  setFileTask: (fileTask) => set({ fileTask }),
}));

/** Test seam: back to the initial state, re-reading the stored dock position. */
export function resetBoardUi(): void {
  useBoardUi.getState().replay?.end();
  useBoardUi.setState(initialState());
}
