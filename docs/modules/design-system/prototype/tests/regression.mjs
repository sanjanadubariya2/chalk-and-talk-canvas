// Regression checks for the prototype's core flows. Usage (from frontend/e2e, which has Playwright):
//   node <this file> <dist/index.html> <@playwright/test index.mjs>
import { pathToFileURL } from 'node:url';
const [htmlPath, pwPath] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(pwPath).href);
const base = pathToFileURL(htmlPath).href;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const checks = []; const errors = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail) });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
await ctx.addInitScript(() => localStorage.setItem('cat-proto-prefs-v1', JSON.stringify({ theme: 'light', density: 'compact', palmErase: true })));
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
page.on('pageerror', (e) => errors.push(e.message));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (completed)`, false, String(e.message).split('\n')[0]); } };
const count = () => page.evaluate(() => Number(/(\d+) items/.exec(document.querySelector('svg[role=application]')?.getAttribute('aria-label') ?? '')?.[1] ?? -1));
async function drag(a, b) { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(120); }
const tray = async (name) => { const b = page.getByRole('button', { name: new RegExp(`^${name}:`) }); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click(); await page.waitForTimeout(150); };

for (const r of ['home', 'library', 'toolbox', 'settings', 'review']) {
  await step(`route #${r}`, async () => { await page.goto(`${base}#${r}`); await page.waitForTimeout(500); check(`route #${r} renders`, (await page.locator('main, [role=main], h1').count()) > 0); });
}
await page.goto(`${base}#board-b-fractions`); await page.waitForTimeout(800);
await step('trays', async () => {
  for (const c of ['Draw', 'Text', 'Shapes', 'Insert', 'Tools', 'Classroom', 'Media & web', 'Live lesson']) {
    await tray(c); check(`tray ${c} opens`, await page.getByRole('region', { name: `${c} tools` }).isVisible());
    await page.keyboard.press('Escape');
  }
});
await step('ink and shapes', async () => {
  await page.getByRole('button', { name: /Manage pages/ }).click(); await page.getByRole('button', { name: 'Go to page 3: Exit ticket' }).click(); await page.waitForTimeout(300);
  let n = await count();
  await page.keyboard.press('p'); await drag([500, 300], [760, 360]);
  check('pen draws with the mouse', (await count()) === n + 1); n = await count();
  await tray('Shapes'); await page.getByRole('button', { name: 'Pentagon', exact: true }).click(); await page.mouse.click(900, 520); await page.waitForTimeout(150);
  check('shape placed by tapping', (await count()) === n + 1); n = await count();
  await page.keyboard.press('Escape'); await page.keyboard.press('v');
  await drag([900, 520], [980, 560]);
  check('select and move keeps the item count', (await count()) === n);
  await page.keyboard.press('e'); await drag([480, 300], [780, 362]);
  check('eraser removes the stroke', (await count()) === n - 1);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  check('undo restores it', (await count()) === n);
});
await step('windows and commands', async () => {
  await page.keyboard.press('Control+k');
  for (const [cmd, title] of [['open calculator', 'Calculator'], ['open fractions', 'Fractions'], ['open the periodic table', 'Periodic table'], ['set a timer for 1 minute', 'Timer'], ['mind map', 'Insert a format']]) {
    await page.locator('#command-input').fill(cmd); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    check(`command “${cmd}” opens ${title}`, (await page.getByRole('dialog', { name: title }).count()) === 1);
  }
  await page.locator('#command-input').fill('close all windows'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  check('close all windows', (await page.getByRole('dialog', { name: 'Calculator' }).count()) === 0);
});
await step('sidebar and dialogs', async () => {
  for (const tab of ['Properties', 'Toolbox', 'Library', 'Copilot']) { await page.getByRole('tab', { name: tab }).click(); await page.waitForTimeout(100); check(`sidebar ${tab}`, (await page.getByRole('tab', { name: tab, selected: true }).count()) === 1); }
  await page.getByRole('button', { name: 'Share' }).click(); check('share dialog', await page.getByRole('dialog').filter({ hasText: 'no link has been created' }).isVisible()); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Teach' }).click(); await page.waitForTimeout(150); check('teach mode', await page.getByRole('button', { name: 'Exit teach mode' }).isVisible()); await page.getByRole('button', { name: 'Exit teach mode' }).click();
});
await step('phone', async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
  check('phone: no horizontal scrolling', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
});
await browser.close();
check('no runtime errors', errors.length === 0, errors.slice(0, 3).join(' | '));
for (const c of checks) console.log(c.ok ? 'PASS' : 'FAIL', c.name, c.ok ? '' : `→ ${c.detail}`);
console.log(`\n${checks.filter((c) => c.ok).length}/${checks.length} passed`);
