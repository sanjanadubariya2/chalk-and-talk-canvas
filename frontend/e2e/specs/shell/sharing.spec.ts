import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';
import {
  boardIdOf,
  drag,
  expectSaved,
  openCanvas,
  serverElementCount,
  signUp,
} from '../../support/teacher';

// E2E S5 (A1-T7, sharing.md) against the REAL backend: docker compose + `./gradlew bootRun`,
// proxied by the dev server. Opt-in, because the CI e2e job has no backend:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/sharing
// Each test signs up fresh accounts through the real /register page.
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

/** Signs up, makes a board with one pen stroke, and waits until the server has it. */
async function boardWithOneStroke(page: Page): Promise<string> {
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [140, 140], [320, 240]);
  await expectSaved(page);
  const id = boardIdOf(page);
  expect(await serverElementCount(page, id)).toBe(1);
  return id;
}

/** Creates a view link in the Share dialog and returns its path (`/s/{token}`). */
async function createViewLink(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share' });
  await dialog.getByRole('button', { name: 'Create view link' }).click();
  const url = await dialog.getByRole('textbox', { name: 'Your new view link' }).inputValue();
  const path = new URL(url).pathname;
  expect(path).toMatch(/^\/s\/[A-Za-z0-9_-]{20,}$/);
  await expect(dialog.getByText('Active', { exact: true })).toBeVisible();
  return path;
}

test('S5: a view link opens read-only without an account, copies, and stops working once revoked', async ({
  page,
  browser,
}) => {
  const boardId = await boardWithOneStroke(page);
  const link = await createViewLink(page);
  const token = link.slice('/s/'.length);

  // A viewer with no account sees the board, read-only, and nothing about the teacher.
  const viewer = await browser.newContext();
  const view = await viewer.newPage();
  await view.goto(link);
  await expect(view.getByRole('heading', { level: 1, name: 'Untitled board' })).toBeVisible();
  await expect(view.getByText('View only')).toBeVisible();
  await expect(view.getByRole('application', { name: 'Shared board, read-only' })).toBeVisible();
  await expect(view.getByRole('button', { name: 'Pen', exact: true })).toHaveCount(0);
  await expectNoAxeViolations(view);

  // The viewer API answers only for this board: an asset it does not reference is 404, and so
  // is the owner's own API without a session.
  const foreign = await view.request.get(
    `/api/v1/shared/${token}/assets/00000000-0000-4000-8000-000000000000/content`,
  );
  expect(foreign.status()).toBe(404);
  expect((await view.request.get(`/api/v1/boards/${boardId}/document`)).status()).toBe(401);

  // Copy needs an account: signed out, Copy goes to sign-in and comes back to the link.
  await view.getByRole('button', { name: 'Copy to my boards' }).click();
  await expect(view).toHaveURL(/\/login\?returnTo=%2Fs%2F/);
  await signUp(view);
  await view.goto(link);
  await view.getByRole('button', { name: 'Copy to my boards' }).click();
  await expect(view).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
  const copyId = boardIdOf(view);
  expect(copyId).not.toBe(boardId);
  await openCanvas(view);
  await expect(
    view.getByRole('heading', { level: 1, name: 'Copy of Untitled board' }),
  ).toBeVisible();
  expect(await serverElementCount(view, copyId)).toBe(1);

  // The teacher revokes the link: the viewer now gets the same "doesn't work" page as for any
  // unknown link, and the copy is the viewer's own and stays.
  const dialog = page.getByRole('dialog', { name: 'Share' });
  await dialog.getByRole('button', { name: /^Revoke the link created/ }).click();
  await expect(dialog.getByText('Revoked', { exact: true })).toBeVisible();
  await view.goto(link);
  await expect(
    view.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
  ).toBeVisible();
  expect((await view.request.get(`/api/v1/shared/${token}/document`)).status()).toBe(404);
  const unknown = await view.request.get('/api/v1/shared/nottherealtokenatall0000000/document');
  expect(unknown.status()).toBe(404);
  expect(await serverElementCount(view, copyId)).toBe(1);
  await viewer.close();
});

test('S5: Revoke all ends every active link to the board', async ({ page, browser }) => {
  await boardWithOneStroke(page);
  const first = await createViewLink(page);
  await page
    .getByRole('dialog', { name: 'Share' })
    .getByRole('button', { name: 'Create view link' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Share' });
  await expect(dialog.getByText('Active', { exact: true })).toHaveCount(2);
  const second = new URL(
    await dialog.getByRole('textbox', { name: 'Your new view link' }).inputValue(),
  ).pathname;
  expect(second).not.toBe(first);

  await dialog.getByRole('button', { name: 'Revoke all' }).click();
  await expect(dialog.getByText('Revoked', { exact: true })).toHaveCount(2);

  const viewer = await browser.newContext();
  const view = await viewer.newPage();
  for (const link of [first, second]) {
    await view.goto(link);
    await expect(
      view.getByRole('heading', { level: 1, name: 'This link doesn’t work' }),
    ).toBeVisible();
  }
  await viewer.close();
});
