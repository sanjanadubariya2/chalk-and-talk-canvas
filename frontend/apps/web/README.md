# @cat/web

**Owner:** Agent 1 (Shell and design system)

The shell application (React, TypeScript strict, Vite, Tailwind via `@cat/ui/tailwind.css`).

## Shell (A1-T5)

- **Providers** (`src/AppProviders.tsx`, mounted only here): appearance (`ThemeProvider`), TanStack Query (`createQueryClient` from `@cat/api-client`), `FeaturesProvider`, the shell registry, tooltips and toasts.
- **Router** (React Router 8, library mode, ADR-010; `src/router.tsx`): a root layout, `/` redirects to `/boards`, every registered route renders inside the layout, `*` shows the not-found page, and a root error boundary (`RouteErrorPage`) catches render errors.
- **Registry** (`src/shell/registry.ts`): implements the shell extension points from `@cat/contracts` (module-boundaries §3.2). Contributions are validated on registration: unique ids and paths, known slots and flags, and right-sidebar contributions fill one of the four fixed tabs (`properties`, `toolbox`, `library`, `copilot`, ADR-023) exactly once. `useSlot(slot)` and `<SlotOutlet>` render a slot's enabled contributions by `order`; `useSidebarTabs()` returns the four tabs in prototype order for the board screen (A1-T6). Feature packages' contributions are registered in `src/shell/contributions.ts`.
- **Feature flags** (`src/features`): `ai`, `sharing`, `curriculum` and `pdfImport` (CR-A5-9) come from `GET /api/v1/system/capabilities`; `speech` (off by default, ADR-024) and `teachingTools` come from `VITE_FEATURE_*` build variables. While capabilities load, and if they fail, **every** flag is off. A failure shows a visible notice with a retry. Contributions whose flag is off are hidden from navigation; a flagged route shows an explicit "Not available" state.
- **Layout** (`src/layout/AppLayout.tsx`): skip link, top bar (product link, main navigation, appearance menu), the capabilities notice and the content. Below 768 px the main navigation becomes a bottom bar within thumb reach (ADR-025). Targets follow the density tokens and are at least 44 px on coarse pointers (56 px at interactive-flat-panel density). No hover-only actions.
- **Boards** (A1-T4): `/boards` is the board list (see below); sign-in is A1-T3.

Checks: `src/**/*.test.ts(x)` (registry, flags, provider failure path, routing, error boundary, keyboard) and `e2e/specs/shell/layout.spec.ts` (360 px phone, 768 px tablet, 1280 px desktop and 1920 px touch panel: no horizontal scroll, target sizes, keyboard order, axe).

## Board workspace (A1-T6)

`/boards/:boardId` is a full-screen route (registered with `{ layout: 'full-screen' }`, so it renders outside `AppLayout`) in the prototype layout. Every control that needs something not built yet is `aria-disabled`, says why in its description and tooltip, and explains itself when pressed. Nothing pretends to work.

- **Catalogue** (`src/catalogue`): one frozen list of the 151 entries in `docs/modules/design-system/feature-inventory.md`, each with tray or group, ADR-021 integration category, owner, optional feature flag and a production status (`available`, `not-available` or `deferred`) with a reason. Reasons, labels and descriptions are plain teacher-facing language: they never contain backlog, ADR or change-request ids (a catalogue test enforces this). Tracking lives in `owner` (the backlog task, or `deferred`) and the optional `tracking` field, neither of which is rendered. Currently 21 available, 118 not available yet, 12 deferred. `query.ts` searches it (case- and accent-insensitive, every word must match); `catalogue.test.ts` checks it against the inventory and `@cat/teaching-tools`. The dock trays, the Toolbox tab and the command bar all read this list, so a status changes in one place.
- **Layout** (`src/board`): the dock (a toolbar with roving focus: Select, Pan, the eight trays, the Toolbox button) sits left by default, right or bottom per settings, and at the bottom below 1024 px; trays list available entries and fold the rest under "Not available yet" (open by default when nothing in the tray is available, still collapsible). Top bars hold the identity group and the action bar; bottom bars hold zoom and pages, with no fake numbers. The right sidebar has the four fixed tabs (ADR-023); below 1280 px it overlays the canvas and on phones it is a bottom sheet. At touch density the action bar moves to the bottom row and the sidebar starts lower. Ctrl/Cmd+K (or the find button) opens the command bar over the catalogue and the shell actions.
- **UI store** (`src/board/board-ui-store.ts`, Zustand): open tray, Tools tab, sidebar open state and tab, command bar, dock side. Only the dock side is persisted (`cat.ui.board`, guarded storage access). No server data lives here.
- **Window manager** (`src/windows`, Zustand): non-modal tool windows that open centred and cascade, raise on focus, move by pointer drag or with the arrow keys on the move handle, minimise and close (returning focus), and stay inside the board area. Settings (appearance, UI size, dock position, server feature status, planned settings marked "Not available yet") is the first window.
- `@cat/ui` `Dialog` gained `initialFocusRef`, used by the command bar to focus its search field.

