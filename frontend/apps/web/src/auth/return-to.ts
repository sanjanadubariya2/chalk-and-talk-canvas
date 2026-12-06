const AUTH_PAGES = new Set(['/login', '/register']);
export const DEFAULT_AFTER_SIGN_IN = '/boards';

/**
 * Where to go after signing in. Only same-origin app paths are accepted, so a crafted link cannot
 * send the teacher to another site (open redirect), and the auth pages never return to themselves.
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  let url: URL;
  try {
    url = new URL(value, 'http://app.invalid');
  } catch {
    return DEFAULT_AFTER_SIGN_IN;
  }
  if (url.origin !== 'http://app.invalid' || AUTH_PAGES.has(url.pathname))
    return DEFAULT_AFTER_SIGN_IN;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * `/login?returnTo=…` for the current location. `expired` adds a notice that the session ended
 * (a 401 on a request that needed it), as opposed to opening a protected page while signed out.
 */
export function loginPathFor(
  location: { pathname: string; search: string; hash: string },
  options: { expired?: boolean } = {},
): string {
  const params = new URLSearchParams();
  const target = `${location.pathname}${location.search}${location.hash}`;
  if (!AUTH_PAGES.has(location.pathname) && target !== DEFAULT_AFTER_SIGN_IN) {
    params.set('returnTo', target);
  }
  if (options.expired) params.set('expired', '1');
  const query = params.toString();
  return query ? `/login?${query}` : '/login';
}
