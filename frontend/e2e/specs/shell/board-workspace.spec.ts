import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';
import { stubCapabilities, stubSignedIn } from '../../support/capabilities';

// A1-T6: the full-screen board workspace in the prototype layout, across devices (ADR-025).
// The canvas is A1-T4's (specs/board, real backend). These layout checks use an address that cannot
// be a board, so the page needs no backend: it says there is no board there and opens nothing.

const BOARD = '/boards/demo-layout';
const REVIEW_DIR = resolve(
  import.meta.dirname,
  '../../../../docs/modules/design-system/review/a1-t6-2026-12-06',
);

/** Review screenshots are written only on request, so ordinary runs leave the tree clean. */
async function capture(page: Page, name: string) {
  if (process.env['CAT_CAPTURE_SCREENSHOTS'] !== '1') return;
  mkdirSync(REVIEW_DIR, { recursive: true });
  await page.screenshot({ path: resolve(REVIEW_DIR, `${name}.png`) });
}

async function openBoard(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript(
    (prefs) => localStorage.setItem('cat.ui.appearance', JSON.stringify(prefs)),
    { theme, density: 'auto' },
  );
  await stubCapabilities(page);
  await stubSignedIn(page);
  await page.goto(BOARD);
  await expect(page.getByRole('heading', { level: 1, name: 'Board not found' })).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Board dock' })).toBeVisible();
  await expect(page.getByTestId('board-canvas')).toBeVisible();
}

async function noHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Element is not rendered');
  return box;
}

/** Every button in the container is at least `min` px in both directions. */
async function expectTargets(container: Locator, min: number) {
  const buttons = await container.getByRole('button').all();
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    const name = (await button.getAttribute('aria-label')) ?? (await button.textContent());
    const box = await boxOf(button);
    expect(box.height, `${name} height`).toBeGreaterThanOrEqual(min);
    expect(box.width, `${name} width`).toBeGreaterThanOrEqual(min);
  }
}

function dock(page: Page) {
  return page.getByRole('toolbar', { name: 'Board dock' });
}

function workspace(page: Page) {
  return page.locator('[data-dock-side]');
}

