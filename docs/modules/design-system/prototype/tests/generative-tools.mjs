// Generative teaching tools: molecule builder, equation balancer, atoms, graph studio, practice, factors,
// sequences, probability tree, written methods, tracing. Usage (from frontend/e2e):
//   node <this file> <dist/index.html> <outDir for screenshots> <@playwright/test index.mjs>
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [htmlPath, outDir, pwPath] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(pwPath).href);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
await ctx.addInitScript(() => localStorage.setItem('cat-proto-prefs-v1', JSON.stringify({ theme: 'light', density: 'compact' })));
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const checks = []; const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail) });
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (completed)`, false, String(e.message).split('\n')[0]); } };
const count = () => page.evaluate(() => Number(/(\d+) items/.exec(document.querySelector('svg[role=application]')?.getAttribute('aria-label') ?? '')?.[1] ?? -1));
const pages = () => page.evaluate(() => Number(/of (\d+)\./.exec(document.querySelector('[aria-label*="Manage pages"]')?.getAttribute('aria-label') ?? '')?.[1]));
const shot = (n) => page.screenshot({ path: `${outDir}/${n}.png` });
async function open(cmd, title) { if (!(await page.locator('#command-input').count())) await page.getByRole('button', { name: 'Voice and commands' }).click(); await page.locator('#command-input').fill(cmd); await page.keyboard.press('Enter'); await page.waitForTimeout(900); await page.getByRole('button', { name: 'Close command bar' }).click(); return page.getByRole('dialog', { name: title }); }
const close = async (w, title) => { await w.getByRole('button', { name: `Close ${title}` }).click(); };

await page.goto(`${pathToFileURL(htmlPath).href}#board-b-fractions`); await page.waitForTimeout(900);
await page.getByRole('button', { name: /Manage pages/ }).click(); await page.getByRole('button', { name: 'Go to page 3: Exit ticket' }).click(); await page.waitForTimeout(300);

