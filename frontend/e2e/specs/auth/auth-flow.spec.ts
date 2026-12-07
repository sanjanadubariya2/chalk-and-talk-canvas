import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../../support/axe';

// A1-T3 acceptance against the REAL backend (docker compose + `./gradlew bootRun`, proxied by the
// dev server). Opt-in, because the CI e2e job has no backend: CAT_E2E_BACKEND=1 pnpm e2e.
// Every run registers a fresh account with a random password; nothing is stored in the repository.
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');
test.describe.configure({ mode: 'serial' });

const run = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
const account = {
  name: `E2E Teacher ${run}`,
  email: `e2e-${run}@example.test`,
  password: randomBytes(12).toString('base64url'),
};

test('register → boards → reload keeps the session → sign out → sign in returns to the page', async ({
  page,
}) => {
  // A protected page while signed out goes to sign-in and remembers the page.
  await page.goto('/boards/e2e-return');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fboards%2Fe2e-return$/);
  await expectNoAxeViolations(page);

  // Register (the link keeps returnTo) and land on the original page.
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Create an account' })).toBeVisible();
  await page.getByLabel(/^Your name/).fill(account.name);
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/boards\/e2e-return$/);
  await expect(page.getByTestId('board-canvas')).toBeVisible();

  // The board list page shows who is signed in, and a reload keeps the session (SESSION cookie).
  await page.goto('/boards');
  const accountMenu = page.getByRole('button', { name: `Account: ${account.name}` });
  await expect(accountMenu).toBeVisible();
  await page.reload();
  await expect(accountMenu).toBeVisible();

  // Sign out: back to sign-in, and protected pages are closed again.
  await accountMenu.click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/boards/e2e-return');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fboards%2Fe2e-return$/);

  // A wrong password gets the generic message from a real 401.
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(`${account.password}-wrong`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('The email or password is not correct.');

  // The right password signs in and returns to the remembered page.
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/boards\/e2e-return$/);
});

test('registering the same email again is refused with the real 409', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel(/^Your name/).fill(account.name);
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toContainText('An account with this email already exists.');
  await expect(page).toHaveURL(/\/register$/);
});

test('an ended session sends the teacher to sign-in', async ({ page, context }) => {
  await page.goto('/login');
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/boards$/);

  // The server-side session disappears (cookie cleared, as after expiry); the next visit to a
  // protected page asks the server, gets 401 and goes to sign-in with the page remembered.
  await context.clearCookies();
  await page.goto('/boards/e2e-expired');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fboards%2Fe2e-expired$/);
});
