import type { Page } from '@playwright/test';

/**
 * Test fixture: answers GET /api/v1/system/capabilities in the browser, so shell specs do not need
 * a running backend. The CI e2e job has none, which is also why the unstubbed app shows the
 * capabilities notice.
 */
export const CAPABILITIES_FIXTURE = {
  canvasSchemaVersion: 1,
  features: {
    ai: false,
    curriculum: false,
    curriculumSearch: false,
    pdfImport: false,
    revisions: false,
    sharing: false,
  },
  limits: { maxDocumentBytes: 5242880, maxImageBytes: 20971520, maxPdfBytes: 52428800 },
};

export async function stubCapabilities(page: Page, outcome: 'ok' | 'unavailable' = 'ok') {
  await page.route('**/api/v1/system/capabilities', (route) =>
    outcome === 'ok'
      ? route.fulfill({ json: CAPABILITIES_FIXTURE })
      : route.fulfill({
          status: 503,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 503, code: 'FEATURE_DISABLED', title: 'Unavailable' }),
        }),
  );
}

/** Test fixture: a signed-in teacher, for specs about the shell rather than about signing in. */
export const SIGNED_IN_USER = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  email: 'teacher@example.test',
  displayName: 'Ms Rivera',
  role: 'TEACHER',
  createdAt: '2026-12-06T09:00:00Z',
};

/**
 * The fixture teacher has no boards. Without this, a running backend would answer the board list
 * with 401 (the fixture session is not real) and send the shell specs to sign-in.
 */
export const EMPTY_BOARD_LIST = { items: [], page: 0, size: 48, totalItems: 0 };

export async function stubSignedIn(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({ json: SIGNED_IN_USER }));
  await page.route(
    (url) => url.pathname === '/api/v1/boards',
    (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: EMPTY_BOARD_LIST })
        : route.fallback(),
  );
}
