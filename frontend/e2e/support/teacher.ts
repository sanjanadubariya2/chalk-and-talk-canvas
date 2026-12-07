import { randomBytes } from 'node:crypto';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

/**
 * Real-backend helpers (A1-T4). Every account is new, with a random email and password made at
 * run time; nothing is stored in the repository.
 */
export interface TestAccount {
  name: string;
  email: string;
  password: string;
}

export function newAccount(): TestAccount {
  const run = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
  return {
    name: `E2E Teacher ${run}`,
    email: `e2e-${run}@example.test`,
    password: randomBytes(12).toString('base64url'),
  };
}

/** Signs up through the real /register page and waits for the board list. */
export async function signUp(
  page: Page,
  account: TestAccount = newAccount(),
): Promise<TestAccount> {
  await page.goto('/register');
  await page.getByLabel(/^Your name/).fill(account.name);
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/boards$/);
  return account;
}

/** The board canvas, once the board is open and the engine is drawing. */
export async function openCanvas(page: Page): Promise<Locator> {
  const canvas = page.getByRole('application', { name: 'Lesson board' });
  await expect(canvas).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
  return canvas;
}

/** The board's save status (ADR-020), as `data-save-status`. */
export function saveStatus(page: Page): Locator {
  return page.locator('[data-save-status]');
}

export async function expectSaved(page: Page, timeout = 15_000): Promise<void> {
  await expect(saveStatus(page)).toHaveAttribute('data-save-status', 'saved', { timeout });
  await expect(saveStatus(page)).toHaveText('Saved');
}

/** A pointer drag across the canvas, in canvas-relative CSS pixels. */
export async function drag(
  page: Page,
  canvas: Locator,
  from: [number, number],
  to: [number, number],
): Promise<void> {
  const box = await canvas.boundingBox();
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

/**
 * A picture of the drawing area only: a fixed part of the canvas that no floating bar covers, so
 * changes in the board chrome (save status, enabled undo) never change it.
 */
export async function drawingArea(page: Page, canvas: Locator): Promise<Buffer> {
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no box');
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  return page.screenshot({
    clip: { x: box.x + 100, y: box.y + 90, width: 340, height: 260 },
    animations: 'disabled',
  });
}

/** The board id from the current `/boards/{id}` URL. */
export function boardIdOf(page: Page): string {
  const id = /\/boards\/([0-9a-f-]{36})$/.exec(new URL(page.url()).pathname)?.[1];
  if (!id) throw new Error(`not on a board page: ${page.url()}`);
  return id;
}

/** The number of elements the server has for a board (through the signed-in session). */
export async function serverElementCount(
  from: Page | BrowserContext,
  boardId: string,
): Promise<number> {
  const response = await from.request.get(`/api/v1/boards/${boardId}/document`);
  expect(response.status()).toBe(200);
  const doc = (await response.json()) as { elements: Record<string, unknown> };
  return Object.keys(doc.elements).length;
}
