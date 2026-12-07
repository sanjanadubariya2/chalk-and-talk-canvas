import { isApiError } from '@cat/api-client';

export function describeSessionError(error: unknown): string {
  if (isApiError(error) && error.code === 'NETWORK_ERROR') {
    return 'The server could not be reached, so we can’t tell whether you are signed in.';
  }
  if (isApiError(error)) {
    return `The server answered with ${error.code} (status ${error.status}) while checking your session.`;
  }
  return 'Checking your session failed.';
}
