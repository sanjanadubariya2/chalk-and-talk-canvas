import { isApiError, type FieldError } from '@cat/api-client';

export interface FormErrorState {
  /** Shown above the form. */
  message: string;
  /** Server field errors, by field name. */
  fields: Record<string, string>;
}

/**
 * Turns a failed sign-in or registration into what the teacher sees. Every message reflects the
 * real failure; nothing is retried or hidden.
 */
export function describeAuthError(error: unknown, action: 'sign-in' | 'register'): FormErrorState {
  const fields = isApiError(error) ? fieldMap(error.fieldErrors) : {};
  if (!isApiError(error)) return { message: 'Something went wrong. Please try again.', fields };
  switch (error.code) {
    case 'UNAUTHENTICATED':
      return { message: 'The email or password is not correct.', fields };
    case 'CONFLICT':
      return { message: 'An account with this email already exists. Sign in instead.', fields };
    case 'VALIDATION_FAILED':
      return { message: 'Please correct the highlighted fields.', fields };
    case 'RATE_LIMITED':
      return { message: rateLimited(error.retryAfterSeconds, action), fields };
    case 'NETWORK_ERROR':
      return {
        message: 'The server could not be reached. Check the connection and try again.',
        fields,
      };
    case 'CSRF_INVALID':
    case 'CSRF_UNAVAILABLE':
      return { message: 'The security check failed. Reload the page and try again.', fields };
    default:
      return {
        message: `The server could not ${action === 'sign-in' ? 'sign you in' : 'create the account'} (${error.code}, status ${error.status}).`,
        fields,
      };
  }
}

function rateLimited(seconds: number | undefined, action: 'sign-in' | 'register'): string {
  const what = action === 'sign-in' ? 'sign-in attempts' : 'attempts';
  if (seconds === undefined) return `Too many ${what}. Please wait a while and try again.`;
  const minutes = Math.ceil(seconds / 60);
  return `Too many ${what}. Try again in ${minutes === 1 ? '1 minute' : `${minutes} minutes`}.`;
}

function fieldMap(errors: readonly FieldError[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const { field, message } of errors) map[field] ??= message;
  return map;
}
