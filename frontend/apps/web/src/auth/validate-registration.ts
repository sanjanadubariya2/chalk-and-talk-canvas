import { AUTH_LIMITS } from '@cat/api-client';

export type RegistrationField = 'displayName' | 'email' | 'password';
type Fields = RegistrationField;

/** Client-side checks mirror the API contract §3; the server validates again. */
export function validateRegistration(
  values: Record<Fields, string>,
): Partial<Record<Fields, string>> {
  const errors: Partial<Record<Fields, string>> = {};
  const name = values.displayName.trim();
  if (!name) errors.displayName = 'Enter your name.';
  else if (name.length > AUTH_LIMITS.displayNameMax) {
    errors.displayName = `Use at most ${AUTH_LIMITS.displayNameMax} characters.`;
  }
  const email = values.email.trim();
  if (!email) errors.email = 'Enter your email address.';
  else if (email.length > AUTH_LIMITS.emailMax || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (values.password.length < AUTH_LIMITS.passwordMin) {
    errors.password = `Use at least ${AUTH_LIMITS.passwordMin} characters.`;
  } else if (values.password.length > AUTH_LIMITS.passwordMax) {
    errors.password = `Use at most ${AUTH_LIMITS.passwordMax} characters.`;
  }
  return errors;
}
