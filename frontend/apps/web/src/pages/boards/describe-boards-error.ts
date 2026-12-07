import { isApiError } from '@cat/api-client';

/** A failed boards request in plain words. Never shows server internals. */
export function describeBoardsError(error: unknown): string {
  if (!isApiError(error)) return 'Something went wrong. Try again.';
  if (error.code === 'NETWORK_ERROR') return 'The server can’t be reached. Check the connection.';
  switch (error.status) {
    case 400:
      return error.fieldErrors[0]?.message
        ? `The server did not accept this: ${error.fieldErrors[0].message}.`
        : 'The server did not accept this.';
    case 401:
      return 'Your session has ended. Sign in again.';
    case 404:
      return 'This board no longer exists. It may have been deleted.';
    case 429:
      return error.retryAfterSeconds
        ? `Too many requests. Try again in ${error.retryAfterSeconds} seconds.`
        : 'Too many requests. Try again in a moment.';
    default:
      return 'Something went wrong on the server. Try again in a moment.';
  }
}
