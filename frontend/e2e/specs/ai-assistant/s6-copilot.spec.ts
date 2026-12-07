import { expect, test, type Locator, type Page } from '@playwright/test';
import { boardIdOf, expectSaved, openCanvas, signUp } from '../../support/teacher';

/**
 * E2E S6 (A6-T4): the Copilot tab against the REAL backend started with Agent 3's seeded E2E
 * profile (`docs/modules/backend/e2e.md`). It uses the test-only stub AI, never a real AI service:
 * every stub reply starts with "[E2E stub reply]", and message markers such as `[e2e:hang]` select
 * its behaviour. Opt-in, because the CI e2e job has no backend:
 *
 *   cd backend && SERVER_PORT=8080 ./gradlew bootTestRun --no-daemon
 *   CAT_E2E_AI=1 pnpm e2e specs/ai-assistant
 *
 * The specs follow `features.ai` from the server: with the stub configured they run the
 * conversation flows; with the backend started as `E2E_AI_PROVIDER=` they check the honest "off"
 * state instead. Start the backend with `E2E_AI_RATE_LIMIT_PER_MINUTE=N` and set
 * `CAT_E2E_AI_RATE_LIMIT=N` to run the rate-limit spec too. Every spec signs up its own teacher and
 * board, so the seeded data is never changed.
 */
test.skip(
  !process.env['CAT_E2E_AI'],
  'needs the seeded E2E backend with the stub AI: set CAT_E2E_AI=1 (docs/modules/backend/e2e.md)',
);

const STUB_LABEL = '[E2E stub reply]';
const RATE_LIMIT = Number(process.env['CAT_E2E_AI_RATE_LIMIT'] ?? 0);

let aiEnabled = false;
test.beforeAll(async ({ request }) => {
  const response = await request.get('/api/v1/system/capabilities');
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { features: { ai: boolean } };
  aiEnabled = body.features.ai;
});

function requireAi(on: boolean) {
  test.skip(aiEnabled !== on, on ? 'the backend has AI off' : 'the backend has AI on');
}

interface ServerDocument {
  elements: Record<string, { type: string }>;
}

async function elementCount(page: Page, boardId: string): Promise<number> {
  const response = await page.request.get(`/api/v1/boards/${boardId}/document`);
  expect(response.status()).toBe(200);
  return Object.keys(((await response.json()) as ServerDocument).elements).length;
}

/** Waits until the saved document has `count` elements (autosave is debounced, ADR-020). */
async function savedWith(page: Page, boardId: string, count: number) {
  await expect.poll(() => elementCount(page, boardId), { timeout: 20_000 }).toBe(count);
}

/** A new teacher on a new, saved board, with the Copilot tab open. */
async function openCopilot(page: Page): Promise<{ panel: Locator; canvas: Locator }> {
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  await sidebar.getByRole('tab', { name: 'Copilot' }).click();
  const panel = sidebar.getByRole('tabpanel');
  await expect(panel.getByLabel('Message to the assistant')).toBeVisible();
  return { panel, canvas };
}

async function send(panel: Locator, text: string, quickAction?: string) {
  if (quickAction) {
    await panel
      .getByRole('group', { name: 'Quick actions' })
      .getByRole('button', { name: quickAction, exact: true })
      .click();
  }
  await panel.getByLabel('Message to the assistant').fill(text);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
}

const answers = (panel: Locator) => panel.getByRole('article', { name: 'Assistant answer' });
const idle = (panel: Locator) =>
  expect(panel.getByRole('button', { name: 'Send', exact: true })).toBeVisible({
    timeout: 20_000,
  });

