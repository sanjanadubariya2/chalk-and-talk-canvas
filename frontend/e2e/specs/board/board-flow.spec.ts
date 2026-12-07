import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';
import {
  boardIdOf,
  drag,
  drawingArea,
  expectSaved,
  openCanvas,
  saveStatus,
  serverElementCount,
  signUp,
} from '../../support/teacher';

// A1-T4 acceptance against the REAL backend (no mocks): docker compose + `./gradlew bootRun`,
// proxied by the dev server. Opt-in, because the CI e2e job has no backend:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/board
// Every test signs up a fresh account through the real /register page.
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

test('board list: create, rename and delete against the server', async ({ page }) => {
  await signUp(page);
  await expect(page.getByText('No boards yet')).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('textbox', { name: /Board name/ }).fill('Fractions');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Fractions' })).toBeVisible();

  await page.getByRole('link', { name: 'Back to boards' }).click();
  await page.getByRole('button', { name: 'Options for Fractions' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const name = page.getByRole('textbox', { name: /Board name/ });
  await name.fill('Fractions, week 2');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('link', { name: 'Fractions, week 2' })).toBeVisible();

  // The server has it: a reload lists the new name.
  await page.reload();
  await expect(page.getByRole('link', { name: 'Fractions, week 2' })).toBeVisible();

  await page.getByRole('button', { name: 'Options for Fractions, week 2' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByText('No boards yet')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No boards yet')).toBeVisible();
});

test('S1: create a board, draw with the pen and the highlighter, undo and redo', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  await expectNoAxeViolations(page);
  const blank = await drawingArea(page, canvas);

  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [140, 140], [300, 220]);
  const pen = await drawingArea(page, canvas);
  expect(pen.equals(blank)).toBe(false);

  // The highlighter comes from the Draw tray.
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('button', { name: 'Use Highlighter' }).click();
  await expect(page.getByRole('region', { name: 'Draw' })).toBeHidden();
  await drag(page, canvas, [140, 260], [340, 260]);
  const both = await drawingArea(page, canvas);
  expect(both.equals(pen)).toBe(false);

  // Undo and redo restore the exact pictures, from the keyboard on the canvas...
  await canvas.focus();
  await page.keyboard.press('Control+Z');
  expect((await drawingArea(page, canvas)).equals(pen)).toBe(true);
  await page.keyboard.press('Control+Z');
  expect((await drawingArea(page, canvas)).equals(blank)).toBe(true);
  await page.keyboard.press('Control+Shift+Z');
  expect((await drawingArea(page, canvas)).equals(pen)).toBe(true);
  // ...and from the buttons in the top bar.
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  expect((await drawingArea(page, canvas)).equals(both)).toBe(true);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await drawingArea(page, canvas)).equals(pen)).toBe(true);

  // The server ends up with what is on the board.
  await expectSaved(page);
  expect(await serverElementCount(page, boardIdOf(page))).toBe(1);
  expect(errors).toEqual([]);
});

test('S3: draw, see it saved, reload, and the drawing is still there', async ({ page }) => {
  await signUp(page);
  await page.goto('/boards/new');
  let canvas = await openCanvas(page);
  await expectSaved(page);

  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [140, 140], [320, 240]);
  // Saving shows, and only the server's answer turns it into "Saved".
  await expect(saveStatus(page)).toHaveAttribute('data-save-status', /unsaved|saving/);
  await expectSaved(page);
  const drawn = await drawingArea(page, canvas);
  const id = boardIdOf(page);
  expect(await serverElementCount(page, id)).toBe(1);

  await page.reload();
  canvas = await openCanvas(page);
  await expectSaved(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await drawingArea(page, canvas)).equals(drawn)).toBe(true);

  // Leaving and coming back through the board list opens the same document.
  await page.getByRole('link', { name: 'Back to boards' }).click();
  await page.getByRole('link', { name: 'Untitled board' }).click();
  canvas = await openCanvas(page);
  expect((await drawingArea(page, canvas)).equals(drawn)).toBe(true);
});

