import { expect, test, type Page } from '@playwright/test';
import { boardIdOf, drag, expectSaved, openCanvas, signUp } from '../../support/teacher';

// The core board tools (text, sticky notes, the 2D shape library, select and transform) against
// the REAL backend: docker compose + `./gradlew bootRun`, proxied by the dev server. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/core-tools
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

interface ServerElement {
  type: string;
  shape?: string;
  x: number;
  fill?: { color: string } | null;
  text?: { paragraphs?: { runs?: { text: string }[] }[] };
}

async function serverElements(page: Page): Promise<ServerElement[]> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  const doc = (await response.json()) as { elements: Record<string, ServerElement> };
  return Object.values(doc.elements);
}

async function useFromTray(page: Page, tray: string, entry: string) {
  const region = page.getByRole('region', { name: tray });
  if (!(await region.isVisible())) {
    await page.getByRole('button', { name: tray, exact: true }).click();
  }
  await region.getByRole('button', { name: entry }).click();
}

test('text, a sticky note and shapes are placed, moved and saved', async ({ page }) => {
  // Six saves to the real backend: about 20 s on an idle machine, more on a busy CI runner.
  test.setTimeout(90_000);
  await signUp(page);
  await page.goto('/boards/new');
  const canvas = await openCanvas(page);
  await expectSaved(page);

  // Typed text: click, type, Escape finishes.
  await useFromTray(page, 'Text', 'Use Typed text');
  await canvas.click({ position: { x: 160, y: 120 } });
  const editor = page.getByRole('textbox', { name: 'Text' });
  await expect(editor).toBeFocused();
  await page.keyboard.type('Photosynthesis');
  await page.keyboard.press('Escape');
  await expectSaved(page);

  // A sticky note at the standard size, filled.
  await useFromTray(page, 'Text', 'Use Sticky notes');
  await canvas.click({ position: { x: 420, y: 160 } });
  await expectSaved(page);

  // A star and a hexagon from the Shapes window. The chosen shape stays the tool once the window
  // is closed, so the drags land on the board and not on the floating window.
  const pickShape = async (name: string) => {
    await useFromTray(page, 'Shapes', 'Open 2D shape library');
    const shapes = page.getByRole('dialog', { name: 'Shapes' });
    await shapes.getByRole('button', { name, exact: true }).click();
    await shapes.getByRole('button', { name: 'Close Shapes' }).click();
    await expect(shapes).toBeHidden();
  };
  await pickShape('Star');
  await drag(page, canvas, [160, 300], [260, 400]);
  await pickShape('Regular polygon');
  await drag(page, canvas, [320, 300], [420, 400]);
  await expectSaved(page);

  let elements = await serverElements(page);
  expect(elements.map((e) => e.shape ?? e.type).sort()).toEqual(
    ['polygon', 'star', 'sticky-note', 'text'].sort(),
  );
  const text = elements.find((e) => e.type === 'text');
  expect(JSON.stringify(text?.text)).toContain('Photosynthesis');
  expect(elements.find((e) => e.shape === 'sticky-note')?.fill).toEqual({ color: '#FFE58F' });

  // Select and move the star.
  const starX = elements.find((e) => e.shape === 'star')?.x ?? NaN;
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  // Shapes are unfilled by default, and an unfilled outline is hit on its line, not inside it:
  // take hold just below the star's top point.
  await drag(page, canvas, [210, 303], [290, 303]);
  await expectSaved(page);
  elements = await serverElements(page);
  expect(elements.find((e) => e.shape === 'star')?.x).toBeGreaterThan(starX + 40);
});
