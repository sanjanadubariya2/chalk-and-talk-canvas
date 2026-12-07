import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { stubCapabilities, stubSignedIn } from '../../support/capabilities';
import { boardIdOf, expectSaved, openCanvas, signUp } from '../../support/teacher';
import type { EmulatedDevice } from '../../support/devices';

// A1-T17 (ADR-025): the board chrome on every device class of the matrix in playwright.config.ts.
// Each project runs only this file. Every result is EMULATION in desktop Chromium (viewport, DPR,
// touch and `pointer: coarse`); real interactive flat panels are A1-T9. The board address cannot
// be a board, so the chrome needs no backend.

const BOARD = '/boards/demo-layout';

function deviceOf(): EmulatedDevice {
  const device = test.info().project.metadata['device'] as EmulatedDevice | undefined;
  if (!device) throw new Error('Run this spec through an "emulation: …" project');
  return device;
}

async function openBoard(page: Page, density: 'auto' | 'compact' = 'auto') {
  await page.addInitScript(
    (prefs) => localStorage.setItem('cat.ui.appearance', JSON.stringify(prefs)),
    { theme: 'light', density },
  );
  await stubCapabilities(page);
  await stubSignedIn(page);
  await page.goto(BOARD);
  await expect(page.getByRole('heading', { level: 1, name: 'Board not found' })).toBeVisible();
  await expect(dock(page)).toBeVisible();
}

const dock = (page: Page) => page.getByRole('toolbar', { name: 'Board dock' });
const workspace = (page: Page) => page.locator('[data-dock-side]');

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Element is not rendered');
  return box;
}

/** Every visible button in `container` is at least `min` CSS px in both directions. */
async function expectTargets(container: Locator, min: number) {
  const buttons = await container.getByRole('button').all();
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    if (!(await button.isVisible())) continue;
    const name = (await button.getAttribute('aria-label')) ?? (await button.textContent());
    const box = await boxOf(button);
    expect.soft(box.height, `${name ?? 'button'} height`).toBeGreaterThanOrEqual(min);
    expect.soft(box.width, `${name ?? 'button'} width`).toBeGreaterThanOrEqual(min);
  }
}

/** Waits for opening animations (the trays scale in), so sizes are measured at rest. */
async function settled(locator: Locator) {
  await expect(locator).toBeVisible();
  await locator.evaluate((el) =>
    Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
  );
}

/** Board chrome groups that the device shows (the phone layout drops some). */
async function chromeGroups(page: Page): Promise<Locator[]> {
  const groups = [
    dock(page),
    page.getByRole('group', { name: 'Board actions' }),
    page.getByRole('group', { name: 'Pages' }),
    page.getByRole('group', { name: 'Zoom' }),
  ];
  const shown: Locator[] = [];
  for (const group of groups) if ((await group.count()) > 0) shown.push(group);
  return shown;
}

async function noHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/** Taps on touch devices, clicks otherwise: the same action must work with either. */
async function press(target: Locator) {
  if (deviceOf().touch) await target.tap();
  else await target.click();
}

test('emulation: layout, density and targets match the device class', async ({ page }) => {
  const device = deviceOf();
  test.info().annotations.push({
    type: 'emulation',
    description: `${device.name}: ${String(device.width)}×${String(device.height)} CSS px, DPR ${String(device.dpr)}, ${device.touch ? 'touch' : 'mouse'}`,
  });
  await openBoard(page);

  await expect(page.locator('html')).toHaveAttribute('data-density', device.expect.density);
  await expect(workspace(page)).toHaveAttribute('data-dock-side', device.expect.dockSide);
  await noHorizontalScroll(page);
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  if (device.expect.sidebarOpen) await expect(sidebar).toBeVisible();
  else await expect(sidebar).toBeHidden();
  if (device.expect.phone) await expect(page.getByRole('group', { name: 'Zoom' })).toHaveCount(0);

  if (device.expect.minTarget > 0) {
    for (const group of await chromeGroups(page))
      await expectTargets(group, device.expect.minTarget);
  }
  if (device.expect.density === 'touch') {
    // Flat panels: the board actions stay within reach at the bottom (MPD §3.5).
    const actions = await boxOf(page.getByRole('group', { name: 'Board actions' }));
    expect(actions.y + actions.height).toBeGreaterThan(device.height - 160);
  }
});