### Catalogue ownership

The 51 entries A1-T6 left without an owner are assigned in `docs/agent-tasks/implementation-backlog.md` § Catalogue ownership. `CATALOGUE_OWNERSHIP` in `src/catalogue/catalogue.ts` mirrors that table (owner `deferred` means out of v1), and a test keeps every entry assigned. Statuses did not change: D1-scoped entries stay not available, (d) entries stay deferred.

Checks: `src/catalogue/catalogue.test.ts`, `src/board/*.test.tsx`, `src/windows/window-manager.test.tsx`, `src/settings/settings.test.tsx`, and `e2e/specs/shell/board-workspace.spec.ts` (1440 px laptop light and dark, 1920 px touch panel, 1180 and 820 px touch tablets, 360 px phone: layout, target sizes, keyboard, axe). Set `CAT_CAPTURE_SCREENSHOTS=1` to write review screenshots to `docs/modules/design-system/review/a1-t6-2026-12-06/`.

## Board list and board page (A1-T4)

- **Board list** (`src/pages/BoardsPage.tsx`): TanStack Query over `GET /api/v1/boards` (`@cat/api-client` `boards.ts`, generated OpenAPI types). Search, pages of 48, create (opens the new board), rename and delete, with loading, empty, no-match, error-with-retry and signed-out states. `/boards/new` creates an "Untitled board" and replaces itself with it, which is the quickest route to an empty board (used by the canvas e2e specs).
- **Board page** (`src/board/BoardWorkspace.tsx`): the canvas chunk (`src/board/canvas/BoardCanvas.tsx`, PixiJS) is lazy-loaded so it stays out of the initial bundle. `CanvasView` mounts at once with `engine={null}`; `openBoard` loads the document and any local recovery copy, then the engine is passed in. The host is `role="application"` named "Lesson board" with `data-status` (`ready` once drawing), inside `data-testid="board-canvas"`. Select, Pen, Highlighter, Eraser and Line are real engine tools; Undo and Redo use the engine history (Ctrl+Z, Ctrl+Shift+Z on the canvas). Tool choice is UI state in Zustand (`useCanvasTool`).
- **Persistence** (`src/board/canvas/http-persistence-adapter.ts`): the persistence.md §9 adapter. GET reads the revision from the ETag; PUT sends `If-Match`. Errors map to `PersistenceError` kinds (412 conflict with `currentRevision`, 429 rate-limited with `retryAfterMs`, offline for network failures). `PersistenceSession`, the IndexedDB recovery store and `bindPageLifecycle` are wired per board; `clearLocalRecovery()` runs on sign-out. Assets resolve only to same-origin `/api/v1/assets/{id}/content`.
- **Save status** (`src/board/save-status.ts`, `SaveStatus.tsx`): plain words for saved, saving, unsaved, offline, conflict and each error, with the next step (try again, resolve, sign in, reload). "Saved" appears only after the server confirms a save. A recovery dialog offers restore or discard; a conflict dialog offers reloading the saved board or saving this version as a copy. Leaving with unsaved changes asks first.

Checks: unit tests next to each file, `packages/api-client/src/__tests__/boards.test.ts`, and `e2e/specs/board/board-flow.spec.ts` against the **real backend** (start PostgreSQL, object storage and `./gradlew bootRun`, then `CAT_E2E_BACKEND=1 pnpm e2e specs/board specs/canvas-engine`). Each test signs up a new account with a random email and password through `/register`. Without `CAT_E2E_BACKEND` these specs are skipped, because the CI e2e job has no backend.

