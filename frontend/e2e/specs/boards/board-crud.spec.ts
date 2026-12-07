import { randomBytes } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';

// A1-T4 acceptance against the REAL backend (docker compose + `./gradlew bootRun`, proxied by the
// dev server): create, open, draw and save, rename, search and delete boards, and the 412 conflict
// dialog. Opt-in, because the CI e2e job has no backend: CAT_E2E_BACKEND=1 pnpm e2e.
// Each run registers a fresh account with a random password; nothing is stored in the repository.
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');
test.describe.configure({ mode: 'serial' });

const run = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
const account = {
  name: `E2E Boards ${run}`,
  email: `e2e-boards-${run}@example.test`,
  password: randomBytes(12).toString('base64url'),
};

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/boards$/);
}

async function canvas(page: Page): Promise<Locator> {
  const region = page.getByRole('application', { name: 'Lesson board' });
  await expect(region).toBeVisible();
  return region;
}

async function drawStroke(page: Page, region: Locator, dy = 0) {
  const box = await region.boundingBox();
  if (!box) throw new Error('canvas has no box');
  const x = box.x + box.width / 2 - 100;
  const y = box.y + box.height / 2 + dy;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 20, y + (i % 2) * 15);
  await page.mouse.up();
}

const saveStatus = (page: Page) => page.locator('[data-save-status]');

/** Elements in the board's saved document, straight from the API (same session cookie). */
async function savedElementTypes(page: Page, boardId: string): Promise<string[]> {
  const response = await page.request.get(`/api/v1/boards/${boardId}/document`);
  expect(response.ok()).toBe(true);
  const doc = (await response.json()) as { elements: Record<string, { type: string }> };
  return Object.values(doc.elements).map((e) => e.type);
}

function boardIdOf(page: Page): string {
  const id = /\/boards\/([0-9a-f-]{36})$/.exec(page.url())?.[1];
  if (!id) throw new Error(`not on a board: ${page.url()}`);
  return id;
}

test('register, then an empty board list', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel(/^Your name/).fill(account.name);
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/boards$/);
  await expect(page.getByText('No boards yet')).toBeVisible();
  await expectNoAxeViolations(page);
});

test('create a board, draw on it, and the server keeps the drawing', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'New board' }).click();
  await page
    .getByRole('dialog', { name: 'New board' })
    .getByLabel(/Board name/)
    .fill('Fractions');
  await page.getByRole('button', { name: 'Create board' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Fractions' })).toBeVisible();
  const region = await canvas(page);
  await expect(saveStatus(page)).toHaveText('Saved');
  const boardId = boardIdOf(page);
  expect(await savedElementTypes(page, boardId)).toEqual([]);

  // The pen is the starting tool; one stroke autosaves with If-Match.
  await expect(
    page
      .getByRole('toolbar', { name: 'Board dock' })
      .getByRole('button', { name: 'Pen', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  const saved = page.waitForResponse(
    (r) => r.url().endsWith(`/boards/${boardId}/document`) && r.request().method() === 'PUT',
  );
  await drawStroke(page, region);
  expect((await saved).status()).toBe(200);
  await expect(saveStatus(page)).toHaveText('Saved');
  expect(await savedElementTypes(page, boardId)).toEqual(['stroke']);

  // A reload opens the saved board, with nothing left to recover.
  await page.reload();
  await canvas(page);
  await expect(saveStatus(page)).toHaveText('Saved');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test('rename, search and delete boards from the list', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'New board' }).click();
  await page
    .getByRole('dialog', { name: 'New board' })
    .getByLabel(/Board name/)
    .fill('Volcanoes');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Volcanoes' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to boards' }).click();

  const boards = page.getByRole('list', { name: 'Your boards' });
  await expect(boards.getByRole('listitem')).toHaveCount(2);

  // Rename.
  await page.getByRole('button', { name: 'Options for Volcanoes' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const rename = page.getByRole('dialog', { name: 'Rename board' });
  await rename.getByLabel(/Board name/).fill('Volcanoes and earthquakes');
  await rename.getByRole('button', { name: 'Save name' }).click();
  await expect(boards.getByRole('link', { name: 'Volcanoes and earthquakes' })).toBeVisible();

  // Search (server-side, case-insensitive).
  await page.getByRole('searchbox', { name: 'Search boards' }).fill('FRAC');
  await expect(boards.getByRole('listitem')).toHaveCount(1);
  await expect(boards.getByRole('link', { name: 'Fractions' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search boards' }).fill('');
  await expect(boards.getByRole('listitem')).toHaveCount(2);

  // Delete, after confirming.
  await page.getByRole('button', { name: 'Options for Volcanoes and earthquakes' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Delete “Volcanoes and earthquakes”?' })
    .getByRole('button', { name: 'Delete board' })
    .click();
  await expect(boards.getByRole('listitem')).toHaveCount(1);
  await page.reload();
  await expect(boards.getByRole('link', { name: 'Volcanoes and earthquakes' })).toHaveCount(0);
});

test('a save over a newer revision shows the conflict dialog, and saving a copy keeps it', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Fractions' }).click();
  const first = await canvas(page);
  await expect(saveStatus(page)).toHaveText('Saved');

  // The same board in a second tab saves first.
  const other = await context.newPage();
  await other.goto(page.url());
  await drawStroke(other, await canvas(other), 80);
  await expect(saveStatus(other)).toHaveText('Saved');
  await other.close();

  // This tab is now behind: its save gets a real 412.
  const conflict = page.waitForResponse(
    (r) => r.url().includes('/document') && r.request().method() === 'PUT',
  );
  await drawStroke(page, first, -80);
  expect((await conflict).status()).toBe(412);
  const dialog = page.getByRole('dialog', { name: 'This board was changed somewhere else' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Reload the saved board' })).toBeVisible();
  await expect(saveStatus(page)).toHaveText('Not saved: changed elsewhere');

  await dialog.getByRole('button', { name: 'Save my version as a copy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fractions (copy)' })).toBeVisible();
  await expect(saveStatus(page)).toHaveText('Saved');
  // The copy has this tab's two strokes: the first one and the one that conflicted.
  expect(await savedElementTypes(page, boardIdOf(page))).toEqual(['stroke', 'stroke']);
});
