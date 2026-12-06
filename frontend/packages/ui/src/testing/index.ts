/**
 * @cat/ui/testing: test-only helpers. Never import this from production code (it pulls in axe-core);
 * src/__tests__/axe.test.ts fails if a non-test source does.
 */
export { AXE_WCAG_TAGS, axeViolations, summariseViolations, type AxeViolationSummary } from './axe';
