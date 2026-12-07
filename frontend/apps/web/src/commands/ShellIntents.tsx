import { useTheme } from '@cat/ui';
import { useEffect } from 'react';
import { useBoardUi } from '../board/board-ui-store';
import { SIDEBAR_TAB_DEFAULTS } from '../board/sidebar-tabs';
import { openInNewTab } from '../external/links';
import { openShellWindow } from '../windows/open-window';
import { useCommandRegistry } from './command-context';
import { createShellIntents } from './shell-intents';

/** Registers the shell's own intents for as long as the app is mounted. Renders nothing. */
export function ShellIntents() {
  const registry = useCommandRegistry();
  const { setTheme } = useTheme();
  useEffect(() => {
    const ui = () => useBoardUi.getState();
    const unregister = createShellIntents({
      openWindow: openShellWindow,
      openInNewTab,
      setTheme,
      openTray: (tray) => ui().openTrayAt(tray),
      showSidebarTab: (tab) => ui().showSidebarTab(tab),
      setSidebarOpen: (open) => ui().setSidebarOpen(open),
      sidebarTabs: SIDEBAR_TAB_DEFAULTS,
    }).map((intent) => registry.register(intent));
    return () => unregister.forEach((u) => u());
  }, [registry, setTheme]);
  return null;
}
