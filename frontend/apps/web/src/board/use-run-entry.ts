import { useCallback } from 'react';
import type { CatalogueEntry } from '../catalogue/catalogue';
import { openSettingsWindow } from '../windows/open-window';
import { useBoardUi } from './board-ui-store';

/** Runs an available catalogue entry's action. Entries that are not available have none. */
export function useRunEntry(): (entry: CatalogueEntry, returnFocusId?: string) => void {
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  return useCallback(
    (entry, returnFocusId) => {
      switch (entry.action) {
        case 'open-settings':
          openSettingsWindow(returnFocusId);
          break;
        case 'open-copilot-tab':
          showSidebarTab('copilot');
          break;
        case undefined:
          break;
      }
    },
    [showSidebarTab],
  );
}
