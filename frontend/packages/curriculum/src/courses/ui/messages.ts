import { isApiError } from '@cat/api-client';

/** A short, user-facing explanation of a failed request. Server text is shown as plain text only. */
export function errorMessage(error: unknown): string {
  if (!isApiError(error)) return 'Something went wrong. Try again.';
  switch (error.code) {
    case 'NETWORK_ERROR':
      return 'The server could not be reached. Check your connection and try again.';
    case 'NOT_FOUND':
      return 'It was not found. It may have been deleted.';
    case 'UNAUTHENTICATED':
      return 'Your session has ended. Sign in again.';
    case 'FEATURE_DISABLED':
      return 'Curriculum is turned off on this server.';
    case 'UNEXPECTED_RESPONSE':
      return 'The server sent a response this version of the app does not understand.';
    case 'VALIDATION_FAILED': {
      const first = error.fieldErrors[0];
      return first ? `${first.field}: ${first.message}` : error.message;
    }
    default:
      return error.status >= 500 ? 'The server had a problem. Try again.' : error.message;
  }
}

/** Whether the failure means the resource is gone (or was never the caller's). */
export const isNotFound = (error: unknown): boolean => isApiError(error) && error.status === 404;
