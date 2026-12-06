# @cat/e2e

**Owner:** Agent 1 (harness and smoke suite). Feature agents add specs only under `specs/<their-area>/`.

Playwright tests. `pnpm e2e` (from `frontend/`) starts the Vite dev server for `@cat/web` on port 5173 (or reuses one already running outside CI) and runs `specs/**`.

First run: `pnpm e2e:install` downloads the Chromium build Playwright needs.
