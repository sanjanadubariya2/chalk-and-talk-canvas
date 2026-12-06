import { expect, test } from '@playwright/test';

test('the app loads and shows the product name', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');

  await expect(page).toHaveTitle('Chalk-and-Talk Canvas');
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Chalk-and-Talk Canvas' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
  expect(errors).toEqual([]);
});