### Initial-JS budget (A1-T4)

`pnpm build` runs `scripts/check-bundle-size.mjs` after `vite build`. The script follows the static imports from `dist/index.html` and fails the build if that initial JavaScript is over 250 kB gzip. Lazy chunks are not counted, so the canvas, PixiJS and the dev gallery are outside the budget. For the same reason, sidebar tab contributions name their icon from a short list in `src/board/sidebar-tabs.ts`. They do not look the icon up in the whole lucide set, because that lookup would put every icon into the initial bundle. Unknown names keep the tab's default icon.

## Appearance and access settings (A1-T18)

The Settings window has a **Reading and display** section with four switches: High contrast, Easy-read text, Reduce motion and Low-power mode.

- **Where they live.** They are UI state in Zustand (`src/settings/access-settings.ts`), kept in this browser under `cat.ui.access`. Storage access is guarded: when storage is blocked, a change still applies for the visit and the window says so.
- **How they apply.** `<AccessAttributes>` in `AppProviders` sets them as `data-*` attributes on `<html>`, and `@cat/ui` `access.css` styles those attributes. They change the interface only, never board content, ink or page backgrounds.
- **Reduce motion.** When the switch is off, the device's reduced-motion setting still applies.
- **Catalogue.** The four entries are available and open Settings.
- **Ink.** Theme-aware ink is the `@cat/ui` `InkPalette` (each slot shown in the shade for the page surface, with the chosen hex resolved at creation per ADR-017). It stays "Not available yet" in the catalogue until the draw tray uses it with the canvas (A1-T4 onward).
- **UI size.** UI size (ADR-025) is the existing density setting: Laptop, Tablet (44 px controls) and Flat panel (56 px). Automatic never guesses the physical panel size.

Checks: `src/settings/access-settings.test.tsx`, `@cat/ui` `ink-palette.test.tsx` and `access-css.test.ts`.

## Courses, units and lessons (CR-A5-10)

`src/shell/contributions.ts` registers `curriculumRoutes` from `@cat/curriculum` (`/courses`, `/courses/:courseId`, `/lessons/:lessonId`). Each route needs sign-in and the `curriculum` flag. The Courses link (`src/layout/CoursesNavLink.tsx`) in `app.nav` has the same flag. While the server reports `curriculum: false`, the link is hidden and the routes show "Not available". The routes are registered from `src/shell/curriculum-routes.ts` with lazy pages (`src/curriculum/curriculum-pages.tsx`), so `@cat/curriculum` loads on the first visit and stays out of the initial JavaScript (the 250 kB budget). That chunk gives the pages the shell's API client through `CurriculumApiContext`, so curriculum requests share the 401 redirect and the CSRF handling. `curriculum-wiring.test.tsx` checks the ids, paths and sign-in against `curriculumRoutes`.

## Language (A1-T15 part 1)

The shell's strings live in `src/i18n/messages.en.ts` (English, ICU MessageFormat). `AppProviders` mounts `I18nProvider` with `APP_CATALOGUES` (the @cat/ui and shell messages) and the locale from `detectAppLocale()`, which matches `navigator.languages` to the shipped catalogues and falls back to English. Components call `useAppT()`; message ids are typed (`MessageId`), so a typo fails the type check. `useAppI18n().parts` formats messages that contain elements, such as the path in “There is no page at {path}.”.

Only English ships (decision D2 is open). Each new language needs the product owner's approval and a native-speaker review; machine translation is not accepted.

A missing id throws in tests, warns in development and shows the id in production.

Checks: `src/i18n/catalogues.test.ts` (ICU validity, no id clash with @cat/ui, no ASCII apostrophes, no unused messages, plurals, English fallback, locale detection), `src/i18n/app-i18n.test.tsx` (`lang` and `dir` on `<html>`), and `tooling/eslint/i18n.test.ts` for the lint rules below.

Not extracted yet (part 2, after A1-T4): `src/board/**`, the feature catalogue (`src/catalogue/**`) and window titles opened from the board.

## External services and command registry (A1-T10)

