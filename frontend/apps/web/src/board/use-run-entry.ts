import { useCallback } from 'react';
import type { CatalogueAction, CatalogueEntry } from '../catalogue/catalogue';
import { openSettingsWindow } from '../windows/open-window';
import { useBoardRuntime, useCanvasTool, type CanvasToolId } from './board-runtime';
import { useBoardUi } from './board-ui-store';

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

/** Runs an available catalogue entry's action. Entries that are not available have none. */
export function useRunEntry(): (entry: CatalogueEntry, returnFocusId?: string) => void {
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  const closeTray = useBoardUi((s) => s.closeTray);
  const setCommandBarOpen = useBoardUi((s) => s.setCommandBarOpen);
  const setTool = useCanvasTool((s) => s.setTool);
  const { runtime } = useBoardRuntime();
  return useCallback(
    (entry, returnFocusId) => {
      const tool = toolOfAction(entry.action);
      if (tool) {
        setTool(tool);
        // The tool is for the board: get the tray and the command bar out of the way.
        closeTray();
        setCommandBarOpen(false);
        return;
      }
      switch (entry.action) {
        case 'open-settings':
          openSettingsWindow(returnFocusId);
          break;
        case 'open-copilot-tab':
          showSidebarTab('copilot');
          break;
        case 'undo':
          runtime?.engine.commands.undo();
          break;
        default:
          break;
      }
    },
    [showSidebarTab, closeTray, setCommandBarOpen, setTool, runtime],
  );
}
