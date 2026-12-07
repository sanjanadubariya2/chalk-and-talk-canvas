# @cat/web

**Owner:** Agent 1 (Shell and design system)

The shell application (React, TypeScript strict, Vite, Tailwind via `@cat/ui/tailwind.css`).

## Shell (A1-T5)

- **Providers** (`src/AppProviders.tsx`, mounted only here): appearance (`ThemeProvider`), TanStack Query (`createQueryClient` from `@cat/api-client`), `FeaturesProvider`, the shell registry, tooltips and toasts.
- **Router** (React Router 8, library mode, ADR-010; `src/router.tsx`): a root layout, `/` redirects to `/boards`, every registered route renders inside the layout, `*` shows the not-found page, and a root error boundary (`RouteErrorPage`) catches render errors.
- **Registry** (`src/shell/registry.ts`): implements the shell extension points from `@cat/contracts` (module-boundaries §3.2). Contributions are validated on registration: unique ids and paths, known slots and flags, and right-sidebar contributions fill one of the four fixed tabs (`properties`, `toolbox`, `library`, `copilot`, ADR-023) exactly once. `useSlot(slot)` and `<SlotOutlet>` render a slot's enabled contributions by `order`; `useSidebarTabs()` returns the four tabs in prototype order for the board screen (A1-T6). Feature packages' contributions are registered in `src/shell/contributions.ts`.
- **Feature flags** (`src/features`): `ai` and `sharing` come from `GET /api/v1/system/capabilities`; `speech` (off by default, ADR-024) and `teachingTools` come from `VITE_FEATURE_*` build variables. While capabilities load, and if they fail, **every** flag is off. A failure shows a visible notice with a retry. Contributions whose flag is off are hidden from navigation; a flagged route shows an explicit "Not available" state.
- **Layout** (`src/layout/AppLayout.tsx`): skip link, top bar (product link, main navigation, appearance menu), the capabilities notice and the content. Below 768 px the main navigation becomes a bottom bar within thumb reach (ADR-025). Targets follow the density tokens and are at least 44 px on coarse pointers (56 px at interactive-flat-panel density). No hover-only actions.
- **Boards**: `/boards` is the board list (A1-T4, below); sign-in and protected routes are A1-T3.

Checks: `src/**/*.test.ts(x)` (registry, flags, provider failure path, routing, error boundary, keyboard) and `e2e/specs/shell/layout.spec.ts` (360 px phone, 768 px tablet, 1280 px desktop and 1920 px touch panel: no horizontal scroll, target sizes, keyboard order, axe).

## Board workspace (A1-T6)

`/boards/:boardId` is a full-screen route (registered with `{ layout: 'full-screen' }`, so it renders outside `AppLayout`) in the prototype layout. The canvas is A1-T4 (below). Every control that still needs something not built is `aria-disabled`, says why in its description and tooltip, and explains itself when pressed. Nothing pretends to work.

**Canvas host.** The element that hosts the canvas is `role="region"` named "Board canvas" with `data-testid="board-canvas"` and `data-canvas-surface` (`BOARD_CANVAS_TEST_ID` in `src/board/BoardWorkspace.tsx`), inside the `Board` main landmark. `CanvasView` (the `application` named "Lesson board") mounts inside it.

- **Catalogue** (`src/catalogue`): one frozen list of the 151 entries in `docs/modules/design-system/feature-inventory.md`, each with tray or group, ADR-021 integration category, owner, optional feature flag and a production status (`available`, `not-available` or `deferred`) with a reason. Reasons, labels and descriptions are plain teacher-facing language: they never contain backlog, ADR or change-request ids (a catalogue test enforces this). Tracking lives in `owner` (the backlog task, or `deferred`) and the optional `tracking` field, neither of which is rendered. Currently 3 available, 136 not available yet, 12 deferred. `query.ts` searches it (case- and accent-insensitive, every word must match); `catalogue.test.ts` checks it against the inventory and `@cat/teaching-tools`. The dock trays, the Toolbox tab and the command bar all read this list, so a status changes in one place.
- **Layout** (`src/board`): the dock (a toolbar with roving focus: Select, Pan, Pen, the eight trays, the Toolbox button) sits left by default, right or bottom per settings, and at the bottom below 1024 px; trays list available entries and fold the rest under "Not available yet" (open by default when nothing in the tray is available, still collapsible). Top bars hold the identity group and the action bar; bottom bars hold zoom and pages, with no fake numbers. The right sidebar has the four fixed tabs (ADR-023); below 1280 px it overlays the canvas and on phones it is a bottom sheet. At touch density the action bar moves to the bottom row and the sidebar starts lower. Ctrl/Cmd+K (or the find button) opens the command bar over the catalogue and the shell actions.
- **UI store** (`src/board/board-ui-store.ts`, Zustand): open tray, Tools tab, sidebar open state and tab, command bar, dock side. Only the dock side is persisted (`cat.ui.board`, guarded storage access). No server data lives here.
- **Window manager** (`src/windows`, Zustand): non-modal tool windows that open centred and cascade, raise on focus, move by pointer drag or with the arrow keys on the move handle, minimise and close (returning focus), and stay inside the board area. Settings (appearance, UI size, dock position, server feature status, planned settings marked "Not available yet") is the first window.
- `@cat/ui` `Dialog` gained `initialFocusRef`, used by the command bar to focus its search field.

### Catalogue ownership