**External services** (`src/external`, ADR-021, master-product-definition §4.6). These are tool windows opened through `openShellWindow(kind)` in `src/windows/open-window.ts`:

- **YouTube** (category 1): the privacy-enhanced `youtube-nocookie.com` embed in a sandboxed iframe, with "Open on YouTube (opens in a new tab)" always shown.
- **Google search**, **Translate** and **Join a meeting** (category 2): each control that leaves the app says "opens in a new tab", and opens with `noopener,noreferrer`.

`links.ts` holds the pure parsers. It accepts only http(s) addresses; YouTube watch, short, embed, live and youtu.be links with start times; and Zoom, Meet, Teams or Webex https links. Offline, every window says what needs the internet and disables only that. The YouTube link stays available offline.

**Command registry** (`src/commands`, CR-A1-7b): the single source of intents. The command bar, the Copilot and speech (A1-T13, which stays behind the `speech` flag) only invoke intents registered here.

- **Phrase matching.** Typed phrases are matched whole against each intent's templates. The words are case-insensitive, and `{slot}` captures words. An intent's first matching template decides. The registry refuses a phrase that matches nothing, a phrase the intent's `check` rejects, and a phrase that two intents would both accept. Nothing is guessed.
- **`effect: 'shell'`** intents open windows, trays, tabs or new tabs. These are the shell intents in `shell-intents.ts`, registered by `<ShellIntents>` in `AppProviders`.
- **`effect: 'board'`** intents are registered by the board page and must run through canvas-engine commands, so each change is one undo step.
- **Catalogue dispatch.** `runCatalogueAction` dispatches catalogue actions and is exhaustive over `CatalogueAction`.

**Connected to the board.** The dock trays, the Toolbox and the command bar run catalogue entries through `useRunEntry` (`board/use-run-entry.ts`), which calls `runCatalogueAction`; tool and undo actions reach the canvas through the context it is given. The command bar (`board/CommandBar.tsx`) also interprets what is typed: when a phrase matches an intent, for example “search for volcanoes” or “play” and a YouTube link, that intent is offered first and Enter runs it. A phrase the registry understands but refuses (for example an unknown language) shows its reason instead of the results. The YouTube, Google search, Translate and Join a meeting entries are available.

Checks: `src/external/*.test.ts(x)`, `src/commands/*.test.ts(x)`, `src/board/command-bar.test.tsx` (typed phrases, refusals, catalogue entries) and `src/board/board-workspace.test.tsx`.

## Replay drawing and the File menu (A1-T14)

**Replay drawing** (catalogue entry `replay`, Live lesson tray, command bar). It replays the page on screen item by item, in the order the items were made.

- **Order.** Every new element gets a UUID v7, whose first 48 bits are its creation time, so `replayOrder` (`src/board/canvas/replay.ts`) sorts by that time. Items made in the same millisecond, and ids that are not v7, keep their paint order; ids that are not v7 come last. Groups are not steps, because their members draw.
- **View only.** Replay uses only `CanvasController.setDisplayFilter` (CR-A1-10). The document, history, selection and autosave are untouched, nothing is persisted, and the canvas takes no edits until the replay stops.
- **The bar** (`src/board/replay/ReplayBar.tsx`). It offers Start again, back, play or pause, forward, a position slider and Stop. Stop has focus when the bar opens, and Escape stops too.
- **Stopping.** Any change to the board history, such as Undo in the top bar, stops the replay and says so. So does leaving the board.
- **State.** The session handle lives in the board UI store (`replay`). Replacing or clearing it ends the session, so the canvas draws everything again.

**File menu** (`src/board/file/FileMenu.tsx`, in the action bar). Until the board has opened, it explains that it works once the board is open.

