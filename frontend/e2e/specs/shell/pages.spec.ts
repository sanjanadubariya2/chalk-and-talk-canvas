import { expect, test, type Page } from '@playwright/test';
import {
  boardIdOf,
  drag,
  drawingArea,
  expectSaved,
  openCanvas,
  signUp,
} from '../../support/teacher';

// A1-T14 against the REAL backend: pages are added, shown, renamed, moved and deleted from the page
// bar, the page on screen is in the URL, and every change is saved and undoable. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/pages
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

interface ServerDoc {
  pageOrder: string[];
  pages: Record<string, { title: string }>;
  elements: Record<string, { pageId: string }>;
}

async function serverDoc(page: Page): Promise<ServerDoc> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ServerDoc;
}

const pageInUrl = (page: Page) => new URL(page.url()).searchParams.get('page');

test('pages are added, moved between, renamed, reordered and deleted, with undo', async ({
  page,
}) => {
  // Many real-backend saves: allow for a busy CI runner.
  test.setTimeout(120_000);
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  const bar = page.getByRole('group', { name: 'Pages' });
  const pageList = bar.getByRole('button', { name: /^Page list/ });
  await expect(pageList).toHaveAccessibleName('Page list, page 1 of 1');

  // Ink on page 1.
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [160, 150], [360, 260]);
  await expectSaved(page);
  const firstPicture = await drawingArea(page, canvas);

  // Add page 2: it is shown (empty), named in the URL, and new ink goes on it.
  await bar.getByRole('button', { name: 'Add page' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 2 of 2');
  await expectSaved(page);
  let doc = await serverDoc(page);
  const [first, second] = doc.pageOrder;
  expect(doc.pageOrder).toHaveLength(2);
  expect(pageInUrl(page)).toBe(second);
  expect(await drawingArea(page, canvas)).not.toEqual(firstPicture);
  await drag(page, canvas, [180, 300], [380, 180]);
  await expectSaved(page);
  doc = await serverDoc(page);
  expect(
    Object.values(doc.elements)
      .map((e) => e.pageId)
      .sort(),
  ).toEqual([first, second].sort());

  // [ and ] move between pages; a reload keeps the page named in the URL.
  await canvas.focus();
  await page.keyboard.press('[');
  await expect(pageList).toHaveAccessibleName('Page list, page 1 of 2');
  expect(pageInUrl(page)).toBe(first);
  expect(await drawingArea(page, canvas)).toEqual(firstPicture);
  await page.keyboard.press(']');
  await expect(pageList).toHaveAccessibleName('Page list, page 2 of 2');
  await page.reload();
  await openCanvas(page);
  await expect(pageList).toHaveAccessibleName('Page list, page 2 of 2');

  // Undoing Add page goes back to page 2, where the teacher was, not to page 1.
  await bar.getByRole('button', { name: 'Add page' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 3 of 3');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 2 of 2');
  await expectSaved(page);
  expect((await serverDoc(page)).pageOrder).toEqual([first, second]);

  // Rename page 2 from the page list.
  await pageList.click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  const rename = page.getByRole('dialog', { name: 'Rename page' });
  await rename.getByRole('textbox', { name: /Page name/ }).fill('Starter');
  await rename.getByRole('button', { name: 'Rename' }).click();
  await expectSaved(page);
  doc = await serverDoc(page);
  expect(doc.pages[second ?? '']?.title).toBe('Starter');

  // Move it earlier.
  await pageList.click();
  await expect(page.getByRole('menuitemradio', { name: 'Starter' })).toBeChecked();
  await page.getByRole('menuitem', { name: 'Move earlier' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 1 of 2');
  await expectSaved(page);
  expect((await serverDoc(page)).pageOrder).toEqual([second, first]);

  // Delete it: it has ink, so it asks first. Undo brings the page and its ink back.
  await pageList.click();
  await page.getByRole('menuitem', { name: 'Delete page' }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete this page?' });
  await expect(confirm).toContainText('“Starter” and the item on it are removed.');
  await confirm.getByRole('button', { name: 'Delete page' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 1 of 1');
  await expectSaved(page);
  doc = await serverDoc(page);
  expect(doc.pageOrder).toEqual([first]);
  expect(Object.values(doc.elements).map((e) => e.pageId)).toEqual([first]);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(pageList).toHaveAccessibleName('Page list, page 2 of 2');
  await expectSaved(page);
  doc = await serverDoc(page);
  expect(doc.pageOrder).toEqual([second, first]);
  expect(Object.keys(doc.elements)).toHaveLength(2);
});
