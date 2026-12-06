import { useTheme } from '@cat/ui';
import { useCallback, useSyncExternalStore } from 'react';
import { useBoardUi } from './board-ui-store';

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export type DockSide = 'left' | 'right' | 'bottom';

export interface BoardLayout {
  /** Below 768 CSS px: the reduced phone layout (ADR-025). */
  phone: boolean;
  dockSide: DockSide;
  /** From 1280 px the sidebar sits beside the canvas; below it overlays the canvas. */
  wide: boolean;
  /** Interactive flat-panel (touch) density: board actions move to the bottom, within reach. */
  reach: boolean;
  sidebarOpen: boolean;
  /** The sidebar takes space from the canvas instead of overlaying it. */
  sidebarDocked: boolean;
}

/**
 * Where the board chrome goes, from the viewport, the UI size (density) and the dock setting.
 * The queries are written so that "no match" means a laptop-sized screen.
 */
export function useBoardLayout(): BoardLayout {
  const phone = useMediaQuery('(max-width: 767.98px)');
  const narrow = useMediaQuery('(max-width: 1023.98px)');
  const wide = !useMediaQuery('(max-width: 1279.98px)');
  const reach = useTheme().resolvedDensity === 'touch';
  const preference = useBoardUi((s) => s.dockSide);
  const sidebarPreference = useBoardUi((s) => s.sidebarOpen);

  const dockSide: DockSide = phone
    ? 'bottom'
    : preference === 'auto'
      ? narrow
        ? 'bottom'
        : 'left'
      : preference;
  const sidebarOpen = sidebarPreference ?? (wide && !phone);
  return {
    phone,
    dockSide,
    wide,
    reach,
    sidebarOpen,
    sidebarDocked: sidebarOpen && wide && !phone,
  };
}
