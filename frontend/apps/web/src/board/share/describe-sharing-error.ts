import { isApiError } from '@cat/api-client';

/** A failed share-link request in plain words (sharing.md §3). Never shows server internals. */
export function describeSharingError(error: unknown): string {
  if (!isApiError(error)) return 'Something went wrong. Try again.';
  if (error.code === 'NETWORK_ERROR') return 'The server can’t be reached. Check the connection.';
  if (error.status === 409) {
    return 'This board already has 20 active links. Revoke one before creating another.';
  }
  switch (error.status) {
    case 400:
      return 'The server did not accept this expiry. Choose a date within the next year.';
    case 401:
      return 'Your session has ended. Sign in again.';
    case 404:
      return 'This board no longer exists, or it isn’t yours.';
    case 429:
      return error.retryAfterSeconds
        ? `Too many requests. Try again in ${error.retryAfterSeconds} seconds.`
        : 'Too many requests. Try again in a moment.';
    default:
      return 'Something went wrong on the server. Try again in a moment.';
  }
}
