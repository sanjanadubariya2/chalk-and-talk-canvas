import type { SidebarTabId } from '@cat/contracts';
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

export interface RunActionContext {
  showSidebarTab: (tab: SidebarTabId) => void;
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
    default: {
      const unhandled: never = action;
      throw new Error(`Unhandled catalogue action: ${String(unhandled)}`);
    }
  }
}
