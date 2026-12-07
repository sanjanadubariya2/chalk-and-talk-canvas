# Module Boundaries

Status: **Approved** · Owner: Lead Architect

This document defines which module owns what, which dependencies are allowed and how modules extend each other. Lint (frontend) and Spring Modulith verification (backend) enforce it in CI.

## 1. Ownership map

| Agent | Module(s) | Paths |
|---|---|---|
| Architect | Contracts, docs, CI | `contracts/**`, `frontend/packages/contracts/**`, `docs/{architecture,api-contracts,database,agent-tasks}/**`, `.github/**`, `CLAUDE.md` |
| Agent 1 | Shell, design system, API client, frontend tooling, E2E harness | `frontend/{package.json,pnpm-workspace.yaml,tsconfig.base.json,eslint.config.*,prettier.*}`, `frontend/apps/web/**`, `frontend/packages/ui/**`, `frontend/packages/api-client/**`, `frontend/e2e/**` |
| Agent 2 | Canvas engine | `frontend/packages/canvas-engine/**` |
| Agent 3 | Backend (all modules), database, infrastructure | `backend/**`, `infrastructure/**`, `contracts/openapi/openapi.json` (generated) |
| Agent 4 | Teaching tools | `frontend/packages/teaching-tools/**` |
| Agent 5 | Curriculum and documents | `frontend/packages/curriculum/**` |
| Agent 6 | AI frontend and AI contract proposals | `frontend/packages/ai-assistant/**`, `docs/api-contracts/ai/**` (draft until approved) |

E2E tests: Agent 1 owns the harness and the smoke suite. Feature agents add specs under `frontend/e2e/specs/<their-area>/`. This is the one sanctioned shared directory, and agents write only their own subfolder.

### 1.1 Feature ownership added on 2026-11-22 (one owner per feature)

| Feature | Owner | Not owned by |
|---|---|---|
| Prototype layout in production (dock, trays, command bar, top and bottom bars, sidebar tabs) | Agent 1 (`apps/web`, `@cat/ui`) | Feature packages contribute through slots only |
| Typography, handwriting font registry, surface presets, ink palette and visibility mapping data | Agent 1 (`@cat/ui`) | The engine receives hex colours and font ids only |
| Background-change visibility *command*: plan, preview overlay, single transaction | Agent 2 | |
| Autosave, save-status model, IndexedDB recovery buffer | Agent 2 | Agent 1 renders status, the recovery prompt and the conflict dialog. Agent 3 guarantees revision semantics only. |
| Sharing links, scope enforcement, Copy board | Agent 3 (backend `board` module) | Agent 1 builds the Share dialog UI and the read-only viewer route |
| Command registry (typed and voice commands) | Agent 1 | Agent 6 may invoke registered intents. It never adds a second registry. |
| Shell link-outs (search, translate, meeting, web link) | Agent 1 | |
| Screen recording, document camera, classroom widgets | Agent 4 | |
| Insert-format builders (table, mind map, timeline, templates) | Agent 4 | The AI server builds its own layouts in Java (Agent 3) from the same layout specification |
| 3D Type 1 solids, Type 2 interactive objects, Type 3 simulations | Agent 4 | Agent 2 provides only the plugin drawing and overlay hosts |
| Copilot tab content | Agent 6 | Agent 1 provides the tab host |
| Speech (dictation, captions, voice input), behind the `speech` flag | Agent 1 | |

### 1.2 Prototype boundary

`docs/modules/design-system/prototype/**` is a design reference. No production package or app may import it, copy its stand-in renderer or ship its fixture data or scripted responses. Agent 1 enforces this with a lint rule (A1-T12). Reproducing its *design* (layout, tokens, interactions) in production code is expected.

## 2. Frontend dependency rules

```
                 apps/web (shell)
     ┌──────────┬──────┴─────┬───────────────┐
     ▼          ▼            ▼               ▼
teaching-tools  curriculum   ai-assistant    (route/slot composition)
     │          │            │
     └────┬─────┴──────┬─────┘
          ▼            ▼
    canvas-engine   api-client ───► contracts
          │            │
          ├──────► ui ◄┘   (ui depends on nothing internal)
          └──────► contracts
```

| Package | May import |
|---|---|
| `apps/web` | every package (public entry points only) |
| `teaching-tools`, `curriculum`, `ai-assistant` | `ui`, `api-client`, `contracts`, `canvas-engine` |
| `canvas-engine` | `contracts`, `ui` (React binding only, for handles and cursors if needed) |
| `api-client` | `contracts` |
| `ui` | nothing internal |
| `contracts` | nothing internal (Zod only) |

