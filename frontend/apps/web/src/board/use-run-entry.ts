import { useToast } from '@cat/ui';
import { useCallback } from 'react';
import { runCatalogueAction, toolOfAction } from '../commands/run-action';
import type { CatalogueEntry } from '../catalogue/catalogue';
import { useAppT } from '../i18n/use-app-t';
import { useBoardRuntime, useCanvasTool } from './board-runtime';
import { useBoardUi } from './board-ui-store';

export { toolOfAction };

/** Runs an available catalogue entry's action (A1-T10). Entries that are not available have none. */
export function useRunEntry(): (entry: CatalogueEntry, returnFocusId?: string) => void {
  const showSidebarTab = useBoardUi((s) => s.showSidebarTab);
  const closeTray = useBoardUi((s) => s.closeTray);
  const setCommandBarOpen = useBoardUi((s) => s.setCommandBarOpen);
  const setReplay = useBoardUi((s) => s.setReplay);
  const setFileMenuOpen = useBoardUi((s) => s.setFileMenuOpen);
  const setTool = useCanvasTool((s) => s.setTool);
  const { runtime } = useBoardRuntime();
  const toast = useToast();
  const t = useAppT();
  return useCallback(
    (entry, returnFocusId) => {
      if (!entry.action) return;
      // These are for the board: get the tray and the command bar out of the way.
      const clearBoard = () => {
        closeTray();
        setCommandBarOpen(false);
      };
      /** Replay and the File menu need the board's canvas running. */
      const onBoard = (run: () => void) => {
        if (!runtime) {
          toast({ title: t('board.notOpen') });
          return;
        }
        clearBoard();
        run();
      };
      runCatalogueAction(entry.action, {
        showSidebarTab,
        selectTool: (tool) => {
          setTool(tool);
          clearBoard();
        },
        undo: () => runtime?.engine.commands.undo(),
        startReplay: () =>
          onBoard(() => {
            const session = runtime?.startReplay() ?? null;
            if (session) setReplay(session);
            else toast({ title: t('replay.nothing.title'), description: t('replay.nothing.body') });
          }),
        // Opened once the tray or command bar has closed and handed focus back.
        openFileMenu: () => onBoard(() => window.setTimeout(() => setFileMenuOpen(true), 0)),
        ...(returnFocusId ? { returnFocusId } : {}),
      });
    },
    [
      showSidebarTab,
      closeTray,
      setCommandBarOpen,
      setReplay,
      setFileMenuOpen,
      setTool,
      runtime,
      toast,
      t,
    ],
  );
}
