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

### 3.2 Shell slots (implemented by Agent 1)

`RouteContribution`, `SlotContribution { slot: 'board.toolbar' | 'board.sidebar.right' | 'board.panel.bottom' | 'app.nav'; component; order }` and `FeatureFlag` keys.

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
- Only Agent 3 writes backend code. Agent 6 specifies AI behaviour and contracts, and Agent 3 implements the backend `ai` module against them.

## 5. Change process

1. The requesting agent adds an entry to `docs/agent-tasks/change-requests.md`, or describes the change in their PR, naming the affected owner and contract.
2. The Architect approves or rejects it and, if needed, updates the contract docs. The PR is labelled `contract-change`.
3. The owner implements the change. No agent edits another owner's files unless the Architect records an approved exception for a specific task.
