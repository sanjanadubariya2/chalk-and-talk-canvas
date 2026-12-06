/**
 * Playwright side of the workspace's one accessibility helper (CR-A4-1). Same engine version and
 * the same WCAG 2.2 AA tags as `axeViolations` in '@cat/ui/testing'; a unit test in @cat/ui keeps
 * the two in step. Colour contrast is checked here, in a real browser.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const AXE_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;

export async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags([...AXE_WCAG_TAGS]).analyze();
  const summary = results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact ?? null,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => n.target.map(String).join(' ')),
  }));
  expect(summary).toEqual([]);
}