The 51 entries A1-T6 left without an owner are assigned in `docs/agent-tasks/implementation-backlog.md` § Catalogue ownership. `CATALOGUE_OWNERSHIP` in `src/catalogue/catalogue.ts` mirrors that table (owner `deferred` means out of v1), and a test keeps every entry assigned. Statuses did not change: D1-scoped entries stay not available, (d) entries stay deferred.

Checks: `src/catalogue/catalogue.test.ts`, `src/board/*.test.tsx`, `src/windows/window-manager.test.tsx`, `src/settings/settings.test.tsx`, and `e2e/specs/shell/board-workspace.spec.ts` (1440 px laptop light and dark, 1920 px touch panel, 1180 and 820 px touch tablets, 360 px phone: layout, target sizes, keyboard, axe). Set `CAT_CAPTURE_SCREENSHOTS=1` to write review screenshots to `docs/modules/design-system/review/a1-t6-2026-12-06/`.

## Boards and the board canvas (A1-T4)

- **Board list** (`src/pages/BoardsPage.tsx`): `GET /boards` through TanStack Query (`boardListQueryKey`), newest first, with search (`q`, server-side), paging, create, rename and delete (confirm dialog). Loading, empty, no-match and error (with retry) states; server refusals show the server's reason in the dialog. `/boards/new` creates an "Untitled board" and replaces itself with the board's address.
- **API** (`@cat/api-client` `boards.ts`): board CRUD and `GET`/`PUT /boards/{id}/document` (`ETag` → revision, `If-Match` on save). Responses are shape-checked; only UUIDs go into paths.
- **Board page**: the title comes from `GET /boards/{id}`; an address that cannot be a board shows "There's no board at this address". The canvas (`src/board/canvas/BoardCanvas.tsx`) is a lazy chunk with the engine and renderer: `openBoard` loads the server copy, then offers local recovery when it is newer (`RecoveryDialog`); `PersistenceSession` autosaves through `createHttpPersistenceAdapter` (statuses → `PersistenceError` kinds). The save status (ADR-020) says "Saved" only after the server confirms. A `412` opens the conflict dialog: reload the saved board, or save this version as a copy (`POST /boards` + `PUT`). Leaving the board flushes the save; unsaved edits stay in IndexedDB recovery; the unload warning shows while changes are unsaved.
- **Tools**: the dock's Select and Pen, the Draw tray (pen, highlighter, eraser, select, undo) and the line tool switch the engine tool (`useCanvasTool`, Zustand). Undo and redo in the top bar follow the engine's history.
- **Bundle budget**: `pnpm build` runs `scripts/check-bundle-size.mjs`, which fails when the initial JS of the shell (index.html's scripts and their static imports, gzip) exceeds 250 kB. The canvas chunk is not counted. Sidebar tab icons resolve from a listed set (`src/board/sidebar-tabs.ts`), because a lookup by name in the whole icon set put every icon in the main chunk.

Checks: `src/pages/boards-page.test.tsx` (list states, search, create, rename, delete, server refusals, `/boards/new`, board page), `src/board/canvas/http-persistence-adapter.test.ts`, `src/board/save-status.test.ts`, `packages/api-client/src/__tests__/boards.test.ts`, and `e2e/specs/boards/board-crud.spec.ts` against the real backend (`CAT_E2E_BACKEND=1 pnpm e2e`): register, create, draw and confirm the saved document through the API, reload, rename, search, delete, and a real `412` from a second tab resolved by saving a copy.

## Backend proxy

The dev (`pnpm dev`, port 5173) and preview (port 4173) servers forward `/api` and `/actuator` to `API_PROXY_TARGET` (default `http://localhost:8080`). Set it in `frontend/.env` (see `frontend/.env.example`) or the shell environment. It is read only by `vite.config.ts` and never reaches browser code.

## Boundary lint (whole workspace)

`pnpm lint` runs `frontend/eslint.config.js`, which applies these rules to every app and package. Their proof is `tooling/eslint/boundaries.test.ts`, run by `pnpm test`.

- `cat-boundaries/imports`: no deep imports, only the dependencies allowed by module-boundaries §2, and no relative imports that leave a package.
- `cat-boundaries/no-prototype` (A1-T12): nothing imports `docs/**`, including the design prototype at `docs/modules/design-system/prototype`. Path aliases with a `docs` or `prototype` segment, and pasted copies in a `prototype/` directory, are rejected too. The prototype is a design reference only (CLAUDE.md §4).
- `no-restricted-imports`: Radix is imported only inside `@cat/ui` (ADR-011).
- `no-restricted-imports` (CR-A2-4): the canvas-engine core (`packages/canvas-engine/src/**` outside `src/view/**`) imports no `react`, `react-dom`, `pixi.js` or `konva` (including subpaths), and no relative path into `view/`. The Radix restriction applies there too. Dynamic `import()` is not covered by this rule; canvas-engine's `src/core-boundary.test.ts` still checks those.
- `no-restricted-properties` and `no-restricted-syntax` (CR-A2-6): `canvas-engine`, `teaching-tools`, `curriculum` and `ai-assistant` never write HTML strings into the DOM: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`/`writeln`, `createContextualFragment`, `srcdoc` (property, attribute or JSX `srcDoc`), `dangerouslySetInnerHTML` or `DOMParser`.
- `packages/*/spike/**` is not linted or formatted (A2-T1 renderer spike, CR-A2-3).
