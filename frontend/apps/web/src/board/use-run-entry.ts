import { useCallback } from 'react';
import { runCatalogueAction, toolOfAction } from '../commands/run-action';
import type { CatalogueEntry } from '../catalogue/catalogue';
import { useBoardRuntime, useCanvasTool } from './board-runtime';
import { useBoardUi } from './board-ui-store';

export { toolOfAction };

/** Runs an available catalogue entry's action (A1-T10). Entries that are not available have none. */
export function useRunEntry(): (entry: CatalogueEntry, returnFocusId?: string) => void {
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  const closeTray = useBoardUi((s) => s.closeTray);
  const setCommandBarOpen = useBoardUi((s) => s.setCommandBarOpen);
  const setPageListOpen = useBoardUi((s) => s.setPageListOpen);
  const setTeaching = useBoardUi((s) => s.setTeaching);
  const setTool = useCanvasTool((s) => s.setTool);
  const { runtime } = useBoardRuntime();
  return useCallback(
    (entry, returnFocusId) => {
      if (!entry.action) return;
      runCatalogueAction(entry.action, {
        showSidebarTab,
        selectTool: (tool) => {
          setTool(tool);
          // The tool is for the board: get the tray and the command bar out of the way.
          closeTray();
          setCommandBarOpen(false);
        },
        undo: () => runtime?.engine.commands.undo(),
        openPageList: () => {
          closeTray();
          setCommandBarOpen(false);
          setPageListOpen(true);
        },
        // Teach mode needs the open board; before that, nothing happens.
        startTeaching: () => {
          if (runtime) setTeaching(true);
        },
        ...(returnFocusId ? { returnFocusId } : {}),
      });
    },
    [showSidebarTab, closeTray, setCommandBarOpen, setPageListOpen, setTeaching, setTool, runtime],
  );
}
