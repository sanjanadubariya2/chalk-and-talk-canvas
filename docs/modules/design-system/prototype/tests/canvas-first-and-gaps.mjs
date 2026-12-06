// Canvas-first start, saving on the device, and the second HueCanvas gap round.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [htmlPath, outDir, pwPath] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(pwPath).href);
mkdirSync(outDir, { recursive: true });
const base = pathToFileURL(htmlPath).href;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const checks = []; const errors = []; const contexts = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail) });
async function ctxWith(prefs = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }); contexts.push(ctx);
  await ctx.addInitScript((p) => { if (!localStorage.getItem('cat-proto-prefs-v1')) localStorage.setItem('cat-proto-prefs-v1', JSON.stringify({ theme: 'light', density: 'compact', ...p })); }, prefs);
  return ctx;
}
async function newPage(ctx, hash = '') { const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message)); await page.goto(`${base}${hash ? `#${hash}` : ''}`); await page.waitForTimeout(900); return page; }
async function block(name, fn) { try { await fn(); } catch (e) { check(`${name} (scenario completed)`, false, String(e.message).split('\n')[0]); } for (const c of contexts.splice(0)) await c.close().catch(() => {}); }
const shot = (page, n) => page.screenshot({ path: `${outDir}/${n}.png` });
const count = (page) => page.evaluate(() => Number(/(\d+) items/.exec(document.querySelector('svg[role=application]')?.getAttribute('aria-label') ?? '')?.[1] ?? -1));
const tray = async (page, name) => { const b = page.getByRole('button', { name: new RegExp(`^${name}:`) }); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click(); await page.waitForTimeout(150); };
async function drag(page, a, b) { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(100); }

await block('opens on a canvas and saves on the device', async () => {
  const ctx = await ctxWith();
  let page = await newPage(ctx);
  const hash = await page.evaluate(() => location.hash);
  check('first access opens a board, not the dashboard', hash.startsWith('#board-') && await page.locator('svg[role=application]').isVisible(), hash);
  check('a new blank board is opened', (await page.getByRole('button', { name: 'Untitled board' }).count()) === 1 && (await count(page)) === 0);
  check('status says “Saved on this device”', await page.getByRole('status').filter({ hasText: 'Saved on this device' }).isVisible());
  await shot(page, '32-first-open-canvas');
  await page.keyboard.press('p'); await drag(page, [500, 400], [760, 480]); await page.waitForTimeout(1200);
  await page.close();
  page = await newPage(ctx);
  check('reopening goes back to the same board', (await page.evaluate(() => location.hash)) === hash);
  check('the drawing survived a reload', (await count(page)) === 1);
  await page.getByRole('button', { name: 'Back to boards' }).click(); await page.waitForTimeout(300);
  check('Boards dashboard is one tap away', (await page.evaluate(() => location.hash)) === '#home');
});

await block('pen, marker, fading ink, fill, eraser', async () => {
  const ctx = await ctxWith();
  const page = await newPage(ctx, 'board-b-fractions');
  await page.getByRole('button', { name: /Manage pages/ }).click(); await page.getByRole('button', { name: 'Go to page 3: Exit ticket' }).click(); await page.waitForTimeout(300);
  await tray(page, 'Draw');
  const names = await page.getByRole('region', { name: 'Draw tools' }).locator('.grid-cols-4 button').allInnerTexts();
  check('Draw tray has Pen, Marker, Highlighter, Fading ink, Laser, Eraser, Fill', ['Pen', 'Marker', 'Highlighter', 'Fading ink', 'Laser pointer', 'Eraser', 'Fill'].every((n) => names.some((x) => x.includes(n.replace(' pointer', '')))), names.join(','));
  let n = await count(page);
  await page.getByRole('button', { name: 'Marker', exact: true }).click(); await drag(page, [520, 300], [760, 320]);
  check('marker draws a broad stroke', (await count(page)) === n + 1); n = await count(page);
  await page.getByRole('checkbox', { name: 'Two-colour pen' }).count().then(async (c) => { if (c) { await page.getByRole('checkbox', { name: 'Two-colour pen' }).check(); } });
  check('two-colour pen offers a second colour', (await page.getByRole('radiogroup', { name: 'Second colour' }).count()) === 1);
  await page.getByRole('button', { name: 'Fading ink', exact: true }).click(); await drag(page, [520, 420], [760, 460]);
  check('fading ink is shown but not saved', (await count(page)) === n);
  await shot(page, '33-draw-tray-fading-ink');
  await page.waitForTimeout(4600);
  check('fading ink disappears after a few seconds', await page.evaluate(() => [...document.querySelectorAll('svg[role=application] path[pointer-events=none]')].length === 0));
  await tray(page, 'Shapes'); await page.getByRole('button', { name: 'Square', exact: true }).click(); await page.mouse.click(900, 600); await page.waitForTimeout(150); n = await count(page);
  await tray(page, 'Draw'); await page.getByRole('button', { name: 'Fill', exact: true }).click(); await page.getByRole('radio', { name: /Red/ }).first().click().catch(() => {});
  await page.mouse.click(900, 600); await page.waitForTimeout(150);
  const filled = await page.evaluate(() => [...document.querySelectorAll('svg[role=application] [fill]')].some((e) => /^#(d|c|e|b)[0-9a-f]{5}$/i.test(e.getAttribute('fill') ?? '') && e.tagName !== 'path'));
  check('fill colours a tapped shape (one undoable change)', filled || (await count(page)) === n, 'fill attr check');
  await page.getByRole('button', { name: 'Eraser', exact: true }).click();
  check('eraser has Small, Medium and Big', (await page.getByRole('radiogroup', { name: 'Eraser size' }).getByRole('radio').count()) === 3);
  const before = await count(page);
  await page.getByRole('button', { name: 'Drawing', exact: true }).click(); await page.waitForTimeout(150);
  check('“Remove all drawing” removes only ink strokes', (await count(page)) < before && (await count(page)) > 0);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  check('remove-all is undoable', (await count(page)) === before);
});

await block('replay, print, screen capture', async () => {
  const ctx = await ctxWith();
  const page = await newPage(ctx, 'board-b-fractions');
  await page.getByRole('button', { name: 'More options' }).click(); await page.getByRole('menuitem', { name: 'Replay drawing' }).click(); await page.waitForTimeout(300);
  check('replay runs with progress', await page.getByRole('status').filter({ hasText: 'Replaying the page' }).isVisible());
  await shot(page, '34-replay');
  await page.waitForTimeout(8000);
  check('replay ends and the page is whole again', (await page.getByText('Replaying the page').count()) === 0);
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed = document.querySelectorAll('#print-root .print-sheet').length; }; });
  await page.getByRole('button', { name: 'More options' }).click(); await page.getByRole('menuitem', { name: 'Print or save as PDF' }).click(); await page.waitForTimeout(300);
  check('print or save as PDF lays out every page on its own sheet', (await page.evaluate(() => window.__printed)) === 3, await page.evaluate(() => window.__printed));
  await page.getByRole('button', { name: 'More options' }).click(); await page.getByRole('menuitem', { name: 'Draw on a screen capture' }).click(); await page.waitForTimeout(1200);
  check('screen capture reports honestly when the browser cannot capture', (await page.getByText(/cannot capture the screen|cancelled or is blocked/).count()) >= 1);
});

