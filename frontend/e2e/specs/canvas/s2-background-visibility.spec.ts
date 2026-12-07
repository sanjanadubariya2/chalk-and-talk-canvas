import { test } from '@playwright/test';

/**
 * E2E S2 (delivery plan §4, Agent 2; ADR-018, MPD §3.4): change the page background with existing
 * ink. Content is never recoloured by the change. Improve visibility previews the new colours;
 * Cancel changes nothing; Apply is one undo step.
 *
 * Blocked, so it is `fixme` rather than a test that cannot fail:
 *  - the engine side is #65 (A2-T5: `setPageBackground`, `planVisibility`, `previewVisibility`,
 *    `applyVisibility`), not yet on main;
 *  - the board page has no background picker or Improve visibility prompt yet (A1-T11, Agent 1).
 *
 * Planned checks, against the real backend (CAT_E2E_BACKEND=1), with the saved document read back
 * from `GET /api/v1/boards/{id}/document`:
 *  1. draw dark ink on Paper; change the background to Chalkboard: the page background changes and
 *     every element is deep-equal to before;
 *  2. open Improve visibility: the canvas shows the proposed colours, the saved document is unchanged;
 *  3. Cancel: the canvas and the document are as after step 1;
 *  4. Improve visibility again and Apply: the low-contrast colours change; one undo restores the
 *     exact document of step 1, and a second undo restores the original background.
 */
test.skip(!process.env['CAT_E2E_BACKEND'], 'needs a running backend: set CAT_E2E_BACKEND=1');

test.fixme('background change keeps ink; Improve visibility previews, cancels and applies', () => {
  // Enable when #65 and A1-T11 are on main.
});