Forbidden:

- A feature package importing another feature package.
- Deep imports such as `@cat/canvas-engine/src/...`.
- Any package other than `apps/web` mounting global providers.
- Any package other than `api-client` calling `fetch` against `/api`.

Feature packages may read the `QueryClient` from context. They define their own query hooks with `@cat/api-client` helpers and follow the key convention `[module, resource, ...params]`, for example `['curriculum','course',id]`.

## 3. Extension points (shared contracts, owned by the Architect)

All of these interfaces live in `@cat/contracts`. Implementations live in their owner's package.

### 3.1 Canvas plugin API (implemented by Agent 2, consumed by Agents 4, 5 and 6)

```ts
interface CanvasPlugin {
  id: string;                         // namespaced: "teaching-tools/ruler"
  tools?: ToolDefinition[];           // pointer-driven tools for the toolbar
  elementTypes?: CustomElementDefinition[]; // custom element renderers and hit-tests
  overlays?: OverlayDefinition[];     // DOM overlays positioned in world space
}

interface CustomElementDefinition<D = unknown> {
  customType: string;                 // "curriculum/pdf-page"
  dataSchema: ZodType<D>;             // validates CustomElement.data
  createRenderNode(ctx: RenderContext, el: CustomElement<D>): RenderNodeHandle;
  getBounds(el: CustomElement<D>): Box;
  hitTest?(el: CustomElement<D>, point: Vec2, tolerance: number): boolean;
}
```

Plugins mutate the document only through `EngineCommands`, such as `insertElements`, `updateElements`, `deleteElements` and `transaction(fn)`. Every mutation goes through undo/redo and autosave. Plugins never access the PixiJS application directly. `RenderContext` exposes a limited, documented surface. Agent 2 publishes the exact API in A2-T3, and the Architect approves it before Agents 4 and 5 build on it.

