import { expect, test } from '@playwright/test';
import { expectSaved, openCanvas, signUp } from '../../support/teacher';

// The Copilot tab on a real board, against the REAL backend with AI off (ADR-009). Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/copilot-tab
// The conversation flow with the stub AI provider comes with Agent 3's E2E test profile.
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

test('the Copilot tab says it is off while the server has no AI, and sends nothing', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const aiCalls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/ai/')) aiCalls.push(request.url());
  });
  await signUp(page);
  await page.goto('/boards/new');
  await openCanvas(page);
  await expectSaved(page);

  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  await sidebar.getByRole('tab', { name: 'Copilot' }).click();
  await expect(sidebar.getByText('The Copilot isn’t available')).toBeVisible();
  await expect(
    sidebar.getByText(/Nothing on your boards is sent to an AI service\./),
  ).toBeVisible();
  await expect(sidebar.getByRole('tabpanel').getByRole('textbox')).toHaveCount(0);
  expect(aiCalls).toEqual([]);
});
