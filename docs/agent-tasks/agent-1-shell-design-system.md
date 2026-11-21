# Agent 1: Application Shell and Design System

Branch: `agent-1/frontend` · Worktree: `C:/Desktop/chalk-and-talk-frontend`
Read first: `CLAUDE.md`, `docs/architecture/system-architecture.md` §4, `docs/architecture/module-boundaries.md`

**Files owned:**
- `frontend/` root config: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint, Prettier, the Tailwind preset and `.env.example`
- `frontend/apps/web/**`
- `frontend/packages/ui/**`
- `frontend/packages/api-client/**`
- `frontend/e2e/**`, except `frontend/e2e/specs/<other-area>/`

---

## A1-T1: Frontend workspace scaffold (start immediately)

**Objective:** a runnable, lint-clean pnpm workspace that every frontend agent can build on.

**Scope:**
- Set up the pnpm workspace with `apps/web` (React, TypeScript strict, Vite) and these packages: `ui`, `api-client`, `contracts`, `canvas-engine`, `teaching-tools`, `curriculum` and `ai-assistant`.
- For packages owned by other agents, create **only** a skeleton: `package.json` with name `@cat/<name>`, an `exports` entry pointing at `./src/index.ts`, an empty `src/index.ts`, `tsconfig.json` and a README stub naming the owner. Do not implement them.
- Set up Tailwind CSS through a shared preset in `@cat/ui`.
- Set up ESLint (flat config), with boundary rules that enforce module-boundaries §2 and forbid deep imports. Set up Prettier.
- Set up Vitest with jsdom and React Testing Library, workspace-wide.
- Set up the Playwright harness in `frontend/e2e`, with one smoke test that the app loads.
- Proxy Vite `/api` and `/actuator` requests to `http://localhost:8080`, configurable through an env var.
- Add root scripts: `dev`, `build`, `test`, `lint`, `typecheck` and `e2e`.

**Dependencies:** none.

**Acceptance criteria:**
- `pnpm install && pnpm dev` serves a page that says "Chalk-and-Talk Canvas".
- `pnpm build`, `pnpm lint`, `pnpm typecheck` and `pnpm test` all pass.
- A deliberate deep import from `@cat/canvas-engine/src/x` fails lint, demonstrated by a test fixture or the lint rule's test.
- A feature package importing another feature package fails lint.
- A PR describes the exact commands, ready for the Architect to add them to `CLAUDE.md` §7.

**Tests required:**
- One Vitest test in `apps/web`.
- The Playwright smoke test.
- Lint boundary verification.

**Definition of done:** the CLAUDE.md DoD, plus every other agent can start in their own package.

---

## A1-T2: Design system foundations

**Objective:** a consistent, accessible UI kit, so feature agents never build their own primitives.

**Scope:**
- Design tokens: colour, spacing, radius, typography and shadow as CSS variables, with a Tailwind preset.
- Three themes: `light`, `dark` and `chalkboard`.
- Primitives built on Radix (ADR-011): Button, IconButton, Input, TextArea, Select, Checkbox, Switch, Dialog, Popover, Tooltip, DropdownMenu, Tabs, Toast (with a `useToast` hook), Panel, Toolbar (with roving focus) and Spinner/Skeleton.
- Icons: `lucide-react`, re-exported from `@cat/ui`.
- A component gallery route `/dev/ui`, available in development builds only.

**Dependencies:** A1-T1.

**Acceptance criteria:**
- Every primitive is keyboard-operable and has visible focus.
- Colour contrast is AA in all three themes.
- Theme switching works at runtime and persists in localStorage, with a safe try/catch.
- No feature package needs to import Radix.

**Tests required:**
- An RTL test per interactive primitive, covering keyboard behaviour and ARIA roles.
- An axe accessibility check on the gallery route in Playwright.

**Definition of done:** CLAUDE.md DoD, plus a README listing every component and its props.

---

## A1-T3: API client, app shell and auth

**Objective:** real authentication and the app frame.

**Scope:**
- `@cat/api-client`:
  - `apiFetch` that handles JSON and problem+json errors (as `ApiError` with `code`), CSRF header injection and priming, and global 401 handling.
  - A QueryClient factory.
  - OpenAPI type generation (`openapi-typescript`) from `contracts/openapi/openapi.json`, through a `pnpm gen:api` script.
- The shell:
  - React Router (ADR-010) with routes for `/login`, `/register`, `/boards` and `/boards/:boardId`.
  - Protected routes and the app layout: top bar, user menu, logout.
  - Error boundary and not-found page.
  - A `FeaturesProvider` reading `GET /system/capabilities`.
  - Slot and route contribution registries (module-boundaries §3.2).

**Dependencies:** A1-T2. For live integration it needs A3-T2 (auth) and A3-T1 (capabilities). Until those merge, the auth pages must show the real network error. They must not fake a login.

**Acceptance criteria:**
- Against a running backend, register → board list → logout → login works end to end.
- Reloading keeps the session.
- An expired session redirects to `/login` and returns the user to the original URL after login.
- Features with `false` capabilities are hidden from navigation.

**Tests required:**
- Unit tests for `apiFetch`: error mapping, CSRF and 401, using mocked fetch.
- Route guard tests.
- A Playwright auth flow against the real backend (CI uses docker-compose).

**Definition of done:** CLAUDE.md DoD.

---

## A1-T4: Board list and board page frame

**Objective:** users can create, open, rename and delete boards, and the board page hosts the canvas.

**Scope:**
- The board list: grid, search, create, rename and delete with confirm dialog. It uses TanStack Query against `/boards`.
- The board page layout: a toolbar slot, a right sidebar slot, a bottom panel slot, a page navigator, and a lazy-loaded `<CanvasView>` from `@cat/canvas-engine`.
- Wiring of the persistence adapter: implements the engine's `PersistenceAdapter` interface using `GET/PUT /boards/{id}/document` with `If-Match`.

**Dependencies:** A3-T3, and A2-T2/A2-T4 for the engine API. Until the engine merges, the board page shows "Canvas not available yet" behind the `canvas` flag.

**Acceptance criteria:**
- The board CRUD flows work against the real backend.
- A `412` save conflict shows the documented conflict dialog with "reload" and "save as copy".
- The canvas chunk is lazy-loaded, so the shell route's initial JS is at most 250 kB gzip (measured in CI).

**Tests required:**
- RTL tests for the list states: loading, empty, error, items.
- Playwright: create a board, rename it, delete it.
- A bundle size check.

**Definition of done:** CLAUDE.md DoD.
