# System Architecture

Status: **Initial: approved by the Lead Architect** · Last updated: 2026-11-21

## 1. Context

Chalk-and-Talk Canvas is a browser-based teaching whiteboard. Its primary users are teachers who prepare and deliver lessons on laptops, tablets and classroom interactive flat panels. These panels often have low-power GPUs and touch or pen input.

### Capabilities, in priority order

1. **Foundations:** an application shell, a design system, authentication, a board list and a persistent backend.
2. **Canvas:** an infinite, multi-page canvas with pen, highlighter, eraser, shapes, text, selection, transform, undo/redo, pan/zoom and autosave.
3. **Teaching tools:** ruler, protractor, compass, timer, graph and function plotter, and 3D model viewer.
4. **Curriculum and documents:** courses, units and lessons linked to boards, plus PDF and image import onto the canvas.
5. **AI assistant:** a contextual teaching assistant that proposes content and canvas changes. The user must accept a proposal before anything changes.
6. **Quality:** integration tests, E2E tests and performance budgets.

### Out of scope for the initial phases

These are deliberately deferred. The design must not prevent them.

- Real-time multi-user collaboration (see ADR-008).
- Student accounts, classes and sharing permissions beyond owner-only access.
- Native or mobile apps.
- Offline-first editing. Local unsaved-changes recovery is in scope.

## 2. High-level view

```
┌─────────────────────────────── Browser (SPA) ───────────────────────────────┐
│  apps/web (Shell: routing, layout, auth pages, providers)  ── Agent 1        │
│     │ composes                                                               │
│     ├── @cat/ui            design system (Tailwind + headless primitives)    │
│     ├── @cat/api-client    fetch wrapper, CSRF, errors, QueryClient          │
│     ├── @cat/canvas-engine document store, renderer (PixiJS), tools,         │
│     │                      plugin API, persistence adapter  ── Agent 2       │
│     ├── @cat/teaching-tools  canvas plugins + widgets (Three.js) ── Agent 4  │
│     ├── @cat/curriculum      course/lesson UI, PDF/image import ── Agent 5   │
│     ├── @cat/ai-assistant    assistant panel, proposals UI    ── Agent 6     │
│     └── @cat/contracts       shared TS types + schemas (Architect)           │
└───────────────────────────────────────┬─────────────────────────────────────┘
                                        │ HTTPS, JSON, /api/v1, session cookie + CSRF
                                        │ SSE for AI streaming
┌───────────────────────────────────────▼─────────────────────────────────────┐
│  Spring Boot modular monolith (Spring Modulith)                ── Agent 3    │
│   identity │ board │ asset │ curriculum │ ai │ system │ shared (kernel)      │
└───────┬───────────────────────────┬──────────────────────────────┬──────────┘
        │ JDBC (Flyway-managed)     │ Object storage port           │ AI provider port
   ┌────▼─────┐               ┌─────▼───────────────┐         ┌────▼──────────┐
   │PostgreSQL│               │Local FS (dev) /     │         │LLM provider   │
   │   17     │               │S3-compatible (prod) │         │(ADR-009)      │
   └──────────┘               └─────────────────────┘         └───────────────┘
```

Deployment unit: one backend JAR or container and one static SPA bundle. In production a reverse proxy or the backend serves the bundle from the same origin, so cookies are first-party and no CORS is needed. In development, Vite proxies `/api` to `localhost:8080`.

## 3. Repository layout

```
/
├── CLAUDE.md                       project rules
├── README.md
├── contracts/                      machine-readable shared contracts (Architect)
│   ├── canvas/canvas-document.schema.json
│   └── openapi/openapi.json        exported from backend; CI checks freshness
├── docs/
│   ├── architecture/  api-contracts/  database/  agent-tasks/
│   └── modules/<area>/             per-module notes written by owning agents
├── frontend/                       pnpm workspace (Agent 1 owns root config)
│   ├── apps/web/                   shell application
│   ├── packages/{ui,api-client,contracts,canvas-engine,
│   │             teaching-tools,curriculum,ai-assistant}/
│   └── e2e/                        Playwright tests
├── backend/                        Gradle project, Spring Boot (Agent 3)
├── infrastructure/                 docker-compose (Postgres, MinIO), Dockerfiles (Agent 3)
└── .github/workflows/              CI (Architect)
```

## 4. Frontend architecture

### 4.1 Packages

Each package has a `package.json`, an `src/index.ts` public entry point, its own tests and a README. Packages are TypeScript source packages consumed by Vite directly. They are not pre-built, so there is no separate library build step during development.