test.describe('laptop, 1440 × 900, mouse', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('light: prototype layout, honest no-board state and no axe violations', async ({ page }) => {
    await openBoard(page, 'light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(workspace(page)).toHaveAttribute('data-dock-side', 'left');
    // Nothing is open, so nothing claims to be saved.
    await expect(page.locator('[data-save-status]')).toHaveText('Not open');
    await expect(
      page.getByRole('heading', { name: 'There’s no board at this address' }),
    ).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeVisible();
    await noHorizontalScroll(page);

    // The canvas area fills the board area (on a real board, CanvasView fills it).
    const canvas = page.getByTestId('board-canvas');
    const canvasBox = await boxOf(canvas);
    expect(canvasBox.width).toBeGreaterThan(800);
    expect(canvasBox.height).toBeGreaterThan(600);

    // Dock on the left edge, actions at the top.
    const dockBox = await boxOf(dock(page));
    expect(dockBox.x).toBeLessThan(40);
    const actions = await boxOf(page.getByRole('group', { name: 'Board actions' }));
    expect(actions.y).toBeLessThan(80);
    await expect(page.getByRole('button', { name: 'Zoom level' })).toHaveText(/–\s*%/);

    await capture(page, 'laptop-light');
    await expectNoAxeViolations(page);
  });

  test('dark: same layout, no axe violations, with a tray open', async ({ page }) => {
    await openBoard(page, 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await capture(page, 'laptop-dark');
    await expectNoAxeViolations(page);

    await dock(page).getByRole('button', { name: 'Tools', exact: true }).click();
    const tray = page.getByRole('region', { name: 'Tools', exact: true });
    await expect(tray).toBeVisible();
    await expect(tray.getByRole('tab')).toHaveText(['Maths', 'Geometry', 'Science', 'Geography']);
    await capture(page, 'laptop-dark-tools-tray');
    await expectNoAxeViolations(page);
  });

  test('keyboard: Tab into the dock, arrows to Draw, Enter opens, Escape closes', async ({
    page,
  }) => {
    // Dock order: Select, Pan, Pen, then the trays (Draw first).
    await openBoard(page);
    await page.getByRole('link', { name: 'Back to boards' }).focus();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      if (await dock(page).evaluate((el) => el.contains(document.activeElement))) break;
    }
    await expect(dock(page).getByRole('button', { name: 'Select', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(dock(page).getByRole('button', { name: 'Pen', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    const draw = dock(page).getByRole('button', { name: 'Draw', exact: true });
    await expect(draw).toBeFocused();

    await page.keyboard.press('Enter');
    const tray = page.getByRole('region', { name: 'Draw', exact: true });
    await expect(tray).toBeVisible();
    await expect(tray).toBeFocused();
    await expect(draw).toHaveAttribute('aria-expanded', 'true');
    await capture(page, 'laptop-draw-tray');

    await page.keyboard.press('Escape');
    await expect(tray).toBeHidden();
    await expect(draw).toBeFocused();
    await expect(draw).toHaveAttribute('aria-expanded', 'false');
  });

  test('Ctrl K opens the command bar, which explains unavailable features', async ({ page }) => {
    await openBoard(page);
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Find tools and actions' });
    await expect(dialog).toBeVisible();
    await page.keyboard.type('protractor');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('status')).toContainText('Protractor: not available yet.');
    await capture(page, 'laptop-command-bar');
    await expectNoAxeViolations(page);
  });

  test('Settings opens in a tool window and moves the dock to the right', async ({ page }) => {
    await openBoard(page);
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    const win = page.getByRole('dialog', { name: 'Settings' });
    await expect(win).toBeVisible();
    await win
      .getByRole('group', { name: 'Dock position' })
      .getByText('Right', { exact: true })
      .click();
    await expect(workspace(page)).toHaveAttribute('data-dock-side', 'right');
    const viewport = page.viewportSize();
    const dockBox = await boxOf(dock(page));
    expect(dockBox.x + dockBox.width).toBeGreaterThan((viewport?.width ?? 0) - 40);
    await capture(page, 'laptop-settings-window');
    await expectNoAxeViolations(page);
  });
});

test.describe('interactive flat panel, 1920 × 1080, touch', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: true, isMobile: true });

  test('touch density: 48 px targets and the actions within reach at the bottom', async ({
    page,
  }) => {
    await openBoard(page);
    await expect(page.locator('html')).toHaveAttribute('data-density', 'touch');
    await noHorizontalScroll(page);

    const actions = page.getByRole('group', { name: 'Board actions' });
    const viewport = page.viewportSize();
    const box = await boxOf(actions);
    expect(box.y + box.height).toBeGreaterThan((viewport?.height ?? 0) - 160);
    await expectTargets(actions, 48);
    await expectTargets(dock(page), 48);
    await expectTargets(page.getByRole('group', { name: 'Pages' }), 48);
    await expectTargets(page.getByRole('group', { name: 'Zoom' }), 48);

    await capture(page, 'ifp-touch');
    await expectNoAxeViolations(page);

    await dock(page).getByRole('button', { name: 'Draw', exact: true }).tap();
    await expect(page.getByRole('region', { name: 'Draw', exact: true })).toBeVisible();
    await capture(page, 'ifp-touch-draw-tray');
  });
});

test.describe('tablet landscape, 1180 × 820, touch', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

  test('dock on the left, 44 px targets, sidebar closed until asked for', async ({ page }) => {
    await openBoard(page);
    await expect(workspace(page)).toHaveAttribute('data-dock-side', 'left');
    await noHorizontalScroll(page);
    await expectTargets(dock(page), 44);
    await expectTargets(page.getByRole('group', { name: 'Board actions' }), 44);
    await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeHidden();
    await capture(page, 'tablet-landscape');
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Sidebar', exact: true }).tap();
    await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeVisible();
    await capture(page, 'tablet-landscape-sidebar');
    await expectNoAxeViolations(page);
  });
});

test.describe('tablet portrait, 820 × 1180, touch', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

  test('dock at the bottom with 44 px targets', async ({ page }) => {
    await openBoard(page);
    await expect(workspace(page)).toHaveAttribute('data-dock-side', 'bottom');
    await noHorizontalScroll(page);
    const viewport = page.viewportSize();
    const dockBox = await boxOf(dock(page));
    expect(dockBox.y + dockBox.height).toBeGreaterThan((viewport?.height ?? 0) - 160);
    await expectTargets(dock(page), 44);
    await capture(page, 'tablet-portrait');
    await expectNoAxeViolations(page);
  });
});

test.describe('phone, 360 × 740, touch', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('reduced layout: dock at the bottom, no horizontal scroll', async ({ page }) => {
    await openBoard(page);
    await expect(workspace(page)).toHaveAttribute('data-dock-side', 'bottom');
    await noHorizontalScroll(page);
    const viewport = page.viewportSize();
    const dockBox = await boxOf(dock(page));
    expect(dockBox.y + dockBox.height).toBeGreaterThan((viewport?.height ?? 0) - 100);
    expect(dockBox.x).toBeGreaterThanOrEqual(0);
    expect(dockBox.x + dockBox.width).toBeLessThanOrEqual(viewport?.width ?? 0);
    await expectTargets(dock(page), 44);
    await expect(page.getByRole('group', { name: 'Zoom' })).toHaveCount(0);
    await capture(page, 'phone');
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Sidebar', exact: true }).tap();
    await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeVisible();
    await noHorizontalScroll(page);
    await capture(page, 'phone-sidebar-sheet');
    await expectNoAxeViolations(page);
  });
});
