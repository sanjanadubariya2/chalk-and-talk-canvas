/**
 * Frontend dependency rules from docs/architecture/module-boundaries.md §2.
 * This table is the single source of truth for the `cat-boundaries/imports` lint rule.
 * It mirrors a shared architectural contract: changing it needs Architect approval.
 *
 * Keys are workspace package names; values are the internal packages each may import.
 * `null` means "every workspace package" (the shell).
 */

/** Feature packages: they must never import each other. */
export const FEATURE_PACKAGES = /** @type {const} */ ([
  '@cat/teaching-tools',
  '@cat/curriculum',
  '@cat/ai-assistant',
]);

const FEATURE_DEPS = ['@cat/ui', '@cat/api-client', '@cat/contracts', '@cat/canvas-engine'];

/** @type {Readonly<Record<string, readonly string[] | null>>} */
export const ALLOWED_IMPORTS = {
  '@cat/web': null,
  '@cat/teaching-tools': FEATURE_DEPS,
  '@cat/curriculum': FEATURE_DEPS,
  '@cat/ai-assistant': FEATURE_DEPS,
  '@cat/canvas-engine': ['@cat/contracts', '@cat/ui'],
  '@cat/api-client': ['@cat/contracts'],
  '@cat/ui': [],
  '@cat/contracts': [],
};
