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
  'open-shapes': 'shapes',
  'open-background': 'background',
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
    case 'tool:text':
      return 'text';
    case 'tool:sticky-note':
      return 'sticky-note';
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
  /** Opens the page list in the page bar (board page only). */
  openPageList: () => void;
  /** Opens the file picker for a picture to add to the board (board page only). */
  importFile: (kind: 'image') => void;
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
    case 'open-meeting':
    case 'open-shapes':
    case 'open-background': {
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
    case 'tool:line':
    case 'tool:text':
    case 'tool:sticky-note': {
      const tool = toolOfAction(action);
      if (tool) context.selectTool(tool);
      return;
    }
    case 'insert:table':
    case 'insert:mindmap':
    case 'insert:tree':
    case 'insert:process':
    case 'insert:cycle':
    case 'insert:timeline':
    case 'insert:venn':
    case 'insert:tchart':
      // One window for every format; it opens on the format the entry names.
      openShellWindow('insert-format', {
        initial: action.slice('insert:'.length),
        ...(context.returnFocusId ? { returnFocusId: context.returnFocusId } : {}),
      });
      return;
    case 'undo':
      context.undo();
      return;
    case 'open-page-list':
      context.openPageList();
      return;
    case 'import-image':
      context.importFile('image');
      return;
    default: {
      const unhandled: never = action;
      throw new Error(`Unhandled catalogue action: ${String(unhandled)}`);
    }
  }
}
