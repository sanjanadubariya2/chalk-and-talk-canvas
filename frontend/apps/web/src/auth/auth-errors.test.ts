import { ApiError } from '@cat/api-client';
import { describe, expect, it } from 'vitest';
import { describeAuthError } from './auth-errors';
import { validateRegistration } from './validate-registration';

const error = (status: number, code: ApiError['code'], problem = {}) =>
  new ApiError({ status, code, method: 'POST', path: '/auth/login', problem });

describe('describeAuthError', () => {
  it('gives a generic message for a failed sign-in', () => {
    expect(describeAuthError(error(401, 'UNAUTHENTICATED'), 'sign-in').message).toBe(
      'The email or password is not correct.',
    );
  });

  it('explains a taken email and maps server field errors', () => {
    expect(describeAuthError(error(409, 'CONFLICT'), 'register').message).toMatch(/already exists/);
    const invalid = error(400, 'VALIDATION_FAILED', {
      errors: [{ field: 'password', message: 'size must be between 12 and 128' }],
    });
    expect(describeAuthError(invalid, 'register').fields).toEqual({
      password: 'size must be between 12 and 128',
    });
  });

  it('tells the teacher when to retry after rate limiting', () => {
    const limited = error(429, 'RATE_LIMITED', { retryAfterSeconds: 300 });
    expect(describeAuthError(limited, 'sign-in').message).toBe(
      'Too many sign-in attempts. Try again in 5 minutes.',
    );
    expect(describeAuthError(error(429, 'RATE_LIMITED'), 'sign-in').message).toMatch(
      /wait a while/,
    );
  });

  it('shows real network and server failures', () => {
    expect(describeAuthError(error(0, 'NETWORK_ERROR'), 'sign-in').message).toMatch(
      /could not be reached/,
    );
    expect(describeAuthError(error(500, 'INTERNAL_ERROR'), 'register').message).toBe(
      'The server could not create the account (INTERNAL_ERROR, status 500).',
    );
  });
});

describe('validateRegistration (API contract §3)', () => {
  const ok = { displayName: 'Ms Rivera', email: 'teacher@example.test', password: 'x'.repeat(12) };

  it('accepts valid input', () => {
    expect(validateRegistration(ok)).toEqual({});
  });

  it('enforces name, email and password limits', () => {
    expect(validateRegistration({ ...ok, displayName: '   ' }).displayName).toBe(
      'Enter your name.',
    );
    expect(validateRegistration({ ...ok, displayName: 'a'.repeat(101) }).displayName).toMatch(
      /100/,
    );
    expect(validateRegistration({ ...ok, email: 'nope' }).email).toMatch(/valid/);
    expect(validateRegistration({ ...ok, password: 'x'.repeat(11) }).password).toMatch(
      /at least 12/,
    );
    expect(validateRegistration({ ...ok, password: 'x'.repeat(129) }).password).toMatch(
      /at most 128/,
    );
  });
});
