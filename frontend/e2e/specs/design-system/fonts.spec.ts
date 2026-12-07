import { expect, test } from '@playwright/test';

// ADR-015: the shell renders in Atkinson Hyperlegible Next (body) and Bricolage Grotesque (headings),
// served from the app itself. No other UI typeface is declared and no font CDN is contacted.
const UI_FAMILIES = ['Atkinson Hyperlegible Next', 'Bricolage Grotesque'];

test('the app uses only the ADR-015 typefaces, self-hosted', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') external.push(req.url());
  });

  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    const declared = [...document.fonts].map((f) => f.family.replace(/["']/g, ''));
    const loaded = [...document.fonts]
      .filter((f) => f.status === 'loaded')
      .map((f) => f.family.replace(/["']/g, ''));
    const first = (el: Element | null) =>
      el ? (getComputedStyle(el).fontFamily.split(',')[0] ?? '').replace(/["']/g, '').trim() : '';
    return {
      declared: [...new Set(declared)].sort(),
      loaded: [...new Set(loaded)].sort(),
      heading: first(document.querySelector('h1')),
      body: first(document.querySelector('p')),
    };
  });

  expect(fonts.declared).toEqual([...UI_FAMILIES].sort());
  expect(fonts.loaded).toEqual([...UI_FAMILIES].sort());
  expect(fonts.heading).toBe('Bricolage Grotesque');
  expect(fonts.body).toBe('Atkinson Hyperlegible Next');
  expect(external).toEqual([]);
});
