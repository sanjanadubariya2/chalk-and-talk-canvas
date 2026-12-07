import { useWindows, type Size, type WindowKind } from './window-store';

/** The id of the element that bounds the tool windows (the board area). */
export const BOARD_AREA_ID = 'board-area';

function boardBounds(): Size {
  const rect = document.getElementById(BOARD_AREA_ID)?.getBoundingClientRect();
  return rect && rect.width > 0
    ? { width: rect.width, height: rect.height }
    : { width: window.innerWidth, height: window.innerHeight };
}

/** Title and preferred width of each shell window. */
export const SHELL_WINDOWS: Record<WindowKind, { title: string; width: number }> = {
  settings: { title: 'Settings', width: 440 },
  youtube: { title: 'YouTube video', width: 560 },
  search: { title: 'Google search', width: 420 },
  translate: { title: 'Translate', width: 420 },
  meeting: { title: 'Join a meeting', width: 420 },
  shapes: { title: 'Shapes', width: 380 },
  background: { title: 'Page background', width: 400 },
  'insert-format': { title: 'Insert a table or diagram', width: 420 },
  find: { title: 'Find on board', width: 380 },
};

export interface OpenShellWindowOptions {
  /** Element id that gets focus back when the window closes. */
  returnFocusId?: string;
  /** Text the window opens with, such as a link from a typed command. */
  initial?: string;
}

/**
 * Opens (or raises) the single window of `kind`. Focus returns to `returnFocusId` when it closes.
 * Reopening with new `initial` text starts the content again with that text.
 */
export function openShellWindow(kind: WindowKind, options: OpenShellWindowOptions = {}): void {
  // An open window is raised and focused; a new one focuses itself when it mounts.
  document.querySelector<HTMLElement>(`[data-window-id="${kind}"]`)?.focus();
  useWindows.getState().open(
    {
      id: kind,
      kind,
      ...SHELL_WINDOWS[kind],
      ...(options.returnFocusId ? { returnFocusId: options.returnFocusId } : {}),
      ...(options.initial !== undefined ? { initial: options.initial } : {}),
    },
    boardBounds(),
  );
}

/** Opens (or raises) the Settings window. Focus returns to `returnFocusId` when it closes. */
export function openSettingsWindow(returnFocusId?: string): void {
  openShellWindow('settings', returnFocusId ? { returnFocusId } : {});
}
