import { useWindows, type Size } from './window-store';

/** The id of the element that bounds the tool windows (the board area). */
export const BOARD_AREA_ID = 'board-area';

function boardBounds(): Size {
  const rect = document.getElementById(BOARD_AREA_ID)?.getBoundingClientRect();
  return rect && rect.width > 0
    ? { width: rect.width, height: rect.height }
    : { width: window.innerWidth, height: window.innerHeight };
}

/** Opens (or raises) the Settings window. Focus returns to `returnFocusId` when it closes. */
export function openSettingsWindow(returnFocusId?: string): void {
  // An open window is raised and focused; a new one focuses itself when it mounts.
  document.querySelector<HTMLElement>('[data-window-id="settings"]')?.focus();
  useWindows.getState().open(
    {
      id: 'settings',
      kind: 'settings',
      title: 'Settings',
      width: 440,
      ...(returnFocusId ? { returnFocusId } : {}),
    },
    boardBounds(),
  );
}