test('emulation: no hover-only actions; the dock and sidebar work by tap or click', async ({
  page,
}) => {
  await openBoard(page);
  // Nothing has been hovered: every chrome button is already visible and opaque.
  await page.mouse.move(0, 0);
  for (const group of await chromeGroups(page)) {
    for (const button of await group.getByRole('button').all()) {
      await expect(button).toBeVisible();
      const opacity = await button.evaluate((el) => Number(getComputedStyle(el).opacity));
      expect(opacity, (await button.getAttribute('aria-label')) ?? 'button').toBeGreaterThan(0.3);
    }
  }

  await press(dock(page).getByRole('button', { name: 'Draw', exact: true }));
  const tray = page.getByRole('region', { name: 'Draw', exact: true });
  await expect(tray).toBeVisible();
  await noHorizontalScroll(page);

  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  const toggle = page.getByRole('button', { name: 'Sidebar', exact: true });
  const open = await sidebar.isVisible();
  await press(toggle);
  if (open) await expect(sidebar).toBeHidden();
  else await expect(sidebar).toBeVisible();
});

test('emulation: touch targets stay at least 44 px when the teacher picks UI size Compact', async ({
  page,
}) => {
  const device = deviceOf();
  test.skip(!device.touch, 'a fine pointer has no minimum target size');
  await openBoard(page, 'compact');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  for (const group of await chromeGroups(page)) await expectTargets(group, 44);

  await dock(page).getByRole('button', { name: 'Draw', exact: true }).tap();
  const tray = page.getByRole('region', { name: 'Draw', exact: true });
  await settled(tray);
  await expectTargets(tray, 44);
});

// --- Phone: view, pan, zoom and draw with the pen (ADR-025), against the REAL backend. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e --project "emulation: phone 390×844 touch" specs/devices

interface ServerStroke {
  type: string;
  x: number;
  points: number[];
}

async function serverStrokes(page: Page): Promise<ServerStroke[]> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  const doc = (await response.json()) as { elements: Record<string, ServerStroke> };
  return Object.values(doc.elements).filter((e) => e.type === 'stroke');
}

/** World-space width of a stroke: its points are x, y, pressure triples relative to `x`. */
function strokeWidth(stroke: ServerStroke): number {
  const xs = stroke.points.filter((_, i) => i % 3 === 0);
  return Math.max(...xs) - Math.min(...xs);
}

/** A horizontal pen stroke through Chromium's input pipeline (pointerType "pen"). */
async function penStroke(cdp: CDPSession, x: number, y: number, length: number) {
  const send = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    px: number,
    buttons: number,
  ) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x: px,
      y,
      button: 'left',
      buttons,
      clickCount: 1,
      pointerType: 'pen',
      force: 0.5,
    });
  await send('mousePressed', x, 1);
  for (let i = 1; i <= 10; i++) await send('mouseMoved', x + (length * i) / 10, 1);
  await send('mouseReleased', x + length, 0);
}

/** Fingers moving together from `from` to `to` (one entry per finger), in 10 steps. */
async function touchGesture(cdp: CDPSession, from: [number, number][], to: [number, number][]) {
  const at = (t: number) =>
    from.map(([x, y], id) => {
      const [tx, ty] = to[id] ?? [x, y];
      return { x: x + (tx - x) * t, y: y + (ty - y) * t, id };
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 10) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('emulation: on a phone the board pans and zooms by touch and draws with the pen', async ({
  page,
}) => {
  const device = deviceOf();
  test.skip(!device.expect.phone, 'the reduced phone layout only');
  test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');
  test.setTimeout(90_000);
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);
  const box = await boxOf(canvas);
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + 60;
  const y = box.y + 120;

  await dock(page).getByRole('button', { name: 'Pen', exact: true }).tap();
  await penStroke(cdp, x, y, 100);
  await expectSaved(page);
  let strokes = await serverStrokes(page);
  expect(strokes).toHaveLength(1);

  // Once a pen has been used, one finger pans instead of drawing (palm rejection).
  await touchGesture(cdp, [[x + 150, y + 200]], [[x + 50, y + 200]]);
  await penStroke(cdp, x, y, 100);
  await expectSaved(page);
  strokes = await serverStrokes(page);
  expect(strokes).toHaveLength(2);
  // The board moved left under the finger, so the same screen point is further right on it.
  const [a = NaN, b = NaN] = strokes.map((s) => s.x).sort((p, q) => p - q);
  expect(b - a).toBeGreaterThan(50);

  // Two fingers spreading apart zoom in: the same 100 px stroke is shorter on the board.
  await touchGesture(
    cdp,
    [
      [x + 60, y + 250],
      [x + 160, y + 250],
    ],
    [
      [x + 10, y + 250],
      [x + 210, y + 250],
    ],
  );
  await penStroke(cdp, x, y, 100);
  await expectSaved(page);
  strokes = await serverStrokes(page);
  expect(strokes).toHaveLength(3);
  const widths = strokes.map(strokeWidth).sort((a, b) => a - b);
  expect(widths[0] ?? NaN).toBeLessThan((widths[2] ?? 0) * 0.8);
});
