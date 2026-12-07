import { expect, test, type Page } from '@playwright/test';
import { boardIdOf, drag, drawingArea, openCanvas, signUp } from '../../support/teacher';

/**
 * E2E S1 (delivery plan §4, Agent 2): draw with the board's tools, then undo and redo restore the
 * exact document. Real backend only (CAT_E2E_BACKEND=1): the document is read back from
 * `GET /api/v1/boards/{id}/document`, so "exact" means what the server stores, not pixels.
 *
 * The board dock (A1-T4) offers Pen directly, Highlighter in the Draw tray and straight lines in the
 * Shapes tray. Typed text and the shape library are "Not available yet" on the board page; that part
 * is `fixme` below until Agent 1 wires them.
 */
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

interface ServerDocument {
  pages: Record<string, unknown>;
  pageOrder: string[];
  elements: Record<string, { type: string; tool?: string }>;
}

async function serverDocument(page: Page, boardId: string): Promise<ServerDocument> {
  const response = await page.request.get(`/api/v1/boards/${boardId}/document`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ServerDocument;
}

/** Waits until the saved document has `count` elements (autosave is debounced, ADR-020). */
async function savedWith(page: Page, boardId: string, count: number): Promise<ServerDocument> {
  await expect
    .poll(async () => Object.keys((await serverDocument(page, boardId)).elements).length, {
      timeout: 20_000,
    })
    .toBe(count);
  return serverDocument(page, boardId);
}

/** Picks a tool from a dock tray; the tray closes once the tool is chosen. */
async function trayTool(page: Page, tray: string, entry: string) {
  await page.getByRole('button', { name: tray, exact: true }).click();
  await page.getByRole('button', { name: `Use ${entry}` }).click();
  await expect(page.getByRole('region', { name: tray, exact: true })).toBeHidden();
}

test('pen, highlighter and line, then undo and redo restore the exact document', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  const boardId = boardIdOf(page);
  const blank = await drawingArea(page, canvas);
  const empty = await savedWith(page, boardId, 0);

  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await drag(page, canvas, [130, 120], [260, 170]);
  await trayTool(page, 'Draw', 'Highlighter');
  await drag(page, canvas, [130, 200], [300, 210]);
  await trayTool(page, 'Shapes', 'Lines and arrows');
  await drag(page, canvas, [150, 260], [380, 300]);
  // The line tool leaves the new line selected; redo does not restore a selection, so clear it
  // (Select, then Escape) to compare the pictures of the content alone.
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await canvas.focus();
  await page.keyboard.press('Escape');
  const drawn = await drawingArea(page, canvas);
  expect(drawn.equals(blank)).toBe(false);

  const full = await savedWith(page, boardId, 3);
  const kinds = Object.values(full.elements)
    .map((e) => (e.type === 'stroke' ? `stroke:${e.tool}` : e.type))
    .sort();
  expect(kinds).toEqual(['line', 'stroke:highlighter', 'stroke:pen']);

  await canvas.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Z');
  const undone = await savedWith(page, boardId, 0);
  expect(undone.pages).toEqual(empty.pages);
  expect(undone.pageOrder).toEqual(empty.pageOrder);
  expect((await drawingArea(page, canvas)).equals(blank)).toBe(true);

  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Shift+Z');
  const redone = await savedWith(page, boardId, 3);
  // Exactly the same elements: ids, order keys, points, colours and styles.
  expect(redone.elements).toEqual(full.elements);
  expect(redone.pages).toEqual(full.pages);
  expect(redone.pageOrder).toEqual(full.pageOrder);
  expect((await drawingArea(page, canvas)).equals(drawn)).toBe(true);

  expect(errors).toEqual([]);
});

test.fixme('text and shapes, then undo and redo restore the exact document', () => {
  // Blocked: the Text tray's typed text and the Shapes tray's 2D shape library are "Not available
  // yet" on the board page; the engine's TextTool and ShapeTool exist (A2-T2). Enable once Agent 1
  // wires them, with the same server-side checks.
});
