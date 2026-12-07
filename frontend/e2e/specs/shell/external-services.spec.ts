import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { stubCapabilities, stubSignedIn } from '../../support/capabilities';

// E2E S7 (A1-T10, ADR-021): YouTube, search, translate and meeting links from the command bar, and
// honest offline states. Outside services are stubbed at the network layer, so the spec never
// contacts Google, YouTube or Zoom; it checks that the app opens the right address in a new tab.

const BOARD = '/boards/demo-layout';

async function stubOutsideServices(context: BrowserContext) {
  for (const host of [
    'https://www.google.com/**',
    'https://translate.google.com/**',
    'https://www.youtube-nocookie.com/**',
    'https://zoom.us/**',
  ]) {
    await context.route(host, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }),
    );
  }
}

async function openBoard(page: Page) {
  await stubCapabilities(page);
  await stubSignedIn(page);
  await stubOutsideServices(page.context());
  await page.goto(BOARD);
  await expect(page.getByRole('toolbar', { name: 'Board dock' })).toBeVisible();
}

async function runPhrase(page: Page, phrase: string) {
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Find tools and actions' });
  await dialog.getByRole('combobox', { name: 'Search tools and actions' }).fill(phrase);
  return dialog;
}

test.describe('S7: outside services (A1-T10)', () => {
  test('a typed search opens Google in a new tab', async ({ page }) => {
    await openBoard(page);
    const dialog = await runPhrase(page, 'search for volcanoes');
    await expect(dialog.getByRole('option').first()).toContainText(
      'Search Google (opens in a new tab)',
    );
    const popup = page.waitForEvent('popup');
    await page.keyboard.press('Enter');
    expect((await popup).url()).toBe('https://www.google.com/search?q=volcanoes');
  });

  test('translate and meeting links open in a new tab; unknown phrases are refused', async ({
    page,
  }) => {
    await openBoard(page);
    let popup = page.waitForEvent('popup');
    await runPhrase(page, 'translate good morning into Hindi');
    await page.keyboard.press('Enter');
    const translate = new URL((await popup).url());
    expect(translate.origin).toBe('https://translate.google.com');
    expect(translate.searchParams.get('tl')).toBe('hi');
    expect(translate.searchParams.get('text')).toBe('good morning');

    popup = page.waitForEvent('popup');
    await runPhrase(page, 'join https://zoom.us/j/123456789');
    await page.keyboard.press('Enter');
    expect((await popup).url()).toBe('https://zoom.us/j/123456789');

    const dialog = await runPhrase(page, 'translate hello into Klingon');
    await expect(dialog.getByText(/Klingon/)).toBeVisible();
  });

  test('a YouTube link plays in a window with the privacy-enhanced embed', async ({ page }) => {
    await openBoard(page);
    await runPhrase(page, 'play https://youtu.be/dQw4w9WgXcQ?t=42');
    await page.keyboard.press('Enter');
    const win = page.getByRole('dialog', { name: 'YouTube video' });
    await expect(win.getByTitle('YouTube video player')).toHaveAttribute(
      'src',
      /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?.*start=42/,
    );
    await expect(win.getByRole('link', { name: /Open on YouTube/ })).toBeVisible();
  });

  test('offline, the search window says what needs the internet and does not search', async ({
    page,
    context,
  }) => {
    await openBoard(page);
    await runPhrase(page, 'open google search');
    await page.keyboard.press('Enter');
    const win = page.getByRole('dialog', { name: 'Google search' });
    await expect(win).toBeVisible();
    await context.setOffline(true);
    await expect(win.getByText('You’re offline. Searching needs the internet.')).toBeVisible();
    await expect(win.getByRole('button', { name: /Search Google/ })).toBeDisabled();
    await context.setOffline(false);
    await expect(win.getByRole('button', { name: /Search Google/ })).toBeEnabled();
  });
});
