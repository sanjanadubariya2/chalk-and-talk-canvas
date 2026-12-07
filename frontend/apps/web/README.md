# @cat/web

**Owner:** Agent 1 (Shell and design system)

The shell application (React, TypeScript strict, Vite, Tailwind via `@cat/ui/tailwind.css`).

## Shell (A1-T5)

- **Providers** (`src/AppProviders.tsx`, mounted only here): appearance (`ThemeProvider`), TanStack Query (`createQueryClient` from `@cat/api-client`), `FeaturesProvider`, the shell registry, tooltips and toasts.
- **Router** (React Router 8, library mode, ADR-010; `src/router.tsx`): a root layout, `/` redirects to `/boards`, every registered route renders inside the layout, `*` shows the not-found page, and a root error boundary (`RouteErrorPage`) catches render errors.
- **Registry** (`src/shell/registry.ts`): implements the shell extension points from `@cat/contracts` (module-boundaries §3.2). Contributions are validated on registration: unique ids and paths, known slots and flags, and right-sidebar contributions fill one of the four fixed tabs (`properties`, `toolbox`, `library`, `copilot`, ADR-023) exactly once. `useSlot(slot)` and `<SlotOutlet>` render a slot's enabled contributions by `order`; `useSidebarTabs()` returns the four tabs in prototype order for the board screen (A1-T6). Feature packages' contributions are registered in `src/shell/contributions.ts`.
- **Feature flags** (`src/features`): `ai` and `sharing` come from `GET /api/v1/system/capabilities`; `speech` (off by default, ADR-024) and `teachingTools` come from `VITE_FEATURE_*` build variables. While capabilities load, and if they fail, **every** flag is off. A failure shows a visible notice with a retry. Contributions whose flag is off are hidden from navigation; a flagged route shows an explicit "Not available" state.
- **Layout** (`src/layout/AppLayout.tsx`): skip link, top bar (product link, main navigation, appearance menu), the capabilities notice and the content. Below 768 px the main navigation becomes a bottom bar within thumb reach (ADR-025). Targets follow the density tokens and are at least 44 px on coarse pointers (56 px at interactive-flat-panel density). No hover-only actions.
- **Boards** (A1-T4): `/boards` is the board list (see below); sign-in is A1-T3.

Checks: `src/**/*.test.ts(x)` (registry, flags, provider failure path, routing, error boundary, keyboard) and `e2e/specs/shell/layout.spec.ts` (360 px phone, 768 px tablet, 1280 px desktop and 1920 px touch panel: no horizontal scroll, target sizes, keyboard order, axe).

## Board workspace (A1-T6)

`/boards/:boardId` is a full-screen route (registered with `{ layout: 'full-screen' }`, so it renders outside `AppLayout`) in the prototype layout. Every control that needs something not built yet is `aria-disabled`, says why in its description and tooltip, and explains itself when pressed. Nothing pretends to work.

- **Catalogue** (`src/catalogue`): one frozen list of the 151 entries in `docs/modules/design-system/feature-inventory.md`, each with tray or group, ADR-021 integration category, owner, optional feature flag and a production status (`available`, `not-available` or `deferred`) with a reason. Reasons, labels and descriptions are plain teacher-facing language: they never contain backlog, ADR or change-request ids (a catalogue test enforces this). Tracking lives in `owner` (the backlog task, or `deferred`) and the optional `tracking` field, neither of which is rendered. Currently 9 available, 130 not available yet, 12 deferred. `query.ts` searches it (case- and accent-insensitive, every word must match); `catalogue.test.ts` checks it against the inventory and `@cat/teaching-tools`. The dock trays, the Toolbox tab and the command bar all read this list, so a status changes in one place.
- **Layout** (`src/board`): the dock (a toolbar with roving focus: Select, Pan, the eight trays, the Toolbox button) sits left by default, right or bottom per settings, and at the bottom below 1024 px; trays list available entries and fold the rest under "Not available yet" (open by default when nothing in the tray is available, still collapsible). Top bars hold the identity group and the action bar; bottom bars hold zoom and pages, with no fake numbers. The right sidebar has the four fixed tabs (ADR-023); below 1280 px it overlays the canvas and on phones it is a bottom sheet. At touch density the action bar moves to the bottom row and the sidebar starts lower. Ctrl/Cmd+K (or the find button) opens the command bar over the catalogue and the shell actions.
- **UI store** (`src/board/board-ui-store.ts`, Zustand): open tray, Tools tab, sidebar open state and tab, command bar, dock side. Only the dock side is persisted (`cat.ui.board`, guarded storage access). No server data lives here.
- **Window manager** (`src/windows`, Zustand): non-modal tool windows that open centred and cascade, raise on focus, move by pointer drag or with the arrow keys on the move handle, minimise and close (returning focus), and stay inside the board area. Settings (appearance, UI size, dock position, server feature status, planned settings marked "Not available yet") is the first window.
- `@cat/ui` `Dialog` gained `initialFocusRef`, used by the command bar to focus its search field.