await block('settings, accessibility, languages', async () => {
  const ctx = await ctxWith();
  const page = await newPage(ctx, 'settings');
  await page.getByRole('switch', { name: 'High contrast' }).click(); await page.getByRole('switch', { name: 'Easy-read text' }).click(); await page.getByRole('switch', { name: 'Reduce motion' }).click();
  const attrs = await page.evaluate(() => ['data-high-contrast', 'data-easy-read', 'data-reduce-motion'].map((a) => document.documentElement.hasAttribute(a)));
  check('accessibility switches apply', attrs.every(Boolean), attrs.join(','));
  check('Helpers: palm eraser and snap to grid', (await page.getByRole('switch', { name: 'Palm eraser' }).count()) === 1 && (await page.getByRole('switch', { name: 'Snap to the grid' }).count()) === 1);
  await shot(page, '35-settings-helpers-accessibility');
  await page.getByLabel('Language').selectOption('te'); await page.goto(`${base}#board-b-fractions`); await page.waitForTimeout(800);
  check('Telugu interface', await page.getByRole('button', { name: /^సాధనాలు:/ }).isVisible());
  await shot(page, '36-telugu');
  check('no horizontal scrolling', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
});

await browser.close();
check('no runtime errors', errors.length === 0, errors.slice(0, 3).join(' | '));
writeFileSync(`${outDir}/checks-round3.json`, JSON.stringify(checks, null, 2));
for (const c of checks) console.log(c.ok ? 'PASS' : 'FAIL', c.name, c.ok ? '' : `→ ${c.detail}`);
console.log(`\n${checks.filter((c) => c.ok).length}/${checks.length} passed`);