| Package | Responsibility |
|---|---|
| `apps/web` | Routing, layout, providers (QueryClient, theme, feature flags), auth pages, board list, board page composition, error boundaries |
| `@cat/ui` | Design tokens (Tailwind preset), primitives (Button, IconButton, Input, Dialog, Popover, Tooltip, Toast, Menu, Tabs, Panel, Toolbar), icons, theming (light, dark, chalkboard) |
| `@cat/api-client` | `apiFetch` (CSRF, problem+json errors, 401 handling), generated API types, QueryClient factory, query key conventions |
| `@cat/contracts` | Canvas document TS types, Zod schemas, migrations, plugin API interfaces, shared enums |
| `@cat/canvas-engine` | Framework-agnostic engine core plus a thin React binding (`<CanvasView>`, `useEngine`) |
| `@cat/teaching-tools` | Engine plugins (tools and custom elements) and non-canvas widgets |
| `@cat/curriculum` | Curriculum routes and components, document import plugins |
| `@cat/ai-assistant` | Assistant panel, conversation UI, proposal preview and apply |

### 4.2 Composition

Feature packages never import each other. The shell composes them in three ways:

- **Routes:** each feature package exports route definitions such as `curriculumRoutes`, which the shell mounts.
- **Slots:** the board page exposes named UI slots (`toolbar.tools`, `sidebar.right`, `panel.bottom`). Features export slot contributions.
- **Canvas plugins:** features register tools and custom element types with the engine through the plugin API defined in `@cat/contracts`.

### 4.3 State

| Kind | Where it lives | Example |
|---|---|---|
| Server state | TanStack Query | board list, board metadata, courses, current user |
| Canvas document | Engine store (outside React; subscribe via selectors) | elements, pages |
| Ephemeral UI | Zustand, one store per package and never shared across packages | active tool, open panels, viewport |
| URL state | Router | board ID, page ID |

Document load and save go through the engine's persistence adapter. The shell injects an adapter built on `@cat/api-client`, so the engine does not depend on HTTP.

## 5. Backend architecture

A Spring Modulith modular monolith in package `com.chalkandtalk`:

| Module | Responsibility |
|---|---|
| `identity` | Users, registration, login and logout, sessions, current user |
| `board` | Board metadata, canvas document persistence, optimistic concurrency, revisions |
| `asset` | Upload, validation, storage port (filesystem or S3), streaming download |
| `curriculum` | Courses, units, lessons, ordering, lesson-to-board links |
| `ai` | Conversations, provider gateway port, streaming, usage accounting, rate limits |
| `system` | Capabilities and feature flags endpoint, build info |
| `shared` | Kernel: IDs, problem-details error handling, clock, pagination types. It contains no business logic. |

Each module uses a `api/` sub-package (its public service interfaces, DTOs and events), `web/` (controllers), and `internal/` (entities, repositories, implementation). Modules call other modules only through `api/` or by publishing and consuming application events. `ApplicationModules.of(...).verify()` runs in CI.

Cross-cutting choices:

- Errors are returned as RFC 9457 `application/problem+json`.
- Validation uses Jakarta Bean Validation on DTOs. Canvas documents are additionally validated against `contracts/canvas/canvas-document.schema.json`.
- Persistence uses Spring Data JPA. Canvas content is stored as `jsonb` and mapped as a string or `JsonNode`, so the backend does not model elements.
- Configuration comes from `application.yml` with environment variable overrides. No secrets live in the repository.
- Observability uses Actuator (`/actuator/health` and `/actuator/info` are public; everything else is restricted), structured JSON logs and a request ID filter.

## 6. Security model

- **Authentication:** email and password, hashed with Argon2id through Spring Security's `DelegatingPasswordEncoder`. Sessions are server-side (Spring Session JDBC) and use an `HttpOnly`, `Secure`, `SameSite=Lax` cookie.
- **CSRF:** Spring's cookie-based CSRF token (`XSRF-TOKEN` cookie, `X-XSRF-TOKEN` header). `@cat/api-client` handles it automatically.
- **Authorisation:** in the initial phases every resource is owner-only. Each service method checks `ownerId == currentUser`. Return `404` rather than `403` for resources the user does not own, so their existence is not revealed.
- **Uploads:** an allow-list of MIME types, verified by magic bytes. Size limits apply. Files are served with `Content-Disposition` and `X-Content-Type-Options: nosniff`. SVG is not allowed in phase 1.
- **AI:** provider keys live only on the server, in environment variables. The browser never talks to an AI provider directly. AI output is treated as untrusted. Canvas changes from AI are proposals that the user must accept.

## 7. Quality attributes and budgets

| Attribute | Target |
|---|---|
| Ink latency (pointer to pixel) | ≤ 16 ms per frame on a mid-range laptop. A recorded figure on a low-end panel or Chromebook class device, measured in A2-T1. |
| Pan and zoom | ≥ 55 fps with 5,000 strokes on a page (mid-range laptop) |
| Board open | ≤ 1.5 s for a 2 MB document over a local network |
| Autosave | debounced 2 s after the last change; never loses more than 5 s of work after a crash (local recovery buffer) |
| Initial JS (shell route) | ≤ 250 kB gzip. Canvas and Three.js are lazy-loaded. |
| Backend p95 | ≤ 200 ms for CRUD endpoints, excluding uploads and AI |

## 8. Decision Log (ADRs)

