import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';
import { stubCapabilities, stubNoBoards, stubSignedIn } from '../../support/capabilities';

// A1-T5 layout check (ADR-025): phone, tablet, desktop and interactive flat panel widths.

async function noHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

async function boxOf(page: Page, name: string) {
  const box = await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name })
    .boundingBox();
  if (!box) throw new Error(`${name} is not rendered`);
  return box;
}

test.describe('phone, 360 px, touch', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('no horizontal scroll, navigation at the bottom, 44 px targets', async ({ page }) => {
    await stubCapabilities(page);
    await stubSignedIn(page);
    await stubNoBoards(page);
    await page.goto('/boards');
    await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
    await noHorizontalScroll(page);

    const viewport = page.viewportSize();
    const boards = await boxOf(page, 'Boards');
    expect(boards.y + boards.height).toBeGreaterThan((viewport?.height ?? 0) - 80);
    expect(boards.height).toBeGreaterThanOrEqual(44);
    expect(boards.width).toBeGreaterThanOrEqual(44);
    const appearance = await page.getByRole('button', { name: /Appearance/ }).boundingBox();
    expect(appearance?.height).toBeGreaterThanOrEqual(44);
    expect(appearance?.width).toBeGreaterThanOrEqual(44);

    // The content is not hidden behind the bottom bar.
    await page.getByRole('button', { name: /Appearance/ }).tap();
    await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeVisible();
    await page.getByRole('menuitemradio', { name: 'Dark' }).tap();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expectNoAxeViolations(page);
  });

  test('the capabilities failure is visible and does not cause horizontal scroll', async ({
    page,
  }) => {
    await stubCapabilities(page, 'unavailable');
    await stubSignedIn(page);
    await stubNoBoards(page);
    await page.goto('/boards');
    await expect(page.getByRole('alert')).toContainText('Server features are unavailable.');
    await noHorizontalScroll(page);
    await expectNoAxeViolations(page);
  });
});

test.describe('tablet portrait, 768 px, touch', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });

  test('navigation moves into the top bar with 44 px targets', async ({ page }) => {
    await stubCapabilities(page);
    await stubSignedIn(page);
    await stubNoBoards(page);
    await page.goto('/boards');
    await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
    await noHorizontalScroll(page);
    const boards = await boxOf(page, 'Boards');
    expect(boards.y).toBeLessThan(80);
    expect(boards.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('desktop, 1280 px, mouse', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('navigation in the top bar, keyboard reachable, not-found page', async ({ page }) => {
    await stubCapabilities(page);
    await stubSignedIn(page);
    await stubNoBoards(page);
    await page.goto('/boards');
    await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
    await noHorizontalScroll(page);
    expect((await boxOf(page, 'Boards')).y).toBeLessThan(60);

    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Chalk-and-Talk Canvas' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Boards' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /Appearance/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitemradio', { name: 'Light' })).toBeVisible();
    await page.keyboard.press('Escape');

    await expectNoAxeViolations(page);

    await page.goto('/no/such/page');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to boards' }).click();
    await expect(page).toHaveURL(/\/boards$/);
  });
});

test.describe('interactive flat panel, 1920 px, touch', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: true, isMobile: true });

  test('touch density gives targets of at least 48 px', async ({ page }) => {
    await stubCapabilities(page);
    await stubSignedIn(page);
    await stubNoBoards(page);
    await page.goto('/boards');
    await expect(page.locator('html')).toHaveAttribute('data-density', 'touch');
    await noHorizontalScroll(page);
    expect((await boxOf(page, 'Boards')).height).toBeGreaterThanOrEqual(48);
    const appearance = await page.getByRole('button', { name: /Appearance/ }).boundingBox();
    expect(appearance?.height).toBeGreaterThanOrEqual(48);
  });
});
