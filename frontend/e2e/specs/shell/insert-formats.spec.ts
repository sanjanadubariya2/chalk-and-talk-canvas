import { expect, test, type Page } from '@playwright/test';
import { boardIdOf, expectSaved, openCanvas, signUp } from '../../support/teacher';

// Insert formats (A4-T10 builders through the shell's insert window) against the REAL backend:
// docker compose + `./gradlew bootRun`, proxied by the dev server. Opt-in:
//   CAT_E2E_BACKEND=1 pnpm e2e specs/shell/insert-formats
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

interface ServerElement {
  type: string;
  groupId?: string;
  label?: unknown;
  text?: unknown;
}

async function serverElements(page: Page): Promise<ServerElement[]> {
  const response = await page.request.get(`/api/v1/boards/${boardIdOf(page)}/document`);
  expect(response.status()).toBe(200);
  const doc = (await response.json()) as { elements: Record<string, ServerElement> };
  return Object.values(doc.elements);
}

test('a process flow typed as lines is inserted as one group, saved, and undone', async ({
  page,
}) => {
  // Several real-backend saves: allow for a busy CI runner.
  test.setTimeout(90_000);
  await signUp(page);
  await page.goto('/boards/new');
  await openCanvas(page);
  await expectSaved(page);

  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page
    .getByRole('region', { name: 'Insert' })
    .getByRole('button', { name: 'Open Process flow' })
    .click();
  const window = page.getByRole('dialog', { name: 'Insert a table or diagram' });
  await expect(window.getByRole('combobox', { name: 'Format' })).toHaveText(/Process flow/);

  // Text that does not fit the format is explained, and nothing is inserted.
  const content = window.getByRole('textbox', { name: /Content/ });
  await content.fill('Only one step');
  await window.getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(content).toHaveAttribute('aria-invalid', 'true');

  await content.fill('Plan\nDo\nReview');
  await window.getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(window.getByRole('status')).toHaveText(
    'Process flow inserted in the middle of the board. Undo removes it.',
  );
  await expectSaved(page);

  const elements = await serverElements(page);
  const groups = elements.filter((e) => e.type === 'group');
  expect(groups).toHaveLength(1);
  const saved = JSON.stringify(elements);
  for (const step of ['Plan', 'Do', 'Review']) expect(saved).toContain(step);
  expect(elements.filter((e) => e.type !== 'group').every((e) => e.groupId !== undefined)).toBe(
    true,
  );

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectSaved(page);
  expect(await serverElements(page)).toHaveLength(0);
});
