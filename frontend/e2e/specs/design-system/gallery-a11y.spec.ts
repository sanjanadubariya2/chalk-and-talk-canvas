import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';

// A1-T2: automated WCAG 2.2 AA scan of the /dev/ui gallery in the Light and Dark appearances, at
// laptop and flat-panel density. The gallery exists in development builds, which this suite runs.

type Theme = 'light' | 'dark';
type Density = 'compact' | 'comfortable' | 'touch';
const VIEWS = ['Foundations', 'Components'] as const;

// Entry animations fade from transparent; axe would measure mid-fade. Reduced motion makes them instant.
test.use({ reducedMotion: 'reduce' });

async function openGallery(page: Page, theme: Theme, density: Density) {
  await page.addInitScript(
    ([t, d]) => localStorage.setItem('cat.ui.appearance', JSON.stringify({ theme: t, density: d })),
    [theme, density] as const,
  );
  await page.goto('/dev/ui');
  await expect(page.getByText('Design review environment')).toBeVisible();
}

for (const theme of ['light', 'dark'] as const) {
  for (const density of ['compact', 'touch'] as const) {
    for (const view of VIEWS) {
      test(`${view} has no WCAG 2.2 AA violations (${theme}, ${density})`, async ({ page }) => {
        await openGallery(page, theme, density);
        await page.getByRole('button', { name: view, exact: true }).click();
        await expectNoAxeViolations(page);
      });
    }
  }
}

test('Auto follows the system colour scheme and passes the scan', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openGallery(page, 'light', 'compact');
  await page
    .getByRole('group', { name: 'Appearance' })
    .getByRole('button', { name: 'Auto' })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectNoAxeViolations(page);
});

test('open tabs, a menu and the dialog pass the scan', async ({ page }) => {
  await openGallery(page, 'light', 'compact');
  await page.getByRole('button', { name: 'Components', exact: true }).click();
  for (const tab of ['Tools', 'Copilot']) {
    await page.getByRole('tab', { name: tab }).click();
    await expectNoAxeViolations(page);
  }
  await page.getByRole('button', { name: 'Board actions' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Delete board…' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoAxeViolations(page);
});
