import type { Page } from '@playwright/test';

/**
 * Test fixture: answers GET /api/v1/system/capabilities in the browser, so shell specs do not need
 * a running backend. The CI e2e job has none, which is also why the unstubbed app shows the
 * capabilities notice.
 */
export const CAPABILITIES_FIXTURE = {
  canvasSchemaVersion: 1,
  features: { ai: false, curriculum: false, pdfImport: false, revisions: false, sharing: false },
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
