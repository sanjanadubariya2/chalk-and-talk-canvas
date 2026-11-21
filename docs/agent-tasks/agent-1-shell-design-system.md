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

**Wave plan:** Wave 1: A1-T1. Wave 2: A1-T2 (design system and theme system). Wave 3: A1-T5 (routing, providers, responsive shell, `apiFetch`). Then A1-T3 and A1-T4.

**Coordination duty:** you own the shared frontend toolchain. Other agents send root dependency or configuration changes to you through `docs/agent-tasks/change-requests.md`; the Architect approves them.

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

## A1-T5: Routing, providers, responsive shell and `apiFetch` foundations (Wave 3)

**Objective:** the app frame and HTTP plumbing that do not depend on authentication, so feature agents can contribute routes and slots early.

**Scope:**
- `@cat/api-client` foundations:
  - `apiFetch`: JSON handling, problem+json errors mapped to `ApiError` with the stable `code`, CSRF header injection from the `XSRF-TOKEN` cookie and priming through `GET /auth/csrf`, and a pluggable 401 handler (the redirect behaviour is wired in A1-T3).
  - A QueryClient factory and the query key convention helper.
- The shell:
  - React Router (ADR-010) with a root layout, `/boards` placeholder showing an explicit "Not available yet" state, an error boundary and a not-found page.
  - Providers: QueryClient, theme (from A1-T2) and a `FeaturesProvider` reading `GET /system/capabilities`. If the request fails, all features are treated as `false` and the failure is visible, not hidden.
  - Slot and route contribution registries (module-boundaries §3.2).
  - A responsive layout (top bar, navigation, content) that works from 360 px phones to interactive flat panels, with touch-sized targets.

**Dependencies:** A1-T1, and A1-T2 for themes. A3-T1 for the live capabilities call.

**Acceptance criteria:**
- Routes contributed through the registry render inside the layout.
- Features with `false` capabilities are hidden from navigation.
- The layout has no horizontal scroll at 360 px and is keyboard-navigable.

**Tests required:**
- Unit tests for `apiFetch`: error mapping, CSRF injection and priming, 401 hook, using mocked fetch.
- Registry and `FeaturesProvider` tests, including the failure path.
- A Playwright check of the layout at phone and desktop widths.

**Definition of done:** CLAUDE.md DoD.

---

## A1-T3: Auth integration and protected app shell

**Objective:** real authentication on top of the A1-T5 frame.

**Scope:**
- `@cat/api-client`: OpenAPI type generation (`openapi-typescript`) from `contracts/openapi/openapi.json`, through a `pnpm gen:api` script. Global 401 handling wired to the router.
- The shell:
  - Routes for `/login`, `/register`, `/boards` and `/boards/:boardId`.
  - Protected routes, user menu and logout.

**Dependencies:** A1-T5. For live integration it needs A3-T2 (auth) and A3-T1 (capabilities). Until those merge, the auth pages must show the real network error. They must not fake a login.

**Acceptance criteria:**
- Against a running backend, register → board list → logout → login works end to end.
- Reloading keeps the session.
- An expired session redirects to `/login` and returns the user to the original URL after login.
- Features with `false` capabilities are hidden from navigation.

**Tests required:**
- Unit tests for the 401 redirect and return-to-URL behaviour.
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
