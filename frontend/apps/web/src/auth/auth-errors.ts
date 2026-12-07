import { isApiError, type FieldError } from '@cat/api-client';
import type { AppT } from '../i18n/catalogues';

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
export function describeAuthError(
  error: unknown,
  action: 'sign-in' | 'register',
  t: AppT,
): FormErrorState {
  const fields = isApiError(error) ? fieldMap(error.fieldErrors) : {};
  if (!isApiError(error)) return { message: t('auth.error.unknown'), fields };
  switch (error.code) {
    case 'UNAUTHENTICATED':
      return { message: t('auth.error.credentials'), fields };
    case 'CONFLICT':
      return { message: t('auth.error.conflict'), fields };
    case 'VALIDATION_FAILED':
      return { message: t('auth.error.validation'), fields };
    case 'RATE_LIMITED':
      return { message: rateLimited(error.retryAfterSeconds, action, t), fields };
    case 'NETWORK_ERROR':
      return { message: t('auth.error.network'), fields };
    case 'CSRF_INVALID':
    case 'CSRF_UNAVAILABLE':
      return { message: t('auth.error.csrf'), fields };
    default:
      return {
        message: t(action === 'sign-in' ? 'auth.error.serverSignIn' : 'auth.error.serverRegister', {
          code: error.code,
          status: String(error.status),
        }),
        fields,
      };
  }
}

function rateLimited(seconds: number | undefined, action: 'sign-in' | 'register', t: AppT): string {
  const signIn = action === 'sign-in';
  if (seconds === undefined) {
    return t(signIn ? 'auth.error.rateLimitedSignIn' : 'auth.error.rateLimitedRegister');
  }
  return t(
    signIn ? 'auth.error.rateLimitedSignInMinutes' : 'auth.error.rateLimitedRegisterMinutes',
    {
      minutes: Math.ceil(seconds / 60),
    },
  );
}

function fieldMap(errors: readonly FieldError[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const { field, message } of errors) map[field] ??= message;
  return map;
}