test('text arrives while the answer is still being written', async ({ page }) => {
  requireAi(true);
  const { panel } = await openCopilot(page);
  // `[e2e:slow]`: the stub pauses 800 ms before each part, so the first part is on screen while
  // Stop is still offered.
  await send(panel, '[e2e:slow] What is a common denominator?');
  await expect(answers(panel).first()).toContainText(STUB_LABEL, { timeout: 20_000 });
  await expect(panel.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await idle(panel);
});

test('streams a labelled stub reply, with Stop while it is written', async ({ page }) => {
  requireAi(true);
  const { panel } = await openCopilot(page);
  const posted = page.waitForRequest(
    (r) => r.method() === 'POST' && /\/api\/v1\/ai\/conversations\/[^/]+\/messages$/.test(r.url()),
  );

  await send(panel, '[e2e:slow] What is a common denominator?');

  const request = await posted;
  expect(request.headers()['accept']).toBe('text/event-stream, application/problem+json');
  expect(request.postDataJSON()).toMatchObject({ intent: 'GENERAL' });
  await expect(panel.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(answers(panel).first()).toContainText(STUB_LABEL, { timeout: 20_000 });
  await idle(panel);
  await expect(panel.getByRole('button', { name: 'New conversation' })).toBeVisible();
});

test('Stop ends the answer at once and keeps what arrived', async ({ page }) => {
  requireAi(true);
  const { panel } = await openCopilot(page);

  // `[e2e:hang]`: the stub sends its text, then waits until the stream is cancelled.
  await send(panel, '[e2e:hang] Explain equivalent fractions.');
  await expect(answers(panel).first()).toContainText(STUB_LABEL, { timeout: 20_000 });
  await panel.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(answers(panel).first().getByText('Stopped', { exact: true })).toBeVisible();
  await expect(answers(panel).first()).toContainText(STUB_LABEL);
  await idle(panel);
});

test('after Stop, the conversation takes the next message within one heartbeat', async ({
  page,
}) => {
  requireAi(true);
  // Known backend gap (#130 at 158d23b): the closed stream is noticed only about 30 s after it
  // starts (the second heartbeat write), and sometimes the reply ends as AI_TIMEOUT, not CANCELLED.
  test.fixme(true, 'backend: disconnect detected after ~30 s, contract §6.1 says about 15 s');
  const { panel } = await openCopilot(page);

  await send(panel, '[e2e:hang] Explain equivalent fractions.');
  await expect(answers(panel).first()).toContainText(STUB_LABEL, { timeout: 20_000 });
  await panel.getByRole('button', { name: 'Stop', exact: true }).click();
  await idle(panel);

  // The server notices the closed stream on its next write, within about one 15 s heartbeat
  // (contract §6.1, §5.3). Until then the next message is refused as "in progress" (409, with Try
  // again); after that it is accepted.
  await send(panel, 'And with thirds?');
  await expect(async () => {
    const retry = panel.getByRole('button', { name: 'Try again' });
    if (await retry.isVisible()) await retry.click();
    await expect(answers(panel).last()).toContainText(STUB_LABEL, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(panel.getByRole('alert')).toHaveCount(0);
});

test('provider errors show the contract message, with a retry only when it can help', async ({
  page,
}) => {
  requireAi(true);
  const { panel } = await openCopilot(page);

  await send(panel, '[e2e:unavailable] Hello');
  const unavailable = panel.getByRole('alert');
  await expect(unavailable).toContainText(
    'The AI service is not responding right now. Please try again in a minute.',
    { timeout: 30_000 },
  );
  await expect(unavailable.getByRole('button', { name: 'Try again' })).toBeVisible();
  await unavailable.getByRole('button', { name: 'Dismiss' }).click();

  await send(panel, '[e2e:blocked] Hello');
  const blocked = panel.getByRole('alert');
  await expect(blocked).toContainText(
    "The assistant can't help with this request. Try rephrasing it.",
    { timeout: 20_000 },
  );
  await expect(blocked.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('a worked example is previewed first, then placed as one undo step', async ({ page }) => {
  requireAi(true);
  const { panel, canvas } = await openCopilot(page);
  const boardId = boardIdOf(page);
  await savedWith(page, boardId, 0);

  await send(panel, 'Add 3/4 and 1/8.', 'Worked example');
  const card = panel.getByRole('region', { name: /^Suggested for the board:/ });
  await expect(card).toBeVisible({ timeout: 20_000 });
  const changes = card.getByRole('checkbox');
  const count = await changes.count();
  expect(count).toBeGreaterThan(0);
  await expect(card.getByText(`${count} changes.`, { exact: false })).toBeVisible();

  // The preview draws on the canvas only; nothing reaches the document before Place.
  await card.getByRole('button', { name: 'Preview on board' }).click();
  await expect(card.getByRole('button', { name: 'Hide preview on board' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectSaved(page);
  expect(await elementCount(page, boardId)).toBe(0);

  await card.getByRole('button', { name: 'Place on board' }).click();
  await expect(card.getByRole('status')).toHaveText('Placed on the board. Use Undo to remove it.');
  await savedWith(page, boardId, count);

  // One undo step removes the whole suggestion.
  await canvas.focus();
  await page.keyboard.press('Control+Z');
  await savedWith(page, boardId, 0);
});

test('says when the server discarded the board suggestion (proposalsRejected)', async ({
  page,
}) => {
  requireAi(true);
  const { panel } = await openCopilot(page);

  await send(panel, '[e2e:invalid-proposal] Add 3/4 and 1/8.', 'Worked example');
  const answer = answers(panel).first();
  await expect(answer).toContainText(STUB_LABEL, { timeout: 20_000 });
  await idle(panel);
  await expect(
    answer.getByRole('note').filter({
      hasText: 'The board suggestion couldn’t be used, so this answer is text only.',
    }),
  ).toBeVisible();
  await expect(panel.getByRole('region', { name: /^Suggested for the board:/ })).toHaveCount(0);
});

test('shows the rate limit with the wait from the server', async ({ page }) => {
  requireAi(true);
  test.skip(
    RATE_LIMIT <= 0,
    'set CAT_E2E_AI_RATE_LIMIT to the backend E2E_AI_RATE_LIMIT_PER_MINUTE',
  );
  test.setTimeout(60_000 + RATE_LIMIT * 10_000);
  const { panel } = await openCopilot(page);

  for (let i = 1; i <= RATE_LIMIT; i++) {
    await send(panel, `Message ${i}`);
    await expect(answers(panel).nth(i - 1)).toContainText(STUB_LABEL, { timeout: 20_000 });
    await idle(panel);
  }
  await send(panel, 'One too many');
  const alert = panel.getByRole('alert');
  await expect(alert).toContainText(/You're sending messages quickly\. Try again in \d+ seconds\./);
  await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('with AI off, the Copilot says so and sends nothing', async ({ page }) => {
  requireAi(false);
  const aiCalls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/v1/ai/')) aiCalls.push(`${r.method()} ${r.url()}`);
  });
  await signUp(page);
  await page.goto('/boards/new');
  await openCanvas(page);
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  await sidebar.getByRole('tab', { name: 'Copilot' }).click();
  await expect(sidebar.getByText('The Copilot isn’t available')).toBeVisible();
  await expect(sidebar.getByRole('tabpanel').getByRole('textbox')).toHaveCount(0);
  // Only the conversation list may be read while AI is off (contract §2.2); nothing is posted.
  expect(aiCalls.filter((c) => !c.startsWith('GET '))).toEqual([]);
});
