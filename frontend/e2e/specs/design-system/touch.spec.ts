import { expect, test, type Page } from '@playwright/test';

// A1-T2: touch interaction across the @cat/ui primitives, on a touch-enabled tablet viewport.
// Every interaction uses tap(), which dispatches touch events, not mouse clicks.
test.use({ hasTouch: true, isMobile: false, viewport: { width: 1180, height: 820 } });

async function open(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem(
      'cat.ui.appearance',
      JSON.stringify({ theme: 'light', density: 'comfortable' }),
    ),
  );
  await page.goto('/dev/ui');
  await page.getByRole('button', { name: 'Components', exact: true }).tap();
}

test('toolbar: tapping a tool selects it, visibly', async ({ page }) => {
  await open(page);
  const toolbar = page.getByRole('toolbar', { name: 'Example tools' });
  await toolbar.getByRole('radio', { name: 'Eraser' }).tap();
  await expect(toolbar.getByRole('radio', { name: 'Eraser' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(toolbar.getByRole('radio', { name: 'Pen' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  // The selection must be visible, not only exposed to assistive technology.
  const bg = (name: string) =>
    toolbar.getByRole('radio', { name }).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg('Eraser')).not.toBe(await bg('Pen'));
  expect(await bg('Eraser')).not.toBe('rgba(0, 0, 0, 0)');
});

test('tabs: switch with taps', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Copilot' }).tap();
  await expect(page.getByRole('tab', { name: 'Copilot' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toContainText('AI Teaching Copilot');
});

test('dropdown menu: opens and selects with taps', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Board actions' }).tap();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Open' }).tap();
  await expect(menu).toBeHidden();
});

test('dialog: opens, and a tap on the action closes it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Delete board…' }).tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep board' }).tap();
  await expect(dialog).toBeHidden();
});

test('select: opens and picks an option with taps', async ({ page }) => {
  await open(page);
  const select = page.getByRole('combobox', { name: 'Page background' });
  await select.tap();
  await page.getByRole('option', { name: 'Chalkboard' }).tap();
  await expect(select).toHaveText(/Chalkboard/);
});

test('popover: opens on tap and closes on a tap outside', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Pages', exact: true }).tap();
  const pop = page.getByRole('dialog', { name: 'Pages' });
  await expect(pop).toBeVisible();
  await page.getByRole('heading', { name: 'Components', level: 2 }).tap();
  await expect(pop).toBeHidden();
});

test('checkbox, switch and toast respond to taps', async ({ page }) => {
  await open(page);
  // Starts with "Page numbers" ticked and "Teacher notes" not, so the parent shows mixed.
  const parent = page.getByRole('checkbox', { name: 'Export everything' });
  const notes = page.getByRole('checkbox', { name: 'Teacher notes' });
  await expect(parent).toHaveAttribute('aria-checked', 'mixed');
  await notes.tap();
  await expect(notes).toHaveAttribute('aria-checked', 'true');
  await expect(parent).toHaveAttribute('aria-checked', 'true');
  await parent.tap();
  await expect(notes).toHaveAttribute('aria-checked', 'false');

  const sw = page.getByRole('switch');
  const before = await sw.getAttribute('aria-checked');
  await sw.tap();
  await expect(sw).not.toHaveAttribute('aria-checked', before ?? '');

  await page.getByRole('button', { name: 'Show toast' }).tap();
  const region = page.getByRole('region', { name: /Notifications/ });
  await expect(region.getByText('Board deleted')).toBeVisible();
  await region.getByRole('button', { name: 'Undo' }).tap();
  await expect(region.getByText('Board restored')).toBeVisible();
});

test('touch targets meet the tablet density size', async ({ page }) => {
  await open(page);
  const pen = page.getByRole('toolbar', { name: 'Example tools' }).getByRole('radio', {
    name: 'Pen',
  });
  const box = await pen.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
