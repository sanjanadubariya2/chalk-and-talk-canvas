import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';
import { signUp } from '../../support/teacher';

// A5-T1 acceptance against the REAL backend (no mocks): create a course, add units and lessons,
// reorder from the keyboard, create the lesson's board and open it. Needs A3-T5 (curriculum API,
// `features.curriculum: true`) and the shell's curriculum routes (CR-A5-10). Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/curriculum --workers=1
// Every test signs up a fresh account through the real /register page.
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

const UUID = '[0-9a-f-]{36}';

test('course → unit → lesson → linked board, against the server', async ({ page }) => {
  await signUp(page);

  await page.getByRole('link', { name: 'Courses' }).click();
  await expect(page).toHaveURL(/\/courses$/);
  await expect(page.getByText('No courses yet')).toBeVisible();
  await expectNoAxeViolations(page);

  // Course
  await page.getByRole('button', { name: 'New course' }).click();
  const courseDialog = page.getByRole('dialog', { name: 'New course' });
  await courseDialog.getByRole('textbox', { name: /Title/ }).fill('Algebra');
  await courseDialog.getByRole('textbox', { name: /Subject/ }).fill('Mathematics');
  await courseDialog.getByRole('button', { name: 'Create course' }).click();
  await expect(page).toHaveURL(new RegExp(`/courses/${UUID}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Algebra' })).toBeVisible();
  const courseUrl = page.url();

  // Units
  for (const title of ['Numbers', 'Equations']) {
    await page.getByRole('button', { name: 'Add unit' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add unit' });
    await dialog.getByRole('textbox', { name: /Unit title/ }).fill(title);
    await dialog.getByRole('button', { name: 'Add unit' }).click();
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
  }

  // Lessons
  for (const title of ['Integers', 'Fractions']) {
    await page.getByRole('button', { name: 'Add lesson to Numbers' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add lesson to Numbers' });
    await dialog.getByRole('textbox', { name: /Lesson title/ }).fill(title);
    await dialog.getByRole('button', { name: 'Add lesson' }).click();
    await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expectNoAxeViolations(page);

  // Reorder from the keyboard; the server keeps the new order.
  await page.getByRole('button', { name: 'Move unit Numbers down' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Moved unit Numbers to position 2 of 2.')).toBeVisible();
  await page.getByRole('button', { name: 'Move lesson Fractions up' }).focus();
  await page.keyboard.press('Enter');
  await page.reload();
  const units = page.getByRole('list', { name: 'Units' });
  await expect(units.getByRole('heading', { level: 2 })).toHaveText(['Equations', 'Numbers']);
  await expect(page.getByRole('list', { name: 'Lessons in Numbers' }).getByRole('link')).toHaveText(
    ['Fractions', 'Integers'],
  );

  // Lesson → its board
  await page.getByRole('link', { name: 'Integers', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/lessons/${UUID}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Integers' })).toBeVisible();
  await expect(page.getByText('No board is linked to this lesson.')).toBeVisible();
  await page.getByRole('button', { name: 'Create board for lesson' }).click();
  await expect(page.getByText('Created board "Integers"')).toBeVisible();

  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page).toHaveURL(new RegExp(`/boards/${UUID}$`));
  const boardUrl = page.url();
  await expect(page.getByRole('application', { name: 'Lesson board' })).toHaveAttribute(
    'data-status',
    'ready',
    { timeout: 20_000 },
  );

  // The link is stored on the server: the outline offers the same board after a fresh load.
  await page.goto(courseUrl);
  const openBoard = page.getByRole('link', { name: 'Open board for Integers' });
  await expect(openBoard).toBeVisible();
  await openBoard.click();
  await expect(page).toHaveURL(boardUrl);
});