**Approved plugin API (2026-12-06, A2-T3, PR #26):** `docs/modules/canvas-engine/plugin-api.md` supersedes the sketch above. Decisions D1–D10 of that document are approved as proposed:
- the types are an **engine-owned public interface** exported from `@cat/canvas-engine` (like §3.2a), not part of `@cat/contracts`;
- a structural `DataSchema<D>`, which Zod schemas satisfy;
- `render(el, ctx)` with `invalidate()`, instead of a render-node handle, and `getBounds` optional;
- P1: bounds are the unrotated local box;
- P2: the eraser does not erase custom elements in v1;
- P3: validation is non-fatal on load and fatal on commands;
- P4: plugins get no direct access to the renderer;
- P5: the first matching snap provider locks for the gesture;
- P6: instruments are not persisted;
- shortcuts go through the shell command registry (CR-A1-7b);
- an element with a newer `customVersion` than its plugin is treated as unknown.

Two binding additions:
1. **Untrusted content.** `custom.data`, document text and AI proposals are untrusted input. Overlays, editors and `render` must never assign it to `innerHTML` or an equivalent HTML sink, and must never load URLs from it other than through `asset(assetId)`. Text goes through `textContent` or `RenderContext.text`.
2. **Bounded operations.** `applyOperations` rejects a batch that targets elements on another page, or that would exceed `LIMITS` (elements per page, document size), with `CommandError` and no change. The shell or plugin supplying a proposal shows the error.

### 3.2 Shell slots (implemented by Agent 1)

`RouteContribution`, `SlotContribution { slot: 'board.toolbar' | 'board.sidebar.right' | 'board.panel.bottom' | 'app.nav'; component; order }` and `FeatureFlag` keys.

**Sidebar tabs (ADR-023):** a `board.sidebar.right` contribution also carries `tab: { id: 'properties' | 'toolbox' | 'library' | 'copilot'; label; icon }`. The tab set and order are fixed by the prototype, so a contribution fills an existing tab and cannot add or move one. The `copilot` tab is filled by `@cat/ai-assistant`. Feature flags include `sharing`, `speech` (off by default, ADR-024), `ai` (from capabilities) and `teachingTools`.

**Types (2026-12-06):** these are exported from `@cat/contracts` (`frontend/packages/contracts/src/shell/extension-points.ts`): `SHELL_SLOTS`, `SIDEBAR_TABS`, `FEATURE_FLAGS`, `SlotContribution<C>`, `RouteContribution<C>`, `FeatureFlag` and type guards. They are framework-neutral: the shell narrows `C` to its React component type. The shell must not redefine them.

**Board overlays (CR-A4-7, approved 2026-12-07):** a screen-space layer over the board viewport for classroom tools that need no world coordinates, such as the spotlight and the screen shade.

```ts
interface BoardOverlayContribution { id: string; title: string; Component: ComponentType<BoardOverlayProps> }
interface BoardOverlayProps { width: number; height: number; onClose(): void; focusBoard(): void; reducedMotion: boolean }
```

- **Producer:** a feature package exports its contributions, for example `TEACHING_TOOLS_BOARD_OVERLAYS`. Components use only `@cat/ui` and plain DOM, with no engine access. Their state is ephemeral and never persisted.
- **Mounting:** the shell (Agent 1) mounts at most one board overlay at a time, behind its feature flag, opened from the toolbox (catalogue kind `board-overlay`). It sits in an absolutely positioned container with exactly the board viewport's box, and gets new `width` and `height` on resize. It is unmounted on a change of board, page or presentation mode, and on `onClose`.
- **Z-order:** above the canvas and every engine overlay (world layers, the text editor, `openEditor` views); below the shell chrome (toolbar, sidebars, tool windows, menus, dialogs, toasts).
- **Input:** the container is `pointer-events: none`. An overlay sets `pointer-events: auto` only on its own interactive parts, so the rest of the board still receives input.
- **Keyboard:** the overlay takes focus when it opens, and Esc calls `onClose` and then `focusBoard`. Each overlay is a named `role="group"`.

### 3.2a Persistence adapter (Agent 2 defines, Agent 1 implements; approved 2026-12-06, A2-T4 PR #14)

`PersistenceAdapter`, `PersistenceError` (kinds: `conflict`, `precondition-required`, `schema-version`, `invalid`, `too-large`, `unauthenticated`, `not-found`, `rate-limited`, `offline`, `server`, `unknown`) and `SaveState` are **approved as an engine-owned public interface**. They are exported from `@cat/canvas-engine`, so they do not move to `@cat/contracts`, and they change only with Architect approval, like any extension point. The specification is `docs/modules/canvas-engine/persistence.md`. Approved details:
- autosave debounce of 2 s (ADR-020) plus a **10 s maximum wait** during continuous editing;
- one request in flight;
- backoff from 1 s up to 30 s with jitter;
- no automatic retry on `428`, `422`, `400`, `413`, `401` or `404`;
- `412` makes the conflict sticky and never discards edits;
- local recovery is offered, never applied silently;
- recovery is cleared on sign-out.

Agent 1's HTTP adapter (A1-T4) follows persistence.md §9.

### 3.3 AI to canvas proposals (Agent 6 proposes, Architect approves)

The AI never mutates a board directly. The backend returns a `CanvasProposal`, which contains a list of element inserts and updates expressed in canvas schema types. `@cat/ai-assistant` previews it as a ghost layer through an engine overlay. Engine commands apply it only when the user explicitly accepts.

## 4. Backend module rules

| Module | May depend on (`api` packages and events only) |
|---|---|
| `shared` | nothing |
| `identity` | `shared` |
| `asset` | `shared`, `identity` |
| `board` | `shared`, `identity`, `asset` |
| `curriculum` | `shared`, `identity`, `board`, `asset` |
| `ai` | `shared`, `identity`, `board`, `curriculum` (read-only context) |
| `system` | `shared` (reads config for capabilities) |

- Modules do not join across each other's tables in queries. Cross-module data is fetched through the owning module's `api` service.
- A database foreign key across modules (for example `board.owner_id` → `app_user.id`) is allowed for integrity only.
- Deletion fan-out uses events. For example, `BoardDeleted` lets `curriculum` unlink lessons.
- Sharing (ADR-019) lives in the `board` module. Shared asset streaming is served from `board` and calls `asset.api` only after `board` has confirmed that the current document references the asset. `asset` never accepts share tokens itself.
- Only Agent 3 writes backend code. Agent 6 specifies AI behaviour and contracts, and Agent 3 implements the backend `ai` module against them.

## 5. Change process

1. The requesting agent adds an entry to `docs/agent-tasks/change-requests.md`, or describes the change in their PR, naming the affected owner and contract.
2. The Architect approves or rejects it and, if needed, updates the contract docs. The PR is labelled `contract-change`.
3. The owner implements the change. No agent edits another owner's files unless the Architect records an approved exception for a specific task.
