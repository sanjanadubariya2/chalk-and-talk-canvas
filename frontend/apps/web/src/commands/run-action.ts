import type { SidebarTabId } from '@cat/contracts';
import type { CanvasToolId } from '../board/board-runtime';
import type { CatalogueAction } from '../catalogue/catalogue';
import { openShellWindow } from '../windows/open-window';
import type { WindowKind } from '../windows/window-store';

const WINDOW_FOR: Partial<Record<CatalogueAction, WindowKind>> = {
  'open-settings': 'settings',
  'open-youtube': 'youtube',
  'open-search': 'search',
  'open-translate': 'translate',
  'open-meeting': 'meeting',
};

/** The canvas tool a catalogue action selects, if it selects one. */
export function toolOfAction(action: CatalogueAction | undefined): CanvasToolId | null {
  switch (action) {
    case 'tool:select':
      return 'select';
    case 'tool:pen':
      return 'pen';
    case 'tool:highlighter':
      return 'highlighter';
    case 'tool:eraser':
      return 'eraser';
    case 'tool:line':
      return 'line';
    default:
      return null;
  }
}

export interface RunActionContext {
  showSidebarTab: (tab: SidebarTabId) => void;
  /** Picks a canvas tool (board page only). */
  selectTool: (tool: CanvasToolId) => void;
  /** Undoes the last board change through the engine history (board page only). */
  undo: () => void;
  /** Starts replaying the page on screen (board page only). */
  startReplay: () => void;
  /** Opens the board's File menu: print, export, board files (board page only). */
  openFileMenu: () => void;
  /** Element id that gets focus back when an opened window closes. */
  returnFocusId?: string;
}

/**
 * Runs an available catalogue entry's action (dock trays, Toolbox, command bar). Exhaustive: a new
 * CatalogueAction fails type-checking here until it does something.
 */
export function runCatalogueAction(action: CatalogueAction, context: RunActionContext): void {
  switch (action) {
    case 'open-copilot-tab':
      context.showSidebarTab('copilot');
      return;
    case 'open-settings':
    case 'open-youtube':
    case 'open-search':
    case 'open-translate':
    case 'open-meeting': {
      const kind = WINDOW_FOR[action];
      if (kind) {
        openShellWindow(
          kind,
          context.returnFocusId ? { returnFocusId: context.returnFocusId } : {},
        );
      }
      return;
    }
    case 'tool:select':
    case 'tool:pen':
    case 'tool:highlighter':
    case 'tool:eraser':
    case 'tool:line': {
      const tool = toolOfAction(action);
      if (tool) context.selectTool(tool);
      return;
    }
    case 'undo':
      context.undo();
      return;
    case 'start-replay':
      context.startReplay();
      return;
    case 'open-file-menu':
      context.openFileMenu();
      return;
    default: {
      const unhandled: never = action;
      throw new Error(`Unhandled catalogue action: ${String(unhandled)}`);
    }
  }
}
