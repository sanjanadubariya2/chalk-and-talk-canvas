import { expect, test, type Locator, type Page } from '@playwright/test';
import { signUp } from '../../support/teacher';

/**
 * A2-T3 acceptance: draw, select, move, undo (Agent 2's spec, CLAUDE.md §3 / CR-A5-5).
 *
 * Enabled with A1-T4, which ships the board route mounting `CanvasView`. It runs against the real
 * backend (a new board needs a signed-in teacher), so it is opt-in like the other real-backend
 * specs: CAT_E2E_BACKEND=1. Assumptions this spec makes about that page:
 *  - the canvas is the `role="application"` region named "Lesson board" (CanvasView `aria-label`);
 *  - the toolbar has buttons named "Pen" and "Select";
 *  - Ctrl+Z / Ctrl+Shift+Z undo and redo while the canvas has focus (engine keyboard, §7);
 *  - the board opens empty (`/boards/new` creates an empty board and opens it).
 *
 * The canvas is pixels only, so the checks compare screenshots of the canvas region: drawing must
 * change it, selecting and moving must change it again, and each undo must restore the earlier
 * picture exactly. The pictures are of the drawing area only (A1-T4): the floating board chrome
 * (save status, the undo buttons) changes as the board saves, and it is not the canvas.
 */
const BOARD_PATH = '/boards/new';

test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

async function canvas(page: Page): Promise<Locator> {
  const region = page.getByRole('application', { name: 'Lesson board' });
  await expect(region).toBeVisible();
  // The board has opened and the engine drives the canvas.
  await expect(region).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
  return region;
}

async function snapshot(region: Locator): Promise<Buffer> {
  // Let the rAF loop paint the last change before capturing.
  await region
    .page()
    .evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  const box = await region.boundingBox();
  if (!box) throw new Error('canvas has no box');
  return region.page().screenshot({
    clip: { x: box.x + 100, y: box.y + 90, width: 340, height: 260 },
    animations: 'disabled',
  });
}

async function drag(page: Page, region: Locator, from: [number, number], to: [number, number]) {
  const box = await region.boundingBox();
  if (!box) throw new Error('canvas has no box');
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(
      box.x + from[0] + ((to[0] - from[0]) * i) / 10,
      box.y + from[1] + ((to[1] - from[1]) * i) / 10,
    );
  }
  await page.mouse.up();
}

test('draw a stroke, select it, move it, and undo both steps', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signUp(page);
  await page.goto(BOARD_PATH);
  const region = await canvas(page);
  const blank = await snapshot(region);

  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, region, [120, 120], [260, 200]);
  const drawn = await snapshot(region);
  expect(drawn.equals(blank)).toBe(false);

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  const box = await region.boundingBox();
  if (!box) throw new Error('canvas has no box');
  // Click the middle of the stroke: it is selected (handles appear).
  await page.mouse.click(box.x + 190, box.y + 160);
  const selected = await snapshot(region);
  expect(selected.equals(drawn)).toBe(false);

  // Drag it by its middle.
  await drag(page, region, [190, 160], [290, 260]);
  const moved = await snapshot(region);
  expect(moved.equals(selected)).toBe(false);

  await region.focus();
  await page.keyboard.press('Control+Z'); // undo the move: still selected, back in place
  expect((await snapshot(region)).equals(selected)).toBe(true);
  await page.keyboard.press('Control+Z'); // undo the stroke
  expect((await snapshot(region)).equals(blank)).toBe(true);
  await page.keyboard.press('Control+Shift+Z'); // redo the stroke (not selected)
  expect((await snapshot(region)).equals(drawn)).toBe(true);

  expect(errors).toEqual([]);
});
