/** The sign-in page (A1-T3). Signed-out teachers are sent here. */
export const SIGN_IN_PATH = '/login';

/** Sign-in that comes back to `returnTo` afterwards (A1-T3's `?returnTo=`). */
export function signInPathFor(returnTo: string): string {
  return `${SIGN_IN_PATH}?returnTo=${encodeURIComponent(returnTo)}`;
}
