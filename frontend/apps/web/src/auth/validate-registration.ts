import { AUTH_LIMITS } from '@cat/api-client';
import type { AppT } from '../i18n/catalogues';

export type RegistrationField = 'displayName' | 'email' | 'password';
type Fields = RegistrationField;

/** Client-side checks mirror the API contract §3; the server validates again. */
export function validateRegistration(
  values: Record<Fields, string>,
  t: AppT,
): Partial<Record<Fields, string>> {
  const errors: Partial<Record<Fields, string>> = {};
  const name = values.displayName.trim();
  if (!name) errors.displayName = t('auth.check.nameMissing');
  else if (name.length > AUTH_LIMITS.displayNameMax) {
    errors.displayName = t('auth.check.atMost', { max: AUTH_LIMITS.displayNameMax });
  }
  const email = values.email.trim();
  if (!email) errors.email = t('auth.check.emailMissing');
  else if (email.length > AUTH_LIMITS.emailMax || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    errors.email = t('auth.check.emailInvalid');
  }
  if (values.password.length < AUTH_LIMITS.passwordMin) {
    errors.password = t('auth.check.atLeast', { min: AUTH_LIMITS.passwordMin });
  } else if (values.password.length > AUTH_LIMITS.passwordMax) {
    errors.password = t('auth.check.atMost', { max: AUTH_LIMITS.passwordMax });
  }
  return errors;
}
