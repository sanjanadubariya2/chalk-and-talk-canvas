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

---

## Plan update, 2026-11-22 (prototype decisions; supersedes conflicting text above)

Design reference: the approved prototype at `docs/modules/design-system/prototype`. Reproduce its layout and behaviour in production code. **Do not import from it**, copy its SVG stand-in renderer, or ship its fixture data or scripted responses (module-boundaries §1.2). Product scope: `master-product-definition.md`.

### A1-T2 (revised): design system
- **Typography (ADR-015):** Atkinson Hyperlegible Next for UI and body, Bricolage Grotesque for headings. Self-hosted; only the weights the design system defines. Remove Inter and Plus Jakarta Sans.
- **App appearance** Light, Dark and Auto, plus **three canvas surfaces** (Paper, Graphite, Chalkboard, CR-A1-1). Their values and ink palette are as in master-product-definition §3.3, exported as data.
- **Visibility mapping data (ADR-018):** for each slot, a light shade and a dark shade, plus a function `suggest(hex, surface)` for custom colours below 3:1.
- **Handwriting font registry (ADR-016):** ids map to bundled fonts, with a default per style. Selectable per locale or institution. No UK-only assumption.
- Pick one axe helper for the workspace (CR-A4-1).
- **Acceptance:**
  - Automated contrast tests: default ink ≥ 7:1 and slot shades ≥ 4.5:1 on their surfaces; AA for every UI token in both appearances.
  - The font-registry fallback is tested.
  - No other UI typeface is present in the build.

### A1-T5 (scope note)
Slots support sidebar **tab** contributions (module-boundaries §3.2). `apiFetch` exposes the CC-2 problem members. On `CSRF_INVALID` it re-primes the token and retries once.

### A1-T6: production shell in the prototype layout
- **Scope:**
  - Dock (Select, Pan, Draw, Text, Shapes, Insert, Tools, Classroom, Media & web, Live lesson), category trays, command bar (Ctrl K), top and bottom bars.
  - Right sidebar tabs: Properties, Toolbox, Library, Copilot, in the prototype's position.
  - Floating tool windows, settings, IFP density (bottom actions, lower sidebar start).
  - Feature status comes from one catalogue that carries the ADR-021 category. Unavailable features show "Not available yet" with the reason.
- **Depends on:** A1-T5.
- **Acceptance:**
  - Visual and behaviour parity with the prototype's reference screenshots: laptop light and dark, IFP 1920×1080, tablet, phone.
  - No horizontal scroll at 360 px.
  - Targets ≥ 48 CSS px at IFP density.
  - Keyboard-operable, axe clean.
  - The Copilot tab is in the prototype's position.

### A1-T4 (scope note)
Adds the save-status UI (`saved`, `saving`, `unsaved`, `offline`, `error`, `conflict`), the recovery prompt (when local recovery is newer than the server copy), the conflict dialog (reload, save as copy) and the unload warning (ADR-020). Covers E2E S3 and S4.

### A1-T7: sharing UI (contract `docs/api-contracts/sharing.md` §9)
- **Scope:**
  - The existing Share dialog: create a link with an optional expiry; show the URL once; list links with status and last access; revoke one or all.
  - Viewer route `/s/{token}`: read-only canvas, "Copy to my boards", and a not-found page that doesn't distinguish revoked, expired and unknown links.
  - Honest "no link is created" state while `features.sharing` is false.
- **Depends on:** A1-T4. It may build against the contract before A3-T9 lands, but it is merged only once tested against A3-T9.
- **Acceptance:** E2E S5 against the real backend; nothing is presented as sharing until a real link exists.

### A1-T8: Copilot tab host
- **Scope:** provide the `copilot` sidebar tab and the `AssistantContext` (board, page, selection, lesson), `flushPendingSave` and `getPlacement`. Do not build any Copilot UI yourself; Agent 6 fills the tab.
- **Acceptance:** the tab keeps its prototype position and size; context updates with the selection.

### A1-T10: external services and command registry
- **Scope:**
  - Launchers per master-product-definition §4.6. Category 2 items are labelled "opens in a new tab"; the YouTube embed has a fallback; the offline states match the prototype.
  - The command registry is the single source of intents, and each intent runs through undoable commands. It handles typed commands only; voice comes in A1-T13.
- **Acceptance:** E2E S7; unknown phrases are refused; every board change can be undone.

### A1-T11: Improve visibility UI
- **Scope:**
  - After a background change, if content falls below 3:1, show a non-blocking prompt.
  - Show the A2-T5 preview, with Apply and Cancel.
  - Never recolour automatically.
- **Acceptance:** E2E S2.

### A1-T12: prototype boundary and lint
- **Scope:** add an ESLint rule forbidding imports from `docs/**` and `prototype/**` in production packages, and apply the CR-A2-3 spike ignore.
- **Acceptance:** a fixture import fails lint.

### A1-T13: speech features (flag `speech`, off by default)
- **Scope:** dictation, live captions and voice commands, all through the A1-T10 registry.
- **Rule:** the flag may not be turned on in any shared environment until AR-T11 is approved (ADR-024).
- **Acceptance:** with the flag off, no speech UI or permission prompt appears; with it on, there is an explicit notice that audio goes to the browser's speech service.

### A1-T9: real interactive flat-panel validation (Outstanding: hardware)
- **Scope:**
  - On physical IFPs at 1920×1080 and 3840×2160: touch target sizes, pen versus finger (stylus-only mode), sidebar reachability from standing height, bottom navigation, split-screen use, canvas visibility, fps.
  - Record the device, browser and OS for each run.
- Development does not wait for this task. **Production readiness cannot be claimed until it passes** (master-product-definition §7).
- **Acceptance:** E2E S8 checks pass on at least two physical panel models, including one Android-based panel browser, with a recorded report.
