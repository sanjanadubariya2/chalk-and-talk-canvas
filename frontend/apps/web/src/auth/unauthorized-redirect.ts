import type { ApiClient } from '@cat/api-client';
import type { QueryClient } from '@tanstack/react-query';
import { loginPathFor } from './return-to';
import { clearSession } from './session';

/** The parts of a React Router data router that the redirect needs. */
export interface NavigableRouter {
  state: { location: { pathname: string; search: string; hash: string } };
  navigate(to: string, options?: { replace?: boolean }): Promise<void> | void;
}

/**
 * Global 401 handling (A1-T3): when any request finds the session gone, forget the cached server
 * data and go to sign-in, remembering where the teacher was. Returns the unsubscribe function.
 */
export function installUnauthorizedRedirect(
  client: ApiClient,
  queryClient: QueryClient,
  router: NavigableRouter,
): () => void {
  return client.onUnauthorized(() => {
    clearSession(queryClient);
    const { location } = router.state;
    if (location.pathname === '/login' || location.pathname === '/register') return;
    void router.navigate(loginPathFor(location, { expired: true }), { replace: true });
  });
}
