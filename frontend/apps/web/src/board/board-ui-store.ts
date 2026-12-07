import type { SidebarTabId } from '@cat/contracts';
import { create } from 'zustand';
import type { DockTrayId, ToolsTabId } from '../catalogue/catalogue';

/**
 * Ephemeral UI state of the board screen (CLAUDE.md §4 state placement): which tray, sidebar tab,
 * command bar and page list are open, and where the dock sits. Never server data, never document state.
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

export interface BoardUiState {
  openTray: DockTrayId | null;
  toolsTab: ToolsTabId;
  /** null follows the screen: open beside the canvas on wide screens, closed otherwise. */
  sidebarOpen: boolean | null;
  sidebarTab: SidebarTabId;
  commandBarOpen: boolean;
  /** The page list in the page bar (A1-T14), also opened from the catalogue. */
  pageListOpen: boolean;
  dockSide: DockSidePreference;
  /** False when the browser refused to store the dock position (it still applies for this visit). */
  dockSidePersisted: boolean;

  toggleTray: (tray: DockTrayId) => void;
  openTrayAt: (tray: DockTrayId) => void;
  closeTray: () => void;
  setToolsTab: (tab: ToolsTabId) => void;
  setSidebarOpen: (open: boolean) => void;
  showSidebarTab: (tab: SidebarTabId) => void;
  setSidebarTab: (tab: SidebarTabId) => void;
  setCommandBarOpen: (open: boolean) => void;
  setPageListOpen: (open: boolean) => void;
  setDockSide: (side: DockSidePreference) => void;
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
    pageListOpen: false,
    dockSide: readDockSide(),
    dockSidePersisted: true,
  } satisfies Partial<BoardUiState>;
}

export const useBoardUi = create<BoardUiState>()((set) => ({
  ...initialState(),
  toggleTray: (tray) => set((s) => ({ openTray: s.openTray === tray ? null : tray })),
  openTrayAt: (tray) => set({ openTray: tray }),
  closeTray: () => set({ openTray: null }),
  setToolsTab: (toolsTab) => set({ toolsTab }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  showSidebarTab: (sidebarTab) => set({ sidebarTab, sidebarOpen: true }),
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),
  setCommandBarOpen: (commandBarOpen) => set({ commandBarOpen }),
  setPageListOpen: (pageListOpen) => set({ pageListOpen }),
  setDockSide: (dockSide) => set({ dockSide, dockSidePersisted: writeDockSide(dockSide) }),
}));

/** Test seam: back to the initial state, re-reading the stored dock position. */
export function resetBoardUi(): void {
  useBoardUi.setState(initialState());
}
