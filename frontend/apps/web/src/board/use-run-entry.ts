import { useCallback } from 'react';
import { runCatalogueAction, toolOfAction } from '../commands/run-action';
import type { CatalogueEntry } from '../catalogue/catalogue';
import { useBoardRuntime, useCanvasTool } from './board-runtime';
import { useBoardUi } from './board-ui-store';
import { useExplainUnavailable } from './explain-unavailable';
import { importInputId } from './ids';
import { REASON_BOARD_NOT_OPEN } from '../catalogue/catalogue';

export { toolOfAction };

/** Runs an available catalogue entry's action (A1-T10). Entries that are not available have none. */
export function useRunEntry(): (entry: CatalogueEntry, returnFocusId?: string) => void {
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  const closeTray = useBoardUi((s) => s.closeTray);
  const setCommandBarOpen = useBoardUi((s) => s.setCommandBarOpen);
  const setPageListOpen = useBoardUi((s) => s.setPageListOpen);
  const setTool = useCanvasTool((s) => s.setTool);
  const { runtime } = useBoardRuntime();
  const explain = useExplainUnavailable();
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
        importFile: (kind) => {
          closeTray();
          setCommandBarOpen(false);
          // The input lives in the canvas, which renders it once the board is open.
          const input = document.getElementById(importInputId(kind));
          if (input) input.click();
          else explain(entry.label, REASON_BOARD_NOT_OPEN);
        },
        ...(returnFocusId ? { returnFocusId } : {}),
      });
    },
    [showSidebarTab, closeTray, setCommandBarOpen, setPageListOpen, setTool, runtime, explain],
  );
}