await step('molecule builder', async () => {
  const w = await open('open molecule builder', 'Molecule builder');
  await w.locator('#mol-input').fill('H2O'); await page.waitForTimeout(400);
  check('molecule: H2O is bent with 2 lone pairs', (await w.getByText('bent, 2 lone pairs').count()) === 1 && (await w.locator('[aria-live]').first().innerText()).includes('H₂O'));
  await w.locator('#mol-input').fill('CC(=O)O'); await page.waitForTimeout(400);
  check('molecule: SMILES CC(=O)O is ethanoic acid (carboxylic acid, 60.05 g/mol)', (await w.getByText('carboxylic acid').count()) === 1 && (await w.getByText('60.05 g/mol').count()) === 1);
  await w.locator('#mol-input').fill('caffeine'); await page.waitForTimeout(600);
  check('molecule: caffeine by name is C8H10N4O2', (await w.locator('[aria-live]').first().innerText()).includes('C₈H₁₀N₄O₂'));
  await shot('37-molecule-3d-caffeine');
  await w.locator('#mol-input').fill('C2H6O'); await page.waitForTimeout(400);
  check('molecule: a formula builds one isomer and says others exist', (await w.getByText(/Other isomers exist/).count()) === 1);
  await w.getByRole('button', { name: 'Skeletal', exact: true }).click(); await page.waitForTimeout(200);
  check('molecule: skeletal formula preview', await w.getByRole('img', { name: /Skeletal formula/ }).isVisible());
  await w.getByRole('button', { name: 'Displayed formula', exact: true }).click(); await page.waitForTimeout(200);
  await shot('38-molecule-displayed-formula');
  const n = await count(); await w.getByRole('button', { name: 'Structure as editable lines' }).click(); await page.waitForTimeout(150);
  check('molecule: structure placed as editable lines and labels', (await count()) > n + 10);
  await w.locator('#mol-input').fill('C9Z'); await page.waitForTimeout(200);
  check('molecule: bad input is explained', (await w.getByRole('status').innerText()).length > 10);
  await close(w, 'Molecule builder');
});
await step('equation balancer', async () => {
  const w = await open('open equation balancer', 'Equation balancer');
  await w.locator('#eq-input').fill('Fe + O2 -> Fe2O3'); await page.waitForTimeout(150);
  check('balancer: 4Fe + 3O₂ → 2Fe₂O₃', (await w.getByRole('status').innerText()).replace(/\s/g, '') === '4Fe+3O₂→2Fe₂O₃', await w.getByRole('status').innerText());
  await w.locator('#eq-input').fill('KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2'); await page.waitForTimeout(150);
  check('balancer: permanganate needs 16 HCl', (await w.getByRole('status').innerText()).includes('16HCl'));
  await shot('39-equation-balancer');
  await close(w, 'Equation balancer');
});
await step('atoms', async () => {
  const w = await open('open atoms and electrons', 'Atoms and electrons');
  await w.locator('#atom-input').fill('Cu'); await page.waitForTimeout(150);
  check('atoms: copper is 3d¹⁰ 4s¹', (await w.getByRole('status').innerText()).includes('3d¹⁰ 4s¹'));
  await w.locator('#atom-input').fill('Na'); await w.getByRole('button', { name: '+1', exact: true }).click(); await page.waitForTimeout(150);
  check('atoms: Na⁺ has shells 2, 8', (await w.getByText('2, 8', { exact: true }).count()) >= 1);
  await shot('40-atoms-bohr');
  const n = await count(); await w.getByRole('button', { name: 'Diagram on board' }).click(); await page.waitForTimeout(150);
  check('atoms: Bohr diagram placed', (await count()) > n + 10);
  await close(w, 'Atoms and electrons');
});
await step('graph studio', async () => {
  const w = await open('open graph studio', 'Graph studio');
  check('graph: a, h and k become sliders', (await w.getByRole('slider').count()) === 3);
  check('graph: turning point (1, -2) found', (await w.getByText(/\(1, -2\)/).count()) >= 1, await w.locator('dl').innerText());
  await w.locator('#gs-expr-1').fill('x'); await page.waitForTimeout(150);
  check('graph: intersections with a second function', (await w.getByText('Intersections:').count()) === 1);
  await shot('41-graph-studio');
  const n = await count(); await w.getByRole('button', { name: 'Put on board as editable ink' }).click(); await page.waitForTimeout(150);
  check('graph: placed as editable ink', (await count()) > n + 20);
  await close(w, 'Graph studio');
});
await step('practice', async () => {
  const w = await open('open practice question generator', 'Practice questions');
  check('practice: 8 questions', (await w.getByRole('list', { name: 'Questions' }).locator('li').count()) === 8);
  const before = await w.getByRole('list', { name: 'Questions' }).innerText();
  await w.getByRole('button', { name: 'New set' }).click(); await page.waitForTimeout(100);
  check('practice: “New set” makes different questions', (await w.getByRole('list', { name: 'Questions' }).innerText()) !== before);
  await shot('42-practice');
  const p0 = await pages(); await w.getByRole('button', { name: 'Answers on a new page' }).click(); await page.waitForTimeout(200);
  check('practice: answers on their own page', (await pages()) === p0 + 1);
  await close(w, 'Practice questions');
});
await step('factors, sequences, probability, written, tracing', async () => {
  let w = await open('open prime factors', 'Prime factors, HCF and LCM');
  check('factors: 360 = 2³ × 3² × 5, HCF(360, 84) = 12', (await w.getByRole('status').innerText()) === '2³ × 3² × 5' && (await w.getByText('HCF =').count()) === 1 && (await w.locator('dd', { hasText: /^12$/ }).count()) === 1);
  await close(w, 'Prime factors, HCF and LCM');
  w = await open('open sequences', 'Sequences');
  check('sequences: 3, 7, 11, 15, 19 → 4n − 1', (await w.getByRole('status').innerText()) === '4n − 1');
  await close(w, 'Sequences');
  w = await open('open probability tree', 'Probability tree');
  check('probability: P(red and blue) = 3/5 without replacement', (await w.getByRole('list', { name: 'Combined probabilities' }).innerText()).includes('3/5'));
  await shot('43-probability-tree');
  await close(w, 'Probability tree');
  w = await open('open written methods', 'Written methods');
  check('written: 7452 ÷ 6 = 1242', (await w.getByRole('status').innerText()) === '7452 ÷ 6 = 1242');
  await w.getByRole('button', { name: 'Long ×', exact: true }).click(); await w.locator('#wm-a').fill('47'); await w.locator('#wm-b').fill('36'); await page.waitForTimeout(100);
  check('written: 47 × 36 = 1692', (await w.getByRole('status').innerText()) === '47 × 36 = 1692');
  await close(w, 'Written methods');
  w = await open('open handwriting tracing sheet', 'Tracing sheet');
  const p0 = await pages(); await w.getByRole('button', { name: 'Add as a new page' }).click(); await page.waitForTimeout(200);
  check('tracing: sheet added as a new page', (await pages()) === p0 + 1);
  await shot('44-tracing-sheet');
});
await browser.close();
check('no runtime errors', errors.length === 0, errors.slice(0, 3).join(' | '));
for (const c of checks) console.log(c.ok ? 'PASS' : 'FAIL', c.name, c.ok ? '' : `→ ${c.detail}`);
console.log(`\n${checks.filter((c) => c.ok).length}/${checks.length} passed`);
