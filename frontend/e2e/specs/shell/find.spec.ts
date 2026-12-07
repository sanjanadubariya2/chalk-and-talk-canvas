import { expect, test, type Page } from '@playwright/test';
import { boardIdOf, drawingArea, expectSaved, openCanvas, signUp } from '../../support/teacher';

// A1-T14 Find on board against the REAL backend: Ctrl F searches the typed text on every page and
// a result shows its page with the item selected. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/find
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

async function pageOrder(page: Page): Promise<string[]> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { pageOrder: string[] }).pageOrder;
}

test('Ctrl F finds typed text on another page and shows it, selected', async ({ page }) => {
  test.setTimeout(90_000);
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  const pages = page.getByRole('group', { name: 'Pages' });
  const pageList = pages.getByRole('button', { name: /^Page list/ });

  const typeAt = async (x: number, y: number, words: string) => {
    await page.getByRole('button', { name: 'Text', exact: true }).click();
    const tray = page.getByRole('region', { name: 'Text' });
    await tray.getByRole('button', { name: 'Use Typed text' }).click();
    await canvas.click({ position: { x, y } });
    await expect(page.getByRole('textbox', { name: 'Text' })).toBeFocused();
    await page.keyboard.type(words);
    await page.keyboard.press('Escape');
    await expectSaved(page);
  };

  await typeAt(160, 140, 'Photosynthesis');
  await pages.getByRole('button', { name: 'Add page' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 2 of 2');
  await typeAt(320, 260, 'Light and water');
  const [, second] = await pageOrder(page);
  await pages.getByRole('button', { name: 'Previous page' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 1 of 2');
  const beforeFind = await drawingArea(page, canvas);

  // Ctrl F opens the window with the search field ready.
  await canvas.focus();
  await page.keyboard.press('Control+F');
  const find = page.getByRole('dialog', { name: 'Find on board' });
  const field = find.getByRole('searchbox', { name: /Find on board/ });
  await expect(field).toBeFocused();
  await field.fill('WATER');
  await expect(find.getByRole('status')).toHaveText('1 result on 1 page.');
  await find.getByRole('button', { name: /Light and water/ }).click();

  // Page 2 is shown, named in the URL, with the Select tool and the text selected.
  await expect(pageList).toHaveAccessibleName('Page list, page 2 of 2');
  expect(new URL(page.url()).searchParams.get('page')).toBe(second);
  await expect(
    page.getByRole('toolbar', { name: 'Board dock' }).getByRole('button', { name: 'Select' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(await drawingArea(page, canvas)).not.toEqual(beforeFind);

  // It really is selected: Delete on the board removes that text and nothing else.
  await canvas.focus();
  await page.keyboard.press('Delete');
  await expectSaved(page);
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  const left = Object.values(
    ((await response.json()) as { elements: Record<string, { text?: unknown }> }).elements,
  ).map((e) => JSON.stringify(e.text));
  expect(left).toHaveLength(1);
  expect(left[0]).toContain('Photosynthesis');

  // Nothing matching says so.
  await find.getByRole('searchbox', { name: /Find on board/ }).fill('volcano');
  await expect(find.getByRole('status')).toHaveText('Nothing on this board matches “volcano”.');
});
