import { expect, test, type Page } from '@playwright/test';
import { boardIdOf, drag, expectSaved, openCanvas, signUp } from '../../support/teacher';

// A1-T14 Teach mode against the REAL backend: only the pen, highlighter, eraser and big page arrows
// are shown, ink drawn while teaching is saved on the page on screen, and Escape brings the board
// back. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/teach
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

interface ServerDoc {
  pageOrder: string[];
  elements: Record<string, { pageId: string }>;
}

async function serverDoc(page: Page): Promise<ServerDoc> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ServerDoc;
}

test('Teach mode hides the chrome, draws on the page on screen, and Escape ends it', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  await page
    .getByRole('group', { name: 'Pages' })
    .getByRole('button', { name: 'Add page' })
    .click();
  await expectSaved(page);
  const [first, second] = (await serverDoc(page)).pageOrder;

  const chrome = [
    page.getByRole('toolbar', { name: 'Board dock' }),
    page.getByRole('group', { name: 'Board actions' }),
    page.getByRole('group', { name: 'Pages' }),
    page.getByRole('group', { name: 'Zoom' }),
  ];
  await page.getByRole('button', { name: 'Teach', exact: true }).click();
  const teach = page.getByRole('toolbar', { name: 'Teach mode' });
  await expect(teach).toBeVisible();
  for (const part of chrome) await expect(part).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeHidden();
  await expect(teach.getByRole('button', { name: 'Pen' })).toHaveAttribute('aria-pressed', 'true');
  await expect(teach).toContainText('2 / 2');

  // The big arrow goes to page 1; ink drawn there is saved on page 1.
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(teach).toContainText('1 / 2');
  await drag(page, canvas, [200, 200], [420, 300]);
  // The save status is hidden while saving goes well, so ask the server.
  await expect
    .poll(async () => Object.values((await serverDoc(page)).elements).map((e) => e.pageId), {
      timeout: 15_000,
    })
    .toEqual([first]);
  await expect(page.locator('[data-save-status]')).toHaveCount(0);

  // A clicker's Page Down goes to page 2, and the URL follows.
  await page.keyboard.press('PageDown');
  await expect(teach).toContainText('2 / 2');
  expect(new URL(page.url()).searchParams.get('page')).toBe(second);

  // Escape ends Teach mode: the chrome is back and focus is on the Teach button.
  await page.keyboard.press('Escape');
  await expect(teach).toBeHidden();
  for (const part of chrome) await expect(part).toBeVisible();
  await expect(page.getByRole('button', { name: 'Teach', exact: true })).toBeFocused();
  await expect(
    page.getByRole('group', { name: 'Pages' }).getByRole('button', { name: /^Page list/ }),
  ).toHaveAccessibleName('Page list, page 2 of 2');
});
