/**
 * The workspace's one accessibility test helper (CR-A4-1).
 *
 * One engine (axe-core, pinned) and one rule set (WCAG 2.0 to 2.2, levels A and AA) for every
 * runner:
 *   - Vitest and React Testing Library: `axeViolations(container)` from '@cat/ui/testing'.
 *   - Playwright: `expectNoAxeViolations(page)` from 'frontend/e2e/support/axe.ts', which runs the
 *     same axe-core version with the same tags through @axe-core/playwright.
 *
 * Usage: `expect(await axeViolations(container)).toEqual([])`. An empty array means no violations;
 * otherwise each entry names the rule, its impact and the first offending nodes.
 */
import axe from 'axe-core';

/** WCAG 2.2 AA, the product's target (CLAUDE.md §4). */
export const AXE_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;

export interface AxeViolationSummary {
  rule: string;
  impact: string | null;
  help: string;
  /** CSS selectors of up to three offending nodes. */
  nodes: string[];
}

interface ViolationLike {
  id: string;
  impact?: string | null | undefined;
  help: string;
  nodes: readonly { target: readonly unknown[] }[];
}

/** Readable, stable failure output for `toEqual([])`. */
export function summariseViolations(violations: readonly ViolationLike[]): AxeViolationSummary[] {
  return violations.map((v) => ({
    rule: v.id,
    impact: v.impact ?? null,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => n.target.map(String).join(' ')),
  }));
}

/**
 * Runs axe on a rendered container (jsdom). Colour contrast is not checked here: jsdom has no
 * layout or computed colours. Contrast is covered by the token tests and the Playwright scans.
 */
export async function axeViolations(
  context: Element | Document = document,
): Promise<AxeViolationSummary[]> {
  const results = await axe.run(context, {
    runOnly: { type: 'tag', values: [...AXE_WCAG_TAGS] },
    rules: { 'color-contrast': { enabled: false } },
    resultTypes: ['violations'],
  });
  return summariseViolations(results.violations);
}
