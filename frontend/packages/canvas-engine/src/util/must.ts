/**
 * Checked access for values the type system cannot prove present (with `noUncheckedIndexedAccess`),
 * such as an index inside a bounds-checked loop or a key known to exist. Instead of an unchecked
 * non-null assertion, it throws, so a broken invariant fails loudly at the access. Package-internal.
 */
export function must<T>(value: T | null | undefined, what = 'value'): T {
  if (value === undefined || value === null)
    throw new Error(`canvas-engine: expected ${what} to be present`);
  return value;
}
