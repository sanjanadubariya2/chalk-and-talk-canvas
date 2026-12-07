import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  boardIdOf,
  drag,
  expectSaved,
  openCanvas,
  serverElementCount,
  signUp,
} from '../../support/teacher';

/**
 * A1-T14 against the real backend (CAT_E2E_BACKEND=1): replay drawing changes only the view, and
 * the File menu prints, exports pictures, and saves and opens board files.
 */
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

interface ServerDocument {
  elements: Record<string, { type: string }>;
}

async function serverDocument(page: Page, boardId: string): Promise<ServerDocument> {
  const response = await page.request.get(`/api/v1/boards/${boardId}/document`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ServerDocument;
}

async function serverRevision(page: Page, boardId: string): Promise<number> {
  const response = await page.request.get(`/api/v1/boards/${boardId}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { revision: number }).revision;
}

/** A new board with three pen strokes, saved. */
async function boardWithStrokes(page: Page): Promise<{ canvas: Locator; boardId: string }> {
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  const boardId = boardIdOf(page);
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [130, 120], [260, 170]);
  await drag(page, canvas, [130, 200], [300, 210]);
  await drag(page, canvas, [150, 260], [380, 300]);
  await expect.poll(() => serverElementCount(page, boardId), { timeout: 20_000 }).toBe(3);
  await expectSaved(page);
  return { canvas, boardId };
}

async function fileMenu(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

/** `drawingArea`, with the replay bar hidden for the picture: it may float over that area. */
async function pictureOf(page: Page, canvas: Locator): Promise<Buffer> {
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no box');
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  return page.screenshot({
    clip: { x: box.x + 100, y: box.y + 90, width: 340, height: 260 },
    animations: 'disabled',
    style: '[role="toolbar"][aria-label="Replay drawing"] { visibility: hidden !important; }',
  });
}

test('replay shows the page item by item and saves nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  const boardId = boardIdOf(page);
  const blank = await pictureOf(page, canvas);
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [130, 120], [260, 170]);
  await drag(page, canvas, [130, 200], [300, 210]);
  await expect.poll(() => serverElementCount(page, boardId), { timeout: 20_000 }).toBe(2);
  await expectSaved(page);
  const drawn = await pictureOf(page, canvas);
  const before = await serverDocument(page, boardId);
  const revision = await serverRevision(page, boardId);

  await page.getByRole('button', { name: 'Live lesson', exact: true }).click();
  await page.getByRole('button', { name: 'Start Replay drawing' }).click();
  const bar = page.getByRole('toolbar', { name: 'Replay drawing' });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Stop replay' })).toBeFocused();
  await bar.getByRole('button', { name: 'Pause' }).click();
  // Back to the start (clamped at nothing shown), then one item at a time.
  await bar.getByRole('button', { name: 'One step back' }).click();
  await bar.getByRole('button', { name: 'One step back' }).click();
  await expect(bar.getByText('Item 0 of 2')).toBeVisible();
  await expect(bar.getByRole('slider', { name: 'Replay position' })).toHaveAttribute(
    'aria-valuetext',
    'Item 0 of 2',
  );
  expect((await pictureOf(page, canvas)).equals(blank)).toBe(true);
  await bar.getByRole('button', { name: 'One step forward' }).click();
  await expect(bar.getByText('Item 1 of 2')).toBeVisible();
  const one = await pictureOf(page, canvas);
  expect(one.equals(blank)).toBe(false);
  expect(one.equals(drawn)).toBe(false);

  // The canvas takes no edits during replay.
  await drag(page, canvas, [150, 260], [380, 300]);

  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  expect((await pictureOf(page, canvas)).equals(drawn)).toBe(true);

  // Nothing was saved: same document, same revision, after a reload too.
  await page.reload();
  await openCanvas(page);
  await expectSaved(page);
  expect(await serverDocument(page, boardId)).toEqual(before);
  expect(await serverRevision(page, boardId)).toBe(revision);
  expect(errors).toEqual([]);
});

test('exports the page as PNG and SVG', async ({ page }) => {
  await boardWithStrokes(page);
  const png = page.waitForEvent('download');
  await fileMenu(page, 'Export page as PNG');
  const pngDownload = await png;
  expect(pngDownload.suggestedFilename()).toBe('Untitled board.png');
  const pngBytes = await readFile(await pngDownload.path());
  expect(pngBytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  await expect(page.getByText('Picture exported', { exact: true })).toBeVisible();

  const svg = page.waitForEvent('download');
  await fileMenu(page, 'Export page as SVG');
  const svgDownload = await svg;
  expect(svgDownload.suggestedFilename()).toBe('Untitled board.svg');
  const svgText = await readFile(await svgDownload.path(), 'utf8');
  expect(svgText).toContain('<svg');
  expect(svgText.match(/<path/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
});

test('saves a board file and opens it again as a new board', async ({ page }) => {
  const { boardId } = await boardWithStrokes(page);
  const original = await serverDocument(page, boardId);
  const saved = page.waitForEvent('download');
  await fileMenu(page, 'Save board file');
  const download = await saved;
  expect(download.suggestedFilename()).toBe('Untitled board.board.json');
  const text = await readFile(await download.path(), 'utf8');
  expect((JSON.parse(text) as { title: string }).title).toBe('Untitled board');

  const chooser = page.waitForEvent('filechooser');
  await fileMenu(page, 'Open board file…');
  await (
    await chooser
  ).setFiles({
    name: 'lesson.board.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  });
  await expect(page).not.toHaveURL(new RegExp(boardId));
  await expect(page.getByText('Board opened', { exact: true })).toBeVisible();
  await openCanvas(page);
  const opened = boardIdOf(page);
  const copy = await serverDocument(page, opened);
  expect(Object.values(copy.elements).map((e) => e.type)).toEqual(
    Object.values(original.elements).map((e) => e.type),
  );
  // Fresh ids for everything (board-file-format §4 step 5).
  for (const id of Object.keys(copy.elements)) expect(original.elements[id]).toBeUndefined();
});

test('refuses a file that is not a board file', async ({ page }) => {
  const { boardId } = await boardWithStrokes(page);
  const chooser = page.waitForEvent('filechooser');
  await fileMenu(page, 'Open board file…');
  await (
    await chooser
  ).setFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.getByText('The board file couldn’t be opened', { exact: true })).toBeVisible();
  expect(boardIdOf(page)).toBe(boardId);
});

test('prints one sheet per page through the print dialog', async ({ page }) => {
  await boardWithStrokes(page);
  await page.evaluate(() => {
    const w = window as unknown as { printed: number };
    w.printed = 0;
    window.print = () => {
      w.printed += 1;
    };
  });
  await fileMenu(page, 'Print or save as PDF…');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed))
    .toBe(1);
  const sheets = page.locator('.cat-print-sheet img');
  await expect(sheets).toHaveCount(1);
  await expect(page.locator('.cat-print-root')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.cat-print-root')).toBeVisible();
  await expect(page.locator('#root')).toBeHidden();
  const size = await sheets.evaluate((img: HTMLImageElement) => img.naturalWidth);
  expect(size).toBeGreaterThan(0);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('.cat-print-root')).toHaveCount(0);
});
