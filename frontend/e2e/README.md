# @cat/e2e

**Owner:** Agent 1 (harness and smoke suite). Feature agents add specs only under `specs/<their-area>/`.

Playwright tests. `pnpm e2e` (from `frontend/`) starts the Vite dev server for `@cat/web` on port 5173 (or reuses one already running outside CI) and runs `specs/**`. If another checkout already serves 5173, set `E2E_PORT` (for example `E2E_PORT=5183 pnpm e2e`) so the run starts its own server instead of testing that one.

First run: `pnpm e2e:install` downloads the Chromium build Playwright needs.

Accessibility: use `expectNoAxeViolations(page)` from `support/axe.ts`, the workspace's one axe helper (CR-A4-1). It runs WCAG 2.2 A and AA rules with the same axe-core version as `axeViolations` in `@cat/ui/testing`.

## Device matrix (A1-T17, ADR-025): emulation

`playwright.config.ts` defines the projects:

- `chromium` (desktop Chrome) runs every spec **except** `specs/devices/`.
- Eight `emulation: …` projects run **only** `specs/devices/device-matrix.spec.ts`, so the rest of the suite runs once. The devices are listed in `support/devices.ts`, each with the layout the shell should choose on Auto UI size:
  - laptop 1366×768
  - desktop 1920×1080
  - desktop 2560×1440
  - flat panel 3840×2160 touch
  - flat panel 1920×1080 at DPR 2 touch (4K at 200 %)
  - tablet 1024×768 touch
  - tablet 768×1024 touch
  - phone 390×844 touch

The matrix checks, per device:

- density, dock side, sidebar and phone layout;
- no horizontal scroll;
- board chrome targets: 48 px on panels, 44 px on touch;
- the board actions within reach at the bottom on panels;
- no hover-only actions: every chrome button is visible and opaque before any hover, and trays and the sidebar open by tap or click;
- 44 px touch targets even when the teacher picks UI size **Compact** on a touch screen.

On the phone, with `CAT_E2E_BACKEND=1`, it also signs up, draws with a pen (CDP `pointerType: 'pen'`), pans with one finger (palm rejection after a pen), pinches to zoom, and checks the strokes on the server.

Every matrix result is **emulation** in desktop Chromium: viewport, DPR, touch and `pointer: coarse`. Test titles start with "emulation:" and each run carries an `emulation` annotation. It does not replace validation on real interactive flat panels (A1-T9).

```sh
pnpm e2e specs/devices                                     # all eight devices
pnpm e2e --project "emulation: phone 390×844 touch" specs/devices
```