test('S4: offline edits save when the connection is back', async ({ page, context }) => {
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  const id = boardIdOf(page);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [140, 140], [300, 220]);
  await expect(saveStatus(page)).toHaveAttribute('data-save-status', 'offline');
  await expect(saveStatus(page)).toHaveText('Offline: kept on this device');

  await context.setOffline(false);
  await expectSaved(page);
  expect(await serverElementCount(page, id)).toBe(1);
});

test('S4: after a killed tab, the unsaved drawing is offered back and saved', async ({
  page,
  context,
}) => {
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  const id = boardIdOf(page);

  test.setTimeout(60_000);
  // This tab cannot save to the server, so the edit can only live in local recovery; then the
  // tab dies without warning (no pagehide, no unload, no last save).
  await page.route('**/api/v1/boards/*/document', (route) =>
    route.request().method() === 'PUT' ? route.abort('internetdisconnected') : route.continue(),
  );
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [140, 140], [300, 220]);
  const drawn = await drawingArea(page, canvas);
  // Local recovery is written at most 1 s after a change (persistence.md §7).
  await page.waitForTimeout(1_500);
  const crashed = page.waitForEvent('crash');
  const cdp = await context.newCDPSession(page);
  void cdp.send('Page.crash').catch(() => undefined);
  await crashed;
  expect(await serverElementCount(context, id)).toBe(0);

  const reopened = await context.newPage();
  await reopened.goto(`/boards/${id}`);
  const dialog = reopened.getByRole('dialog', { name: 'Restore unsaved changes?' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expectNoAxeViolations(reopened);
  await dialog.getByRole('button', { name: 'Restore my changes' }).click();
  const canvasAgain = await openCanvas(reopened);
  await expectSaved(reopened);
  expect((await drawingArea(reopened, canvasAgain)).equals(drawn)).toBe(true);
  expect(await serverElementCount(reopened, id)).toBe(1);

  // Saved now, so nothing is offered next time.
  await reopened.reload();
  await openCanvas(reopened);
  await expect(reopened.getByRole('dialog')).toHaveCount(0);
});

test('S4: editing in two tabs shows the conflict dialog and never overwrites the server', async ({
  page,
  context,
}) => {
  await signUp(page);
  await page.goto('/boards/new');
  const canvasA = await openCanvas(page);
  await expectSaved(page);
  const id = boardIdOf(page);

  const tabB = await context.newPage();
  await tabB.goto(`/boards/${id}`);
  const canvasB = await openCanvas(tabB);
  await expectSaved(tabB);

  // Tab A saves first.
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvasA, [140, 140], [300, 220]);
  await expectSaved(page);

  // Tab B still has the old revision: its save is refused with 412.
  await tabB.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(tabB, canvasB, [150, 280], [380, 280]);
  await drag(tabB, canvasB, [150, 300], [380, 300]);
  const dialog = tabB.getByRole('dialog', { name: 'This board was changed somewhere else' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(saveStatus(tabB)).toHaveAttribute('data-save-status', 'conflict');
  await expectNoAxeViolations(tabB);
  // The server copy is tab A's, untouched.
  expect(await serverElementCount(tabB, id)).toBe(1);

  // Save tab B's version as a copy: a new board with tab B's two strokes.
  await dialog.getByRole('button', { name: 'Save my version as a copy' }).click();
  await expect(tabB).not.toHaveURL(new RegExp(id));
  await expect(
    tabB.getByRole('heading', { level: 1, name: 'Untitled board (copy)' }),
  ).toBeVisible();
  await openCanvas(tabB);
  await expectSaved(tabB);
  const copyId = boardIdOf(tabB);
  expect(await serverElementCount(tabB, copyId)).toBe(2);
  expect(await serverElementCount(tabB, id)).toBe(1);
});
