import { describe, expect, it } from 'vitest';
import { PROBLEM_CODE_STATUS, codeForStatus, isProblemCode, parseRetryAfter } from '../index';

describe('problem codes (API contract §1)', () => {
  it('lists every documented code with its status', () => {
    expect(PROBLEM_CODE_STATUS).toEqual({
      VALIDATION_FAILED: 400,
      UNAUTHENTICATED: 401,
      CSRF_INVALID: 403,
      NOT_FOUND: 404,
      METHOD_NOT_ALLOWED: 405,
      CONFLICT: 409,
      REVISION_MISMATCH: 412,
      PAYLOAD_TOO_LARGE: 413,
      UNSUPPORTED_MEDIA_TYPE: 415,
      PRECONDITION_REQUIRED: 428,
      RATE_LIMITED: 429,
      INTERNAL_ERROR: 500,
      FEATURE_DISABLED: 503,
    });
  });

  it('recognises only documented codes', () => {
    expect(isProblemCode('CONFLICT')).toBe(true);
    expect(isProblemCode('toString')).toBe(false);
    expect(isProblemCode(409)).toBe(false);
  });

  it('derives a code from the status, but never guesses CSRF_INVALID', () => {
    expect(codeForStatus(401)).toBe('UNAUTHENTICATED');
    expect(codeForStatus(422)).toBe('VALIDATION_FAILED');
    expect(codeForStatus(403)).toBe('UNEXPECTED_RESPONSE');
    expect(codeForStatus(418)).toBe('UNEXPECTED_RESPONSE');
  });

  it('parses Retry-After as seconds or as an HTTP date', () => {
    const now = Date.parse('2026-12-06T10:00:00Z');
    expect(parseRetryAfter('120', now)).toBe(120);
    expect(parseRetryAfter('Sun, 06 Dec 2026 10:01:00 GMT', now)).toBe(60);
    expect(parseRetryAfter('Sun, 06 Dec 2026 09:00:00 GMT', now)).toBe(0);
    expect(parseRetryAfter('soon', now)).toBeUndefined();
    expect(parseRetryAfter(null, now)).toBeUndefined();
  });
});
