import { expect, test } from '@playwright/test';

// Runs without a backend (CI): the sign-in page is public, so it always renders.
test('the app loads and shows the product name', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/login');

  await expect(page).toHaveTitle('Chalk-and-Talk Canvas');
  await expect(page.getByText('Chalk-and-Talk Canvas', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  expect(errors).toEqual([]);
});
