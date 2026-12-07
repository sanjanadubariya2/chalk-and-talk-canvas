import { expect, test, type Page } from '@playwright/test';
import { boardIdOf, drag, expectSaved, openCanvas, signUp } from '../../support/teacher';

// A1-T11 against the REAL backend: the page background changes without recolouring content, and
// Improve visibility recolours only after a preview and Apply. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/page-background
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

interface ServerDoc {
  pages: Record<string, { background: { color: string; pattern: string } }>;
  elements: Record<string, { type: string; color?: string }>;
}

async function serverDoc(page: Page): Promise<ServerDoc> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ServerDoc;
}

test('a darker background keeps the ink until Improve visibility is applied', async ({ page }) => {
  // Several real-backend saves: allow for a busy CI runner.
  test.setTimeout(90_000);
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [140, 140], [320, 240]);
  await expectSaved(page);
  const inkBefore = Object.values((await serverDoc(page)).elements)[0]?.color;

  await page.getByRole('button', { name: 'Page background' }).click();
  const win = page.getByRole('dialog', { name: 'Page background' });
  await win.getByText('Chalkboard', { exact: true }).click();
  await win.getByText('Grid', { exact: true }).click();
  await expect(win.getByRole('status')).toContainText('1 item may be hard to see');
  await expectSaved(page);
  let doc = await serverDoc(page);
  expect(Object.values(doc.pages)[0]?.background).toMatchObject({
    color: '#1f3b2d',
    pattern: 'grid',
  });
  expect(Object.values(doc.elements)[0]?.color).toBe(inkBefore);

  await win.getByRole('button', { name: 'Improve visibility' }).click();
  await expect(win.getByRole('status')).toContainText('Nothing has changed yet.');
  await win.getByRole('button', { name: 'Apply new colours' }).click();
  await expect(win.getByRole('status')).toContainText('Recoloured 1 item.');
  await expectSaved(page);
  doc = await serverDoc(page);
  expect(Object.values(doc.elements)[0]?.color).not.toBe(inkBefore);

  // One undo step puts the old colour back; the background stays.
  await canvas.focus();
  await page.keyboard.press('Control+Z');
  await expectSaved(page);
  doc = await serverDoc(page);
  expect(Object.values(doc.elements)[0]?.color).toBe(inkBefore);
  expect(Object.values(doc.pages)[0]?.background.color).toBe('#1f3b2d');
});
