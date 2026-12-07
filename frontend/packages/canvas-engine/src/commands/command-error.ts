import type { ValidationIssue } from '../model/validate';

/**
 * The one error type commands throw. `code` says why: `invalid` (the result would break the
 * schema or an invariant, or the input is malformed), `not-found`, `conflict` (an id already
 * exists) or `limit` (a `LIMITS` bound). `issues` carry JSON-pointer paths.
 */
export class CommandError extends Error {
  constructor(
    readonly code: 'invalid' | 'not-found' | 'conflict' | 'limit',
    message: string,
    readonly issues: ValidationIssue[] = [],
  ) {
    super(
      issues.length
        ? `${message}\n${issues.map((i) => `  ${i.path}: ${i.message}`).join('\n')}`
        : message,
    );
    this.name = 'CommandError';
  }
}
