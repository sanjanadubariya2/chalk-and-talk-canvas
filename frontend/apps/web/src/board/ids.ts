import type { DockTrayId } from '../catalogue/catalogue';

/** DOM ids shared between the board's controls, for labelling and returning focus. */
export const dockButtonId = (tray: DockTrayId) => `board-dock-${tray}`;
export const trayPanelId = (tray: DockTrayId) => `board-tray-${tray}`;
export const MORE_BUTTON_ID = 'board-more';
export const SIDEBAR_TOGGLE_ID = 'board-sidebar-toggle';

/** The hidden file input that "Picture from device" (and later "PDF document") opens. */
export const importInputId = (kind: 'image' | 'pdf') => `board-import-${kind}`;