- **Print or save as PDF.** Each page is exported with the engine's `exportPng` and put on its own sheet in a container that only the print stylesheet in `src/index.css` shows. The browser's print dialog then opens, and "Save as PDF" is one of its destinations. The sheets and their object URLs are removed on `afterprint`.
- **Export page as PNG or SVG.** The page on screen is exported with `exportPng` or `exportPageSvg`, with pictures embedded through `createAssetEmbedder`, and downloaded as `<title>.png` or `<title>.svg`.
- **Save board file.** This follows board-file-format.md §6. `serializeBoardFile` writes the whole board, with each picture's bytes and its `GET /assets/{id}` metadata embedded. A picture that cannot be fetched is left out and counted.
- **Too big to save.** If the file would pass 64 MiB or 200 embedded files, the menu offers "Save without pictures" instead.
- **Open board file.** This follows §4: size check, `planImport` (migration, validation, embedded-file checks, fresh ids), upload through `@cat/curriculum`'s asset uploader (loaded only then), `applyAssetMap`, `POST /boards`, then `PUT /document` with `If-Match: "1"`. If that `PUT` fails, the new board is deleted again. If some pictures could not be imported, a dialog says how many before opening the new board.

**Bundle.** The work runs in the lazy canvas chunk, through `BoardRuntime.startReplay` and `BoardRuntime.files` (`src/board/canvas/board-files.ts`). The main chunk holds only the bar, the menu and type imports.

**Not yet.** Replay and export use the first page, which is the page the canvas shows until page navigation lands. Printing produces pictures of pages, not vector output.

Checks:

- `src/board/canvas/replay.test.ts`, `board-files.test.ts`;
- `src/board/replay/replay-bar.test.tsx`;
- `src/board/file/file-menu.test.tsx`;
- `src/commands/run-action.test.tsx`;
- `e2e/specs/shell/replay-and-file-menu.spec.ts` against the real backend: replay leaves the server document and revision unchanged; PNG and SVG downloads; save and reopen a board file; a non-board file is refused; print with `window.print` stubbed and print media emulated.

## Backend proxy

The dev (`pnpm dev`, port 5173) and preview (port 4173) servers forward `/api` and `/actuator` to `API_PROXY_TARGET` (default `http://localhost:8080`). Set it in `frontend/.env` (see `frontend/.env.example`) or the shell environment. It is read only by `vite.config.ts` and never reaches browser code.

## Boundary lint (whole workspace)

`pnpm lint` runs `frontend/eslint.config.js`, which applies these rules to every app and package. Their proof is `tooling/eslint/boundaries.test.ts`, run by `pnpm test`.

- `cat-boundaries/imports`: no deep imports, only the dependencies allowed by module-boundaries §2, and no relative imports that leave a package.
- `cat-boundaries/no-prototype` (A1-T12): nothing imports `docs/**`, including the design prototype at `docs/modules/design-system/prototype`. Path aliases with a `docs` or `prototype` segment, and pasted copies in a `prototype/` directory, are rejected too. The prototype is a design reference only (CLAUDE.md §4).
- `no-restricted-imports`: Radix is imported only inside `@cat/ui` (ADR-011).
- `no-restricted-imports` (CR-A2-4): the canvas-engine core (`packages/canvas-engine/src/**` outside `src/view/**`) imports no `react`, `react-dom`, `pixi.js` or `konva` (including subpaths), and no relative path into `view/`. The Radix restriction applies there too. Dynamic `import()` is not covered by this rule; canvas-engine's `src/core-boundary.test.ts` still checks those.
- `no-restricted-properties` and `no-restricted-syntax` (CR-A2-6): `canvas-engine`, `teaching-tools`, `curriculum` and `ai-assistant` never write HTML strings into the DOM: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`/`writeln`, `createContextualFragment`, `srcdoc` (property, attribute or JSX `srcDoc`), `dangerouslySetInnerHTML` or `DOMParser`.
- `cat-i18n/no-literal-ui-text` (A1-T15): in `apps/web/src` and `packages/ui/src`, JSX text and literal strings in props people read or hear (`aria-label`, `title`, `placeholder`, `alt`, `label`, `legend`, `hint`, `description`, `message` and others) must come from the catalogue via `t(…)`. Tests, `src/dev/**`, `src/test/**` and, until part 2, `src/board/**` are exempt.
- `cat-i18n/logical-classes` (A1-T15): in the same files, Tailwind classes use logical sides (`ms-2`, not `ml-2`; `end-0`, not `right-0`; `text-start`, not `text-left`) in `className`, `cn`/`clsx`/`cva` arguments and class records. `left-1/2` centring is allowed.
- `packages/*/spike/**` is not linted or formatted (A2-T1 renderer spike, CR-A2-3).
