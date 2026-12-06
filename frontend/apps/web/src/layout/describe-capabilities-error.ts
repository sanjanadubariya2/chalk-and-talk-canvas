import { isApiError } from '@cat/api-client';

/** A short, plain sentence for a failed capabilities check. */
export function describeCapabilitiesError(error: unknown): string {
  if (!isApiError(error)) return 'The capabilities check failed.';
  if (error.code === 'NETWORK_ERROR') return 'The server could not be reached.';
  if (error.code === 'UNEXPECTED_RESPONSE') {
    return error.status === 200
      ? 'The server sent capabilities in an unexpected format.'
      : `The server answered with status ${error.status}.`;
  }
  return `The server answered with ${error.code} (status ${error.status}).`;
}