| ID | Decision | Status |
|---|---|---|
| ADR-001 | **Modular monolith backend** with Spring Modulith-enforced module boundaries. A single deployable gives the lowest operational cost, and module boundaries keep future extraction possible. | Accepted |
| ADR-002 | **pnpm workspace with source packages** for frontend modules. Each agent owns a package. Boundaries are enforced through `exports` and ESLint (`eslint-plugin-boundaries` or an equivalent). | Accepted |
| ADR-003 | **Contracts live in `contracts/` and `@cat/contracts`** and are owned by the Architect. The REST API is approved in Markdown. The backend exports `openapi.json` with springdoc. Frontend types are generated with `openapi-typescript`. CI fails if the export is stale. | Accepted |
| ADR-004 | **Canvas renderer: PixiJS v8 (WebGL, with WebGPU optional), behind an engine-owned `Renderer` interface.** The document model, hit-testing, tools and selection are renderer-independent. See §9. | **Provisional:** confirmed or reversed by the A2-T1 spike |
| ADR-005 | **Canvas document as a versioned JSON document** stored as `jsonb`, one current document per board. Saves are whole-document with optimistic concurrency (revision plus `If-Match`). | Accepted for phases 1–3 |
| ADR-006 | **Server-side sessions with cookies** (Spring Session JDBC) plus CSRF, instead of JWTs in browser storage. | Accepted |
| ADR-007 | **Object storage port:** local filesystem in development, S3-compatible storage (MinIO locally for parity) in production. | Accepted |
| ADR-008 | **Real-time collaboration deferred.** The schema uses a flat element map, stable IDs and fractional z-indices, so a later CRDT or OT layer (for example Yjs) can be added without a format rewrite. | Deferred |
| ADR-009 | **AI provider behind a backend `AiProvider` port.** The provider, model and limits are configured through environment variables. The concrete provider is chosen in task A6-T1 and A3-T7 and recorded here. | Open |
| ADR-010 | **Router: React Router (library mode).** This is a small, well-known API, and feature packages export route objects. | Accepted |
| ADR-011 | **Headless UI primitives: Radix UI, styled with Tailwind** inside `@cat/ui`. Feature packages must not import Radix directly. | Accepted |

## 9. Canvas engine evaluation (ADR-004)

### 9.1 Requirements that drive the choice

- Thousands of freehand strokes per page, with smooth pan and zoom on weak classroom GPUs.
- Low-latency pen input with pressure support.
- Custom element types contributed by other modules: PDF pages, function graphs and teaching tool overlays.
- Coexistence with Three.js (3D) and DOM overlays (text editing, widgets).
- A permissive licence for commercial use.
- Full control of the document format. The format is our contract, not the library's.

### 9.2 Options

| Option | Rendering | Strengths | Weaknesses | Licence |
|---|---|---|---|---|
| **PixiJS v8** | WebGL / WebGPU | Best raw performance for many objects and large textures (PDF pages). Batching. Mature. Integrates cleanly as a pure renderer. | No built-in editing affordances (transform handles, text editing). We build selection, hit-testing and handles ourselves. Text needs care at high zoom. | MIT |
| **Konva** | Canvas 2D | Built-in hit-testing, drag, Transformer handles, react-konva. Fastest path to a working editor. | Per-node overhead. Performance degrades with many thousands of nodes unless caching and layering are tuned. CPU-bound on weak devices. | MIT |
| Fabric.js | Canvas 2D | A rich object model, editing controls, SVG import and export | The same CPU limits as Konva. Its object model tends to become the document model, which conflicts with our contract ownership. | MIT |
| tldraw SDK | DOM / SVG + Canvas | A complete whiteboard SDK with excellent UX | Its own document model and store. Production use requires a commercial licence key (verify current terms). Deep customisation means working inside its framework. | Proprietary/source-available |
| Excalidraw | Canvas 2D | Polished, MIT | An application component rather than an engine. Limited extension points for custom element renderers. A hand-drawn aesthetic. | MIT |
| Custom Canvas 2D | Canvas 2D | Full control, no dependencies | Builds everything, and has the same CPU ceiling as Konva | — |

### 9.3 Decision

Choose **PixiJS v8 as the renderer, with editing logic owned by our engine**. Hit-testing uses our own geometry and an `rbush` spatial index. Ink outlines come from `perfect-freehand`. Z-order uses `fractional-indexing`. All of these are MIT or CC0. Konva is the documented fallback.

The reasons:

1. Performance on weak hardware is the riskiest requirement, and GPU rendering addresses it.
2. We need our own document model and hit-testing regardless, so Konva's editing conveniences save less time than they first appear to.
3. Custom elements such as PDF page textures and graphs map naturally onto Pixi display objects.
4. The `Renderer` interface caps the cost of switching.

**Spike gate (A2-T1).** Build the same benchmark board in PixiJS and Konva: 5,000 and 10,000 strokes, 20 PDF-page-sized textures, pan, zoom and ink. Record fps, ink latency, memory and bundle size on a mid-range laptop and on the lowest-spec target device available. If PixiJS does not beat Konva meaningfully (≥ 1.5× fps under load) or shows blocking issues such as text quality or input latency, switch to Konva and update this ADR. The spike results go in `docs/modules/canvas-engine/renderer-spike.md`.