### Catalogue ownership

The 51 entries A1-T6 left without an owner are assigned in `docs/agent-tasks/implementation-backlog.md` § Catalogue ownership. `CATALOGUE_OWNERSHIP` in `src/catalogue/catalogue.ts` mirrors that table (owner `deferred` means out of v1), and a test keeps every entry assigned. Statuses did not change: D1-scoped entries stay not available, (d) entries stay deferred.

Checks: `src/catalogue/catalogue.test.ts`, `src/board/*.test.tsx`, `src/windows/window-manager.test.tsx`, `src/settings/settings.test.tsx`, and `e2e/specs/shell/board-workspace.spec.ts` (1440 px laptop light and dark, 1920 px touch panel, 1180 and 820 px touch tablets, 360 px phone: layout, target sizes, keyboard, axe). Set `CAT_CAPTURE_SCREENSHOTS=1` to write review screenshots to `docs/modules/design-system/review/a1-t6-2026-12-06/`.

## Board list and board page (A1-T4)

- **Board list** (`src/pages/BoardsPage.tsx`): TanStack Query over `GET /api/v1/boards` (`@cat/api-client` `boards.ts`, generated OpenAPI types). Search, pages of 48, create (opens the new board), rename and delete, with loading, empty, no-match, error-with-retry and signed-out states. `/boards/new` creates an "Untitled board" and replaces itself with it, which is the quickest route to an empty board (used by the canvas e2e specs).
- **Board page** (`src/board/BoardWorkspace.tsx`): the canvas chunk (`src/board/canvas/BoardCanvas.tsx`, PixiJS) is lazy-loaded so it stays out of the initial bundle. `CanvasView` mounts at once with `engine={null}`; `openBoard` loads the document and any local recovery copy, then the engine is passed in. The host is `role="application"` named "Lesson board" with `data-status` (`ready` once drawing), inside `data-testid="board-canvas"`. These are all real engine tools: Select (move, resize, rotate), Pen, Highlighter, Eraser, Line, Arrow, Text (the engine's text editor overlay), Sticky note (a filled `sticky-note` shape) and every other 2D schema shape. `src/board/canvas/canvas-tools.ts` maps each tool id to its engine tool. Shapes and regular polygons (3 to 12 sides) are chosen in the **Shapes** window (`src/board/shapes/ShapePickerPanel.tsx`). Undo and Redo use the engine history (Ctrl+Z, Ctrl+Shift+Z on the canvas). Tool choice is UI state in Zustand (`useCanvasTool`). Not yet available: Pan as a tool, a label typed onto a sticky note (use the Text tool on top), and the Properties tab for style changes.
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

## Page background and Improve visibility (A1-T11)

The **Page background** button in the Pages bar opens a window (`src/board/background/BackgroundPanel.tsx`). The catalogue entries `backgrounds` and `patterns` open the same window. It sets the page on screen to Paper, Graphite or Chalkboard (`@cat/ui` `CANVAS_SURFACES`) and to a pattern: Plain, Dots, Grid, Lines or Music staff. Each change is one undo step through `engine.commands.setPageBackground`, and content is never recoloured (ADR-018).

When content would be below 3:1 on the new surface, `engine.planVisibility` plans the changes using `@cat/ui` `mapInkToSurface`, and the window offers **Improve visibility**:

- **Preview** shows the proposed colours through `CanvasController.previewVisibility`; nothing changes yet.
- **Apply new colours** runs `engine.commands.applyVisibility`, as one undo step.
- **Cancel** and **Keep colours** change nothing.

A plan made before the content changed is never applied. The window says so instead. Pages are not navigable yet (A1-T14), so "this page" is the board's first page.

## Board text fonts (A2-T6)

`src/board/canvas/font-stack.ts` builds the board's `FontStackResolver`. Text in the `handwriting` and `cursive` families resolves through the `@cat/ui` `handwritingRegistry`: the element's `handwritingStyle` if it names a registered font of that style, else the default. Other families keep the engine's stacks. `BoardCanvas` passes the resolver to `createTextLayout` (measuring and hit-testing) and to `CanvasView` (drawing), and passes `textLayout` so measurements are redone once the fonts load. It imports `@cat/ui/handwriting-fonts.css`, which bundles Playpen Sans and Playwrite GB J, so the fonts load only with the board chunk. Locale defaults are not used yet, because the built-in registry has none. The shared (view-only) board gets the same wiring once A1-T7 merges.

## Insert a table or diagram (A4-T10 builders)

The Insert tray entries Table, Mind map, Tree diagram, Process flow, Cycle diagram, Timeline, Venn diagram and T-chart open one window (`src/board/insert/InsertFormatPanel.tsx`) on the format the entry names (`insert:*` actions).

- The teacher types the content as lines. `format-text.ts` reads it into the builder's input: commas or tabs for table cells, an indented outline for mind maps and trees, and "date: event" for timelines. If the text doesn't fit the format, the window says what to change.
- `build-format.ts` calls the `@cat/teaching-tools` builders through the package index only. It centres the result on the middle of the visible board (`BoardRuntime.visibleCentre`). Builder limits come back as messages.
- The operations go through `engine.applyOperations` as one undo step. The result is one group of ordinary shapes, lines and text, with no new element types.
- Kanban, document block, slide and templates stay "Not available yet": no builder exists for them.
- Checks: `format-text.test.ts`, `build-format.test.ts`, `insert-format-panel.test.tsx`, and E2E `CAT_E2E_BACKEND=1 pnpm e2e specs/shell/insert-formats`.

## Copilot tab host (A1-T8, CR-A6-9, CR-A6-10)

The Copilot tab's content is `@cat/ai-assistant`'s `copilotSidebarContribution`, registered in `src/shell/contributions.ts`; the shell builds no Copilot UI. `src/board/copilot/BoardCopilotHost.tsx` wraps the board screen in `CopilotHostContext` and provides:

- **capabilities:** `features.ai` from the server (loading, ready or error). While AI is off, the tab shows its own "The Copilot isn’t available" state and nothing is sent.
- **client:** `null` until the raw streaming request helper exists in `@cat/api-client` (CR-A6-1). Until then the tab stays in that same state even if the server reports AI.
- **context:** board id and title, the page on screen ("Page 1 of N") and the selection, which updates as it changes. `lessonId` and `lessonTitle` are `null`, because boards aren't linked to lessons yet.
- **canvasPort:** `createEngineProposalPort` over the engine. Previews go through `CanvasController.previewOperations`, and Apply is one undo step. It's built in the canvas chunk (`BoardRuntime.proposalPort`), so engine code stays out of the main chunk.
- **flushPendingSave:** saves now and rejects unless the board ends up saved. The panel then shows its save-failed state instead of sending stale context.
- **getPlacement:** the middle of the visible board.

Checks: `board-copilot-host.test.tsx` and `board-workspace.test.tsx` (the tab is fourth and honestly off).

## Pages (A1-T14 part 1)

The page bar (`src/board/pages/PageControls.tsx`, inside `PageBar` in `BoardBottomBars.tsx`) has Previous page, the page list ("n / N"), Next page and Add page. Before the board opens, each one says "Works once the board is open".

- **Page on screen:** the URL holds it as `?page=<id>` (system-architecture §4.3, URL state), so a reload keeps the page. `usePages` (`pages.ts`) reads it against the document through the engine's `resolveActivePage`. If the page no longer exists (undo of Add page or Duplicate, a delete, a stale link), the last page the teacher was on that still exists is shown (`usePageTrail`, `resolvePageOnScreen`). Only when there is none is the first page shown, through the engine's `resolveActivePage`. Changing page replaces the history entry, so Back still leaves the board. `BoardRuntime.currentPageId()` and the Copilot context follow the same value.
- **Page list:** shows every page as a radio item (its title, or "Page n"). For the page on screen it has Rename…, Duplicate, Move earlier, Move later and Delete page. A page with content asks before it is deleted; an empty page goes at once. The last page can't be deleted, and Add page and Duplicate are disabled at the 100-page limit.
- **Undo:** every change is one engine command (`addPage`, `updatePage`, `duplicatePage`, `reorderPages` or `deletePage`), so each is one undo step and is saved like any other edit. Before a page is deleted, the page after it (or before it, for the last page) is shown, using the engine's `pageAfterDelete`.
- **Keys:** `[` and `]` move to the previous and next page. They're ignored while focus is in a field, a menu, a list or a dialog.
- **Catalogue:** "Multiple pages" and "Duplicate, delete, rename and reorder pages" are available, and both open the page list (`open-page-list`). Page thumbnails aren't built yet, and the entry says so.
- **Checks:** `page-controls.test.tsx` on a real `EngineCore`, `board-copilot-host.test.tsx`, `run-action.test.tsx`, `catalogue.test.ts`, and E2E `CAT_E2E_BACKEND=1 pnpm e2e specs/shell/pages`.

## Board plugins

Canvas plugins (plugin-api.md §3) reach the board through one list, `BOARD_PLUGINS` in `src/board/canvas/board-plugins.ts`.

- **One registry.** BoardCanvas creates one registry (`createPluginRegistry`) for the board screen and passes it to both `EngineCore` and `<CanvasView plugins>`.
- **Each entry** has the plugin's `id`, an `enabled(gate)` check over the client flags and server capabilities, and a `create()` that builds the plugin.
- **Registration follows the gates.** The enabled entries are registered, and registration is redone only when the set of enabled entries changes (`enabledKey`). A plugin registered after the board opened has its elements re-indexed and redrawn by the engine.
- **A broken plugin is skipped.** If an entry fails to register, the failure is logged and the board still opens.
- **Today it has one entry:** `curriculum/documents` (PDF pages), enabled while `capabilities.features.pdfImport` is on.
- **Adding a plugin** (Agent 4's instruments, model-3d, number line, function graph, maths and solids) means adding an entry with `enabled: ({ flags }) => flags.teachingTools`. No new plumbing is needed.
- **Code chunk.** The list lives in the canvas chunk, so plugin code stays out of the main chunk.

## Picture from device (CR-A5-11)

The Insert tray's "Picture from device" (`import-image`) opens a file picker for PNG, JPEG, WebP and GIF.

- **Where it lives.** The hidden input is in the canvas chunk (`BoardImportInputs.tsx`), so the importer stays out of the main chunk. Before the board opens, the entry explains that it works once the board is open.
- **Uploading and placing.** `importOntoBoard` (`board-import.ts`) calls `@cat/curriculum`'s `importFileIntoBoard`. That checks the file, uploads it as the teacher's asset (`createApiAssetUploader`) and builds the insert. The insert is applied with `engine.applyOperations` as one undo step, on the page on screen, inside the visible area.
- **Messages.** While the file uploads, "Adding <file>…" shows. The outcome is a toast in plain text: added (Undo removes it), or why not.
- **Shared builder.** `BoardRuntime.importDeps()` builds the dependencies: uploader, the server's limits, target page, viewport, and pdf.js only while `pdfImport` is on. The Library tab (CR-A5-13) will use the same builder.
- **PDF document** stays "Not available yet" while the server has `pdfImport` off, until Agent 5's real-backend check passes. The documents plugin and pdf.js are already gated on that capability.
- **Checks:** `board-import.test.ts` (registry and import, on a real `EngineCore`), `run-action.test.tsx`, `catalogue.test.ts`, and E2E `CAT_E2E_BACKEND=1 pnpm e2e specs/shell/picture-import`.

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
