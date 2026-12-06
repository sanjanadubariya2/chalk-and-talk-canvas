/**
 * Test-only helper (not exported from the package): returns `value` when it is
 * neither null nor undefined, and otherwise fails the test with a clear message.
 * Used instead of non-null assertions, which the workspace ESLint config forbids.
 */
export function defined<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new Error(`Expected ${what} to be defined`);
  return value;
}
