import type { PersistenceSession } from '../../persistence/persistence-session';
import type { Connectivity } from '../../persistence/types';

/**
 * `navigator.onLine` plus the `online` and `offline` events. `false` reliably means offline;
 * `true` only means a network exists, so failed requests still count (`offline` errors).
 */
export function browserConnectivity(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  nav: Pick<Navigator, 'onLine'> = navigator,
): Connectivity {
  return {
    get online() {
      return nav.onLine;
    },
    subscribe(listener) {
      const on = () => listener(true);
      const off = () => listener(false);
      target.addEventListener('online', on);
      target.addEventListener('offline', off);
      return () => {
        target.removeEventListener('online', on);
        target.removeEventListener('offline', off);
      };
    },
  };
}

/**
 * Writes local recovery immediately when the page is hidden or unloaded, the last moments a
 * browser reliably gives (a killed tab gets neither; the 1 s recovery throttle covers that).
 * The unload warning itself is the shell's (A1-T4), from `getState().hasUnsavedChanges`.
 */
export function bindPageLifecycle(
  session: Pick<PersistenceSession, 'flushRecovery'>,
  win: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'> = document,
): () => void {
  const flush = () => void session.flushRecovery();
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') flush();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pagehide', flush);
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pagehide', flush);
  };
}
